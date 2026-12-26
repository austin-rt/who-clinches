import { FREE_WINDOW_LIMIT, FREE_WINDOW_LIMIT_PER_ADDRESS } from '@/lib/chat/free-limits';
import { checkAndDeductUsage } from '@/lib/chat/usage';
import { logError } from '@/lib/errorLogger';

interface StoredUser {
  id: string;
  freeUsedInWindow: number;
  windowExpiresAt: Date | null;
  purchasedCredits: number;
}

const mockUsers = new Map<string, StoredUser>();
const mockAddressCounts = new Map<string, number>();
const mockEvalsha = jest.fn();

const newUser = (id: string, fields: Partial<StoredUser> = {}): StoredUser => ({
  id,
  freeUsedInWindow: 0,
  windowExpiresAt: null,
  purchasedCredits: 0,
  ...fields,
});

interface TakeMessage {
  where: {
    id: string;
    OR?: unknown[];
    freeUsedInWindow?: { lt: number };
    purchasedCredits?: { gt: number };
  };
  data: {
    freeUsedInWindow?: number | { increment: number };
    purchasedCredits?: { decrement: number };
    windowExpiresAt?: Date;
  };
}

const matches = (user: StoredUser, where: TakeMessage['where']) =>
  (!where.OR || !user.windowExpiresAt || user.windowExpiresAt <= new Date()) &&
  user.freeUsedInWindow < (where.freeUsedInWindow?.lt ?? Infinity) &&
  user.purchasedCredits > (where.purchasedCredits?.gt ?? -Infinity);

const applyChange = (
  current: number,
  change?: number | { increment?: number; decrement?: number }
) => {
  if (change === undefined) return current;
  if (typeof change === 'number') return change;
  return current + (change.increment ?? 0) - (change.decrement ?? 0);
};

jest.mock('@/lib/db/client', () => ({
  db: {
    chatUser: {
      upsert: ({ where }: { where: { anonymousId: string } }) => {
        const user = mockUsers.get(where.anonymousId) ?? newUser(where.anonymousId);
        mockUsers.set(where.anonymousId, user);
        return Promise.resolve({ ...user });
      },
      updateManyAndReturn: ({ where, data }: TakeMessage) => {
        const user = mockUsers.get(where.id)!;
        if (!matches(user, where)) return Promise.resolve([]);
        const updated = {
          ...user,
          freeUsedInWindow: applyChange(user.freeUsedInWindow, data.freeUsedInWindow),
          purchasedCredits: applyChange(user.purchasedCredits, data.purchasedCredits),
          windowExpiresAt: data.windowExpiresAt ?? user.windowExpiresAt,
        };
        mockUsers.set(where.id, updated);
        return Promise.resolve([{ ...updated }]);
      },
    },
  },
}));

jest.mock('@/lib/redis', () => ({
  redis: { evalsha: (...args: unknown[]) => mockEvalsha(...args) },
}));

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

const HOUR_MS = 3_600_000;
const NOW = new Date('2026-09-05T17:00:00Z');

const newOpenWindow = (freeUsedInWindow: number, purchasedCredits = 0) => ({
  freeUsedInWindow,
  purchasedCredits,
  windowExpiresAt: new Date(NOW.getTime() + HOUR_MS),
});

const sendFromNewPeople = async (count: number, address: string) => {
  const results = [];
  for (let i = 0; i < count; i++) {
    results.push(await checkAndDeductUsage(`${address}-visitor-${i}`, address, true));
  }
  return results;
};

