import {
  getCalendarFromCfbd,
  getFpiFromCfbd,
  getGamesFromCfbd,
  getLinesFromCfbd,
  getRankingsFromCfbd,
  getScoreboardFromCfbd,
  getSpFromCfbd,
  getTeamsFromCfbd,
  getVenuesFromCfbd,
} from '@/lib/cfb/cfbd-rest-client';
import { logError } from '@/lib/errorLogger';

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

jest.mock('@/lib/admin/runtime-config', () => ({
  getRuntimeConfig: jest.fn().mockResolvedValue({ fixtureYearOn: false, fixtureYear: null }),
}));

const answer = (status: number, body: unknown) =>
  jest.spyOn(globalThis, 'fetch').mockImplementation(() =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })
    )
  );

const requests: Array<[string, () => Promise<unknown[]>]> = [
  ['games', () => getGamesFromCfbd({ year: 2026, conference: 'MAC' })],
  ['scoreboard', () => getScoreboardFromCfbd('MAC')],
  ['teams', () => getTeamsFromCfbd()],
  ['lines', () => getLinesFromCfbd({ year: 2026 })],
  ['venues', () => getVenuesFromCfbd()],
  ['calendar', () => getCalendarFromCfbd(2026)],
  ['rankings', () => getRankingsFromCfbd({ year: 2026 })],
  ['SP+', () => getSpFromCfbd({ year: 2026 })],
  ['FPI', () => getFpiFromCfbd({ year: 2026 })],
];

describe('CFBD requests', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(requests)('rejects when CFBD refuses the %s request', async (_name, request) => {
    answer(429, { message: 'Monthly call quota exceeded.' });

    await expect(request()).rejects.toThrow('CFBD answered 429');
  });

  it('logs the reason CFBD gave for refusing', async () => {
    answer(401, { message: 'Unauthorized' });

    await getGamesFromCfbd({ year: 2026 }).catch(() => {});

    expect(logError).toHaveBeenCalledWith(
      expect.objectContaining({ cause: '{"message":"Unauthorized"}' }),
      expect.objectContaining({ action: 'get-games-from-cfbd' })
    );
  });

  it('logs a request that never reached CFBD', async () => {
    const failure = new TypeError('fetch failed');
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(failure);

    await expect(getCalendarFromCfbd(2026)).rejects.toThrow(failure);

    expect(logError).toHaveBeenCalledWith(
      failure,
      expect.objectContaining({ action: 'get-calendar-from-cfbd' })
    );
  });

  it('answers an empty list when CFBD holds none', async () => {
    answer(200, []);

    await expect(getGamesFromCfbd({ year: 2026 })).resolves.toEqual([]);
  });
});
