import { getAllSeasonGames } from '@/lib/nfl/espn-cached';
import { executeEspnNflLookup } from '@/lib/nfl/chat/espn-lookup';
import { fetch as redisFetch, persistRedisKey } from '@/lib/redis';

jest.mock('@/lib/cfb/helpers/fixture-year', () => ({
  isFixtureDataSource: () => false,
}));

jest.mock('@/lib/errorLogger', () => ({
  logError: jest.fn(),
}));

jest.mock('@/lib/redis', () => ({
  fetch: jest.fn(),
  persistRedisKey: jest.fn(),
  redis: null,
}));

const ESPN_CURRENT_SEASON = 2026;
const PAST_SEASON = 2024;

const mockRedisFetch = redisFetch as jest.MockedFunction<typeof redisFetch>;
const originalFetch = globalThis.fetch;

const espnAnswer = (url: URL) => {
  const isSchedule = url.pathname.endsWith('/schedule');
  const requested = url.searchParams.get(isSchedule ? 'season' : 'dates');
  const year = requested ? Number(requested) : ESPN_CURRENT_SEASON;
  const week = url.searchParams.get('week');
  const isWholeCalendarYear = !isSchedule && requested !== null && week === null;
  const years = isWholeCalendarYear ? [year - 1, year] : [year];
  return {
    events: years.map((eventYear) => ({
      id: `${eventYear}-${week}`,
      season: { year: eventYear, type: 2 },
      status: { type: { completed: true } },
    })),
  };
};

const mockEspn = (answer: (url: URL) => unknown) => {
  globalThis.fetch = jest.fn((input: RequestInfo | URL) =>
    Promise.resolve(new Response(JSON.stringify(answer(new URL(String(input))))))
  );
};

describe('NFL games by season', () => {
  let stored: Map<string, unknown>;

  beforeEach(() => {
    jest.clearAllMocks();
    stored = new Map();
    mockRedisFetch.mockImplementation(async (key, fetcher) => {
      const fresh = await fetcher();
      stored.set(key, fresh);
      return fresh;
    });
    mockEspn(espnAnswer);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('returns the games of the season asked for while ESPN is in a later one', async () => {
    const games = await getAllSeasonGames(PAST_SEASON);

    expect([...new Set(games.map((game) => game.season.year))]).toEqual([PAST_SEASON]);
  });

  it('stores nothing when ESPN answers with another season', async () => {
    mockEspn(() => espnAnswer(new URL('https://espn.test/scoreboard')));

    await expect(getAllSeasonGames(PAST_SEASON)).rejects.toThrow(
      `ESPN scoreboard API returned season ${ESPN_CURRENT_SEASON} for ${PAST_SEASON}`
    );
    expect(stored.size).toBe(0);
  });

  it.each([
    ['/scoreboard', { season: String(PAST_SEASON), week: '1' }],
    ['/teams/12/schedule', { season: String(PAST_SEASON) }],
  ])("gives the chat's %s lookup the season it asks for", async (endpoint, params) => {
    const answer = JSON.parse(
      await executeEspnNflLookup(endpoint, params as Record<string, string>)
    ) as ReturnType<typeof espnAnswer>;

    expect(answer.events[0].season.year).toBe(PAST_SEASON);
  });

  it("stores nothing when the chat's scoreboard lookup gets games from another season", async () => {
    await executeEspnNflLookup('/scoreboard', { season: String(PAST_SEASON) });

    expect(stored.size).toBe(0);
  });

  it("does not store the chat's scoreboard for a season still being played in January", async () => {
    jest.useFakeTimers({ now: new Date(`${ESPN_CURRENT_SEASON + 1}-01-05T12:00:00Z`) });

    await executeEspnNflLookup('/scoreboard', { season: String(ESPN_CURRENT_SEASON), week: '18' });

    expect(stored.size).toBe(0);
  });

  it("stores the chat's scoreboard for good once the season is over", async () => {
    jest.useFakeTimers({ now: new Date(`${ESPN_CURRENT_SEASON + 1}-03-01T12:00:00Z`) });

    await executeEspnNflLookup('/scoreboard', { season: String(ESPN_CURRENT_SEASON), week: '18' });

    expect(persistRedisKey).toHaveBeenCalledWith([...stored.keys()][0]);
  });
});
