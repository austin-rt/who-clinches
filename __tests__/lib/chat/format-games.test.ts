import {
  formatGamesLeft,
  formatLastGame,
  formatLatestGames,
  formatLiveGame,
  formatResult,
  formatResults,
  formatSchedulesLeft,
  formatToday,
} from '@/lib/chat/format-games';
import type { Game, GameTeam } from '@/lib/types';
import { createNflGame } from '../nfl/test-helpers';

const NAMES: Record<string, string> = { a: 'Alabama', g: 'Georgia', o: 'Oklahoma' };
const getName = (side: GameTeam) => NAMES[side.teamId];

const makeGame = (
  [awayId, awayScore]: [string, number | null],
  [homeId, homeScore]: [string, number | null],
  rest: Partial<Game> = {}
): Game => ({
  ...createNflGame({
    homeId,
    homeAbbrev: homeId,
    awayId,
    awayAbbrev: awayId,
    homeScore,
    awayScore,
    completed: rest.completed,
  }),
  ...rest,
});

const homeLoss = makeGame(['o', 23], ['a', 21], { week: 12 });
const titleLoss = makeGame(['g', 28], ['a', 7], { week: 15, notes: 'SEC Championship' });
const live = makeGame(['g', 6], ['a', 20], { week: 5, completed: false, state: 'in' });

describe('a finished game', () => {
  it('reads as a loss at its venue for the team that lost', () => {
    expect(formatLastGame([homeLoss], 'a', getName)).toBe(
      'lost to Oklahoma 23-21 (week 12, at Alabama) on Sunday, September 8'
    );
  });

  it('reads as a win at the same venue for the team that won', () => {
    expect(formatLastGame([homeLoss], 'o', getName)).toBe(
      'beat Alabama 23-21 (week 12, at Alabama) on Sunday, September 8'
    );
  });

  it('reads as a tie when the scores are level', () => {
    const tie = makeGame(['g', 13], ['a', 13], { week: 3, neutralSite: true });
    expect(formatLastGame([tie], 'a', getName)).toBe(
      'tied Georgia 13-13 (week 3, neutral site) on Sunday, September 8'
    );
  });

  it('names the championship game in place of its week', () => {
    expect(formatResults([homeLoss, titleLoss], 'a', getName)).toBe(
      'lost to Oklahoma 23-21 (week 12, at Alabama), lost to Georgia 28-7 (championship game)'
    );
  });

  it('names the winner first when the away team won', () => {
    expect(formatResult(titleLoss, getName)).toBe('Georgia beat Alabama 28-7');
  });

  it('names no winner of a tie', () => {
    const tie = makeGame(['g', 13], ['a', 13], { week: 3 });
    expect(formatResult(tie, getName)).toBe('Georgia and Alabama tied 13-13');
  });

  it('is left out for a team that did not play in it', () => {
    expect(formatLastGame([titleLoss], 'o', getName)).toBe('none played yet');
  });
});

describe('a game being played', () => {
  it('says who leads and that it is not over', () => {
    expect(formatLiveGame(live, getName)).toBe(
      'Alabama lead Georgia 20-6 and are still playing (week 5, at Alabama)'
    );
  });

  it('gives no score when none is in yet', () => {
    const started = makeGame(['g', null], ['a', null], { week: 5, completed: false, state: 'in' });
    expect(formatLiveGame(started, getName)).toBe(
      'Georgia and Alabama have kicked off and the score is not in yet (week 5, at Alabama)'
    );
  });

  it('says the teams are level when they are', () => {
    const level = makeGame(['g', 3], ['a', 3], { week: 5, completed: false, state: 'in' });
    expect(formatLiveGame(level, getName)).toBe(
      'Alabama and Georgia are level at 3-3 and are still playing (week 5, at Alabama)'
    );
  });
});

