import {
  PENDING_GAMES_TTL_SECONDS,
  SCOREBOARD_TTL_SECONDS,
} from '@/lib/cfb/helpers/games-cache-ttl';

const mockGet = jest.fn();
const mockSet = jest.fn();
const mockExpire = jest.fn();
const mockGetGames = jest.fn();

jest.mock('@upstash/redis', () => ({
  Redis: jest.fn().mockImplementation(() => ({ get: mockGet, set: mockSet, expire: mockExpire })),
}));

jest.mock('@/lib/admin/runtime-config', () => ({
  getRuntimeConfig: jest.fn().mockResolvedValue({ redisOn: true }),
}));

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

jest.mock('@/lib/cfb/cfbd-client', () => ({
  cfbdClient: { getGames: () => mockGetGames() },
}));

jest.mock('@/lib/cfb/cfbd-rest-client', () => ({
  getScoreboardFromCfbd: (conference: string) => Promise.resolve([{ id: 1, conference }]),
}));

const KEY = 'cfbd:cfb:games:MAC:2026:regular:all';
const completed = { id: 1, completed: true, startDate: '2026-09-05T16:00:00Z' };

const loadGames = async () => {
  const { getGames } = await import('@/lib/cfb/cfbd-cached');
  return getGames({ year: 2026, conference: 'MAC', seasonType: 'regular' });
};

describe('stored college football data', () => {
  const { UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, FIXTURE_YEAR } = process.env;

  beforeEach(() => {
    jest.resetModules();
    jest.resetAllMocks();
    jest.requireMock('@upstash/redis').Redis.mockImplementation(() => ({
      get: mockGet,
      set: mockSet,
      expire: mockExpire,
    }));
    jest
      .requireMock('@/lib/admin/runtime-config')
      .getRuntimeConfig.mockResolvedValue({ redisOn: true });
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
    delete process.env.FIXTURE_YEAR;
    mockGet.mockResolvedValue(null);
  });

  afterAll(() => {
    Object.assign(process.env, { UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, FIXTURE_YEAR });
  });

  it('stores an empty list with an expiry', async () => {
    mockGetGames.mockResolvedValue([]);

    await loadGames();

    expect(mockSet).toHaveBeenCalledWith(KEY, expect.objectContaining({ data: [] }), {
      ex: PENDING_GAMES_TTL_SECONDS,
    });
  });

  it('stores a finished schedule for good', async () => {
    mockGetGames.mockResolvedValue([completed]);

    await loadGames();

    expect(mockSet).toHaveBeenCalledWith(KEY, expect.objectContaining({ data: [completed] }));
    expect(mockExpire).not.toHaveBeenCalled();
  });

  it('stores nothing when the request fails', async () => {
    mockGetGames.mockRejectedValue(new Error('CFBD answered 429'));

    await expect(loadGames()).rejects.toThrow('CFBD answered 429');

    expect(mockSet).not.toHaveBeenCalled();
  });

  it('gives an empty list already stored for good an expiry when it is read', async () => {
    mockGet.mockResolvedValue({ data: [], cachedAt: 1780327835000 });

    await loadGames();

    expect(mockExpire).toHaveBeenCalledWith(KEY, PENDING_GAMES_TTL_SECONDS, 'LT');
  });

  it(`stores each conference's scoreboard for ${SCOREBOARD_TTL_SECONDS} seconds`, async () => {
    const { getScoreboard } = await import('@/lib/cfb/cfbd-cached');

    await getScoreboard('MAC');

    expect(mockSet).toHaveBeenCalledWith(
      'cfbd:cfb:scoreboard:MAC',
      expect.objectContaining({ data: [{ id: 1, conference: 'MAC' }] }),
      { ex: SCOREBOARD_TTL_SECONDS }
    );
  });
});
