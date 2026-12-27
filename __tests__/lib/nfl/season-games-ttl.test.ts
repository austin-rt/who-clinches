const mockSeasonSet = jest.fn();

jest.mock('@upstash/redis', () => ({
  Redis: jest.fn().mockImplementation(() => ({
    get: jest.fn().mockResolvedValue(null),
    set: mockSeasonSet,
    persist: jest.fn(),
  })),
}));

jest.mock('@/lib/admin/runtime-config', () => ({
  getRuntimeConfig: jest.fn().mockResolvedValue({ redisOn: true }),
}));

jest.mock('@/lib/cfb/helpers/fixture-year', () => ({
  isFixtureDataSource: () => false,
}));

const FIVE_MINUTES = 300;
const ONE_HOUR = 3600;
const ONE_DAY = 86400;

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

const game = (id: string, date: string, state: 'pre' | 'in' | 'post', completed = false) => ({
  id,
  date,
  season: { year: 2026, type: 2 },
  status: { type: { state, completed } },
});

const lastWeek = game('last-week', '2026-12-13T18:00Z', 'post', true);

const storedExpiry = async (
  now: string,
  events: ReturnType<typeof game>[],
  season = 2026
): Promise<number> => {
  jest.useFakeTimers({ now: new Date(now) });
  jest.resetModules();
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
  delete process.env.FIXTURE_YEAR;
  globalThis.fetch = jest.fn(() => Promise.resolve(new Response(JSON.stringify({ events }))));

  const { getAllSeasonGames } = await import('@/lib/nfl/espn-cached');
  await getAllSeasonGames(season);

  const [, , options] = mockSeasonSet.mock.calls[0] as [string, unknown, { ex: number }];
  return options.ex;
};

describe('how long the NFL games of a season are stored', () => {
  beforeEach(() => {
    mockSeasonSet.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
    globalThis.fetch = originalFetch;
    process.env = { ...originalEnv };
  });

  it.each([
    ['Thursday night, a Friday in UTC', '2026-12-18T02:30:00Z', '2026-12-18T01:15Z'],
    ['Monday night, a Tuesday in UTC', '2026-12-22T02:30:00Z', '2026-12-22T01:15Z'],
    ['Friday afternoon', '2026-12-25T19:00:00Z', '2026-12-25T18:00Z'],
    ['Saturday afternoon', '2026-12-19T23:00:00Z', '2026-12-19T22:00Z'],
  ])('is five minutes during a game on a %s', async (_label, now, kickoff) => {
    const expiry = await storedExpiry(now, [lastWeek, game('live', kickoff, 'in')]);

    expect(expiry).toBe(FIVE_MINUTES);
  });

  it('is an hour on a Sunday with no game under way', async () => {
    const expiry = await storedExpiry('2026-12-20T12:00:00Z', [
      lastWeek,
      game('later', '2026-12-20T18:00Z', 'pre'),
    ]);

    expect(expiry).toBe(ONE_HOUR);
  });

  it('ends at the next kickoff when that is less than an hour away', async () => {
    const expiry = await storedExpiry('2026-12-18T00:45:00Z', [
      lastWeek,
      game('soon', '2026-12-18T01:15Z', 'pre'),
    ]);

    expect(expiry).toBe(30 * 60);
  });

  it('is five minutes while a game waits for a late kickoff', async () => {
    const expiry = await storedExpiry('2026-12-18T01:45:00Z', [
      lastWeek,
      game('delayed', '2026-12-18T01:15Z', 'pre'),
    ]);

    expect(expiry).toBe(FIVE_MINUTES);
  });

  it('ignores a cancelled game, which never completes', async () => {
    const expiry = await storedExpiry('2026-12-16T12:00:00Z', [
      game('cancelled', '2026-12-14T18:00Z', 'post'),
      game('next', '2026-12-18T01:15Z', 'pre'),
    ]);

    expect(expiry).toBe(ONE_HOUR);
  });

  it('is an hour for a season with no games yet', async () => {
    const expiry = await storedExpiry('2026-04-01T12:00:00Z', []);

    expect(expiry).toBe(ONE_HOUR);
  });

  it('is a day for a past season', async () => {
    const pastGame = { ...lastWeek, season: { year: 2024, type: 2 } };

    expect(await storedExpiry('2026-12-20T18:30:00Z', [pastGame], 2024)).toBe(ONE_DAY);
  });
});