describe('the games a team has left', () => {
  const next = makeGame(['a', null], ['o', null], { week: 6, completed: false });

  it.each([
    ['an away game', 'a', false, '1 left: away at Oklahoma (week 6)'],
    ['a home game', 'o', false, '1 left: at home against Alabama (week 6)'],
    ['a neutral site', 'o', true, '1 left: against Alabama at a neutral site (week 6)'],
  ])('lists %s with its week', (_name, teamId, neutralSite, expected) => {
    expect(formatGamesLeft([homeLoss, { ...next, neutralSite }], teamId, getName)).toBe(expected);
  });

  it('counts a game being played apart from them', () => {
    expect(formatGamesLeft([live, next], 'a', getName)).toBe(
      'Right now Alabama lead Georgia 20-6 and are still playing (week 5, at Alabama). 1 left after that: away at Oklahoma (week 6)'
    );
  });

  it('says so when there are none', () => {
    expect(formatGamesLeft([homeLoss], 'a', getName)).toBe('No games left');
  });
});

describe('the schedules left', () => {
  const teams = Object.entries(NAMES).map(([teamId, name]) => ({ teamId, name }));
  const tie = makeGame(['o', 7], ['g', 7]);
  const open = (away: string, home: string) =>
    makeGame([away, null], [home, null], { completed: false });

  it('rank by the combined record of the opponents still to play', () => {
    expect(
      formatSchedulesLeft([homeLoss, titleLoss, tie, open('a', 'o'), open('g', 'a')], teams)
    ).toEqual({
      hardest:
        'Alabama (opponents a combined 2-0-2), Georgia (opponents a combined 0-2), Oklahoma (opponents a combined 0-2)',
      easiest:
        'Oklahoma (opponents a combined 0-2), Georgia (opponents a combined 0-2), Alabama (opponents a combined 2-0-2)',
    });
  });

  it('count a tie as half a win', () => {
    const season = [homeLoss, tie, open('a', 'g')];
    expect(formatSchedulesLeft(season, [teams[1], teams[0]])?.hardest).toBe(
      'Alabama (opponents a combined 0-0-1), Georgia (opponents a combined 0-1)'
    );
  });

  it('count an opponent once for each game left against it', () => {
    const season = [homeLoss, open('a', 'o'), open('o', 'a')];
    expect(formatSchedulesLeft(season, [teams[0]])?.hardest).toBe(
      'Alabama (opponents a combined 2-0)'
    );
  });

  it('name nobody once every game is played', () => {
    expect(formatSchedulesLeft([homeLoss, tie], teams)).toBeNull();
  });
});

describe('the latest day of games', () => {
  const sundayNight = makeGame(['g', 30], ['a', 24], { date: '2026-12-28T01:20:00Z' });
  const sundayAfternoon = makeGame(['o', 34], ['a', 0], { date: '2026-12-27T18:00:00Z' });
  const saturday = makeGame(['o', 16], ['g', 10], { date: '2026-12-26T21:30:00Z' });
  const mondayNight = makeGame(['g', null], ['o', null], {
    date: '2026-12-29T01:15:00Z',
    completed: false,
  });

  const mondayMorning = new Date('2026-12-28T15:00:00Z');

  it('lists the games of the last Eastern day with a finished game, latest kickoff first', () => {
    const later = new Date('2026-12-31T15:00:00Z');
    expect(
      formatLatestGames([saturday, sundayAfternoon, sundayNight, mondayNight], getName, later)
    ).toBe(
      'The latest day of games, Sunday, December 27, latest kickoff first:\n' +
        'Georgia beat Alabama 30-24 (kicked off 8:20 PM Eastern)\n' +
        'Oklahoma beat Alabama 34-0 (kicked off 1:00 PM Eastern)'
    );
  });

  it.each([
    ['yesterday', mondayMorning],
    ['today', new Date('2026-12-28T03:00:00Z')],
  ])('says the latest day was %s', (when, now) => {
    expect(formatLatestGames([sundayNight], getName, now)).toMatch(
      new RegExp(`^The latest day of games, Sunday, December 27 \\(${when}\\), `)
    );
  });

  it('is left out before any game is played', () => {
    expect(formatLatestGames([mondayNight], getName, mondayMorning)).toBe('');
  });

  it('reads today in Eastern time', () => {
    expect(formatToday(new Date('2026-12-28T01:20:00Z'))).toBe('Sunday, December 27, 2026');
  });
});
