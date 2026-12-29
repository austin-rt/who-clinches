import { simulateNflScenario, type NflScenario } from '@/lib/nfl/chat/simulate-nfl';
import { runNflSimulation } from '@/lib/nfl/runNflSimulation';
import { makeNflGame, NFL_SEASON } from './nfl-games';

jest.mock('@/lib/nfl/runNflSimulation', () => {
  const actual = jest.requireActual<typeof import('@/lib/nfl/runNflSimulation')>(
    '@/lib/nfl/runNflSimulation'
  );
  return { ...actual, runNflSimulation: jest.fn(actual.runNflSimulation) };
});

const PLAYED_TOO = 'This changes the games already played as well as the games left.';

const simulate = (scenario: NflScenario) => simulateNflScenario(scenario, NFL_SEASON, 2026);
const pick = (winner: string, week?: number, home_team = 'Patriots', away_team = 'Bills') =>
  simulate({ scenario: 'custom', overrides: [{ home_team, away_team, winner, week }] });

describe('simulateNflScenario', () => {
  it('gives a team that loses out its record and its place', () => {
    expect(simulate({ scenario: 'team_loses_out', team: 'Buffalo' })).toContain(
      'If the favorites win the other games left, the Buffalo Bills finish 3-1, win the AFC East and are the 1 seed in the AFC.'
    );
  });

  it('gives a team that wins out the game it is losing now', () => {
    expect(simulate({ scenario: 'team_wins_out', team: 'Jets' })).toContain(
      'the New York Jets finish 1-1, '
    );
  });

  it('gives a wild card its seed', () => {
    expect(simulate({ scenario: 'team_wins_out', team: 'NE' })).toContain(
      'the New England Patriots finish 2-1, get a wild card and are the 5 seed in the AFC.'
    );
  });

  it('takes the game still to be played when two teams meet twice', () => {
    expect(pick('Patriots')).toContain('the Buffalo Bills finish 3-1, ');
  });

  it('takes the game of the week it is given, played or not', () => {
    expect(pick('Patriots', 2)).toContain('the New England Patriots finish 2-1, ');
  });

  it.each([
    [
      'a picked winner',
      {
        scenario: 'custom',
        overrides: [{ home_team: 'Patriots', away_team: 'Bills', winner: 'Patriots', week: 2 }],
      },
      1,
      { homeScore: 25, awayScore: 24 },
    ],
    ['every home team winning', { scenario: 'home_wins' }, 1, { homeScore: 25, awayScore: 24 }],
    ['every away team winning', { scenario: 'away_wins' }, 0, { homeScore: 30, awayScore: 31 }],
    ['every result flipped', { scenario: 'flip_results' }, 1, { homeScore: 25, awayScore: 24 }],
    [
      'a team that wins out',
      { scenario: 'team_wins_out', team: 'Patriots' },
      5,
      { homeScore: 24, awayScore: 25 },
    ],
  ])('scores %s the way the page does', (_name, scenario, game, score) => {
    simulate(scenario);

    const [, , overrides] = jest.mocked(runNflSimulation).mock.calls.at(-1)!;
    expect(overrides?.[NFL_SEASON[game].id]).toEqual(score);
  });

  it.each([
    [
      'home_wins',
      'If the home team wins every game of the season, the games already played included',
      'Miami Dolphins',
      [PLAYED_TOO],
    ],
    [
      'away_wins',
      'If the away team wins every game of the season, the games already played included',
      'New England Patriots',
      [PLAYED_TOO],
    ],
    ['favorites_win', 'If the favorites win every game left', 'Buffalo Bills', []],
    [
      'flip_results',
      'If every result so far is flipped and the favorites win the games left',
      'Miami Dolphins',
      [],
    ],
  ])('seeds both conferences for %s', (scenario, intro, first, note) => {
    expect(simulate({ scenario }).split('\n')).toEqual([
      ...note,
      expect.stringMatching(new RegExp(`^${intro}, the AFC seeds are: 1\\. ${first}`)),
      expect.stringMatching(new RegExp(`^${intro}, the NFC seeds are: `)),
    ]);
  });

  it('names the division each division winner takes, and the wild cards', () => {
    const [afc] = simulate({ scenario: 'favorites_win' }).split('\n');
    expect([
      /1\. Buffalo Bills [\d-]+ \(wins the AFC East\)/.test(afc),
      /5\. [A-Za-z ]+ [\d-]+ \(wild card\)/.test(afc),
    ]).toEqual([true, true]);
  });

  it.each([
    ['the games left', { scope: 'games_left' as const }, 'every game left', [4, 5], []],
    ['the next week', { scope: 'next_week' as const }, 'every game of week 4', [4], []],
    ['one week', { week: 2 }, 'every game of week 2', [1], [PLAYED_TOO]],
  ])('sets only %s when the home team wins them', (_name, scope, label, changed, note) => {
    const lines = simulate({ scenario: 'home_wins', ...scope }).split('\n');

    const [, , overrides] = jest.mocked(runNflSimulation).mock.calls.at(-1)!;
    expect([
      lines.slice(0, note.length),
      lines[note.length].startsWith(`If the home team wins ${label}, the AFC seeds`),
      Object.keys(overrides ?? {}),
    ]).toEqual([note, true, changed.map((i) => NFL_SEASON[i].id)]);
  });

  it.each([
    [
      'a team that is not in the NFL',
      { scenario: 'team_wins_out', team: 'Alabama' },
      '"Alabama" is not an NFL team. Nothing was simulated.',
    ],
    [
      'a city with two teams',
      { scenario: 'team_wins_out', team: 'New York' },
      '"New York" could be the New York Giants or the New York Jets. Ask the user which one they mean. Nothing was simulated.',
    ],
    [
      'a city with two teams, in short',
      { scenario: 'team_wins_out', team: 'LA' },
      '"LA" could be the Los Angeles Rams or the Los Angeles Chargers. Ask the user which one they mean. Nothing was simulated.',
    ],
    [
      'a home side that could be two teams',
      {
        scenario: 'custom',
        overrides: [{ home_team: 'New York', away_team: 'Bills', winner: 'Bills' }],
      },
      '"New York" could be the New York Giants or the New York Jets. Ask the user which one they mean. Nothing was simulated.',
    ],
    [
      'an away side that is not in the NFL',
      {
        scenario: 'custom',
        overrides: [{ home_team: 'Bills', away_team: 'Alabama', winner: 'Bills' }],
      },
      '"Alabama" is not an NFL team. Nothing was simulated.',
    ],
    [
      'no team at all',
      { scenario: 'team_wins_out' },
      '"" is not an NFL team. Nothing was simulated.',
    ],
    ['nothing to change', { scenario: 'custom' }, 'Nothing was simulated.'],
    [
      'a week with no games',
      { scenario: 'home_wins', week: 99 },
      'If the home team wins every game of week 99, no game changes. Nothing was simulated.',
    ],
  ])('simulates nothing for %s', (_name, scenario, expected) => {
    expect(simulate(scenario)).toBe(expected);
  });

  it('simulates nothing for two teams that do not meet', () => {
    expect(pick('Bills', undefined, 'Bears')).toBe(
      'The Bears and the Bills do not play each other this season. Nothing was simulated.'
    );
  });

  it('simulates nothing for two teams that do not meet in the week it is given', () => {
    expect(pick('Patriots', 3)).toBe(
      'The Patriots and the Bills do not play each other in week 3. Nothing was simulated.'
    );
  });

  it('simulates nothing for a winner that is not in the game', () => {
    expect(pick('Bears')).toBe(
      'Could not read Bears winning Bills at Patriots. Nothing was simulated.'
    );
  });

  it('says so for a team with no games left', () => {
    const played = [makeNflGame(1, ['MIA', 10], ['BUF', 30])];
    expect(simulateNflScenario({ scenario: 'team_wins_out', team: 'Bills' }, played, 2026)).toBe(
      'The Bills have no games left. Nothing was simulated.'
    );
  });
});
