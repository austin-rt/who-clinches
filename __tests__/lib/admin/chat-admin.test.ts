import { endAdminSession, isChatAdmin, startAdminSession } from '@/lib/admin/chat-admin';

const mockSessions = new Map<string, { tokenHash: string; expiresAt: Date }>();

jest.mock('@/lib/db/client', () => ({
  db: {
    adminSession: {
      create: ({ data }: { data: { tokenHash: string; expiresAt: Date } }) =>
        Promise.resolve(mockSessions.set(data.tokenHash, data)),
      findUnique: ({ where }: { where: { tokenHash: string } }) =>
        Promise.resolve(mockSessions.get(where.tokenHash) ?? null),
      deleteMany: ({ where }: { where: { tokenHash: string } }) =>
        Promise.resolve(mockSessions.delete(where.tokenHash)),
    },
  },
}));

const readCookies = (header: string) => {
  const [name, value] = header.split(';')[0].split('=');
  return { get: (wanted: string) => (wanted === name ? { value } : undefined) };
};

describe('the admin session', () => {
  beforeEach(() => {
    mockSessions.clear();
    jest.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('is accepted on its last day', async () => {
    const cookies = readCookies(await startAdminSession());
    jest.setSystemTime(new Date('2026-01-30T23:59:59Z'));

    expect(await isChatAdmin(cookies)).toBe(true);
  });

  it('is refused once its 30 days are over', async () => {
    const cookies = readCookies(await startAdminSession());
    jest.setSystemTime(new Date('2026-01-31T00:00:00Z'));

    expect(await isChatAdmin(cookies)).toBe(false);
  });

  it('is refused after sign-out, with the same cookie sent again', async () => {
    const cookies = readCookies(await startAdminSession());
    await endAdminSession(cookies);

    expect(await isChatAdmin(cookies)).toBe(false);
  });

  it('stays open for one browser when another signs out', async () => {
    const laptop = readCookies(await startAdminSession());
    const phone = readCookies(await startAdminSession());
    await endAdminSession(phone);

    expect(await isChatAdmin(laptop)).toBe(true);
  });

  it('is refused for a cookie no session was started with', async () => {
    expect(await isChatAdmin(readCookies('cadm=made-up'))).toBe(false);
  });

  it('is refused with no cookie', async () => {
    expect(await isChatAdmin({ get: () => undefined })).toBe(false);
  });

  it('stores no value the cookie holds', async () => {
    const token = readCookies(await startAdminSession()).get('cadm')?.value;

    expect(token).toHaveLength(64);
    expect([...mockSessions.keys()]).not.toContain(token);
  });
});
