import { getCalendar } from '@/lib/cfb/calendar-cached';
import { executeCfbdLookup } from '@/lib/cfb/chat/cfbd-lookup';
import { fetch as redisFetch, persistRedisKey } from '@/lib/redis';

jest.mock('@/lib/cfb/calendar-cached', () => ({ getCalendar: jest.fn() }));

jest.mock('@/lib/cfb/helpers/season-phase', () => ({
  getSeasonAwareTtl: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/lib/redis', () => ({
  redis: null,
  fetch: jest.fn(),
  persistRedisKey: jest.fn(),
}));

describe('executeCfbdLookup', () => {
  beforeEach(() => {
    jest.mocked(persistRedisKey).mockClear();
    jest.mocked(getCalendar).mockResolvedValue([]);
  });

  it('answers the chat with the failure when the calendar request fails', async () => {
    jest.mocked(getCalendar).mockRejectedValue(new Error('CFBD answered 429'));

    await expect(executeCfbdLookup('/games', { year: '2025' })).resolves.toBe(
      'CFBD lookup failed: CFBD answered 429'
    );
  });

  it('gives an empty list of a finished season an expiry of six hours', async () => {
    jest.mocked(redisFetch).mockResolvedValue([]);

    await executeCfbdLookup('/games', { year: '2025' });

    const ttl = jest.mocked(redisFetch).mock.lastCall?.[2];
    expect(typeof ttl === 'function' ? await ttl([]) : ttl).toBe(21600);
  });

  it('does not take the expiry off an empty list of a finished season', async () => {
    jest.mocked(redisFetch).mockResolvedValue([]);

    await executeCfbdLookup('/games', { year: '2025' });

    expect(persistRedisKey).not.toHaveBeenCalled();
  });

  it('keeps the games of a finished season for good', async () => {
    jest.mocked(redisFetch).mockResolvedValue([{ id: 1 }]);

    await executeCfbdLookup('/games', { year: '2025' });

    expect(persistRedisKey).toHaveBeenCalledTimes(1);
  });
});