describe('checkAndDeductUsage', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    jest.clearAllMocks();
    mockUsers.clear();
    mockAddressCounts.clear();
    mockEvalsha.mockImplementation(
      (_hash: string, [key]: string[], [limit, ...countArgs]: number[]) => {
        const count = mockAddressCounts.get(key) ?? 0;
        if (countArgs.length === 0) return Promise.resolve([limit - count, limit]);
        mockAddressCounts.set(key, count + 1);
        return Promise.resolve([count + 1, limit]);
      }
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it(`gives ${FREE_WINDOW_LIMIT_PER_ADDRESS} free messages to new visitors at one address, then refuses until its window ends`, async () => {
    const results = await sendFromNewPeople(FREE_WINDOW_LIMIT_PER_ADDRESS + 1, '203.0.113.1');

    expect(results.map((result) => result.allowed)).toEqual([
      ...Array<boolean>(FREE_WINDOW_LIMIT_PER_ADDRESS).fill(true),
      false,
    ]);
    expect(results[FREE_WINDOW_LIMIT_PER_ADDRESS].windowResetsIn).toBe(3 * HOUR_MS);
  });

  it('counts each address on its own', async () => {
    await sendFromNewPeople(FREE_WINDOW_LIMIT_PER_ADDRESS + 1, '203.0.113.2');

    const result = await checkAndDeductUsage('visitor', '203.0.113.3', true);

    expect(result).toMatchObject({ allowed: true, freeRemaining: FREE_WINDOW_LIMIT - 1 });
  });

  it('reports what the address has left when that is less than the visitor has', async () => {
    const results = await sendFromNewPeople(FREE_WINDOW_LIMIT_PER_ADDRESS, '203.0.113.4');

    expect(results.at(-1)).toMatchObject({
      allowed: true,
      freeRemaining: 0,
      windowResetsIn: 3 * HOUR_MS,
    });
  });

  it('uses a purchased credit when the address has no free messages left', async () => {
    await sendFromNewPeople(FREE_WINDOW_LIMIT_PER_ADDRESS, '203.0.113.5');
    mockUsers.set('donor', newUser('donor', { purchasedCredits: 5 }));

    const result = await checkAndDeductUsage('donor', '203.0.113.5', true);

    expect(result).toMatchObject({ allowed: true, source: 'credits', creditsRemaining: 4 });
  });

  it(`refuses a visitor's message past ${FREE_WINDOW_LIMIT} and leaves it out of the address count`, async () => {
    for (let i = 0; i < FREE_WINDOW_LIMIT; i++)
      await checkAndDeductUsage('visitor', '203.0.113.6', true);

    const result = await checkAndDeductUsage('visitor', '203.0.113.6', true);

    expect(result).toMatchObject({ allowed: false, windowResetsIn: 4 * HOUR_MS });
    expect([...mockAddressCounts.values()]).toEqual([FREE_WINDOW_LIMIT]);
  });

  it('gives the later reset time when the visitor and the address are both out of messages', async () => {
    await sendFromNewPeople(FREE_WINDOW_LIMIT_PER_ADDRESS, '203.0.113.9');
    mockUsers.set('visitor', newUser('visitor', newOpenWindow(FREE_WINDOW_LIMIT)));

    const result = await checkAndDeductUsage('visitor', '203.0.113.9', true);

    expect(result).toMatchObject({ allowed: false, windowResetsIn: 3 * HOUR_MS });
  });

  it('keeps the address limit while the limit per visitor is off', async () => {
    const results = [];
    for (let i = 0; i <= FREE_WINDOW_LIMIT_PER_ADDRESS; i++) {
      results.push(await checkAndDeductUsage('visitor', '203.0.113.7', false));
    }

    expect(results.map((result) => result.allowed)).toEqual([
      ...Array<boolean>(FREE_WINDOW_LIMIT_PER_ADDRESS).fill(true),
      false,
    ]);
  });

  it('allows a visitor out of messages while the limit per visitor is off', async () => {
    mockUsers.set('visitor', newUser('visitor', newOpenWindow(FREE_WINDOW_LIMIT)));

    const result = await checkAndDeductUsage('visitor', '203.0.113.13', false);

    expect(result).toMatchObject({ allowed: true, source: null });
  });

  it('leaves messages sent while the limit per visitor is off out of the visitor count', async () => {
    for (let i = 0; i < FREE_WINDOW_LIMIT; i++)
      await checkAndDeductUsage('visitor', '203.0.113.10', false);

    const result = await checkAndDeductUsage('visitor', null, true);

    expect(result).toMatchObject({ allowed: true, freeRemaining: FREE_WINDOW_LIMIT - 1 });
  });

  it('allows the message and logs when the address cannot be counted', async () => {
    mockEvalsha.mockRejectedValue(new Error('unreachable'));

    const result = await checkAndDeductUsage('visitor', '203.0.113.8', true);

    expect(result).toMatchObject({ allowed: true, freeRemaining: FREE_WINDOW_LIMIT - 1 });
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('allows the message on the visitor window alone when the address count takes too long', async () => {
    mockEvalsha.mockReturnValue(new Promise(() => {}));

    const pending = checkAndDeductUsage('visitor', '203.0.113.11', true);
    await jest.advanceTimersByTimeAsync(3_000);

    expect(await pending).toMatchObject({
      allowed: true,
      freeRemaining: FREE_WINDOW_LIMIT - 1,
      windowResetsIn: 4 * HOUR_MS,
    });
  });

  it('refuses on the visitor window alone when reading the address count takes too long', async () => {
    mockEvalsha.mockReturnValue(new Promise(() => {}));
    mockUsers.set('visitor', newUser('visitor', newOpenWindow(FREE_WINDOW_LIMIT)));

    const pending = checkAndDeductUsage('visitor', '203.0.113.12', true);
    await jest.advanceTimersByTimeAsync(3_000);

    expect(await pending).toMatchObject({ allowed: false, windowResetsIn: HOUR_MS });
  });

  it.each([
    ['the last free message', newOpenWindow(FREE_WINDOW_LIMIT - 1), 1],
    ['the last credit', newOpenWindow(FREE_WINDOW_LIMIT, 1), 1],
    ['a new window', {}, 2],
  ])('counts two messages sent together with %s left', async (_left, fields, allowedCount) => {
    mockUsers.set('visitor', newUser('visitor', fields));

    const results = await Promise.all([
      checkAndDeductUsage('visitor', null, true),
      checkAndDeductUsage('visitor', null, true),
    ]);

    expect(results.filter((result) => result.allowed)).toHaveLength(allowedCount);
    expect(results.map((result) => result.freeRemaining).sort()).toEqual(
      allowedCount === 2 ? [FREE_WINDOW_LIMIT - 2, FREE_WINDOW_LIMIT - 1] : [0, 0]
    );
  });

  it('counts no address when it is given none', async () => {
    const result = await checkAndDeductUsage('visitor', null, true);

    expect(result.allowed).toBe(true);
    expect(mockEvalsha).not.toHaveBeenCalled();
  });
});
