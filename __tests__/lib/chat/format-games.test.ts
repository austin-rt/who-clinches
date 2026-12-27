import {
  formatGamesLeft,
  formatLastGame,
  formatLiveGame,
  formatResult,
  formatResults,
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
      'lost to Oklahoma 23-21 (week 12, at Alabama)'
    );
  });

  it('reads as a win at the same venue for the team that won', () => {
    expect(formatLastGame([homeLoss], 'o', getName)).toBe(
      'beat Alabama 23-21 (week 12, at Alabama)'
    );
  });

  it('reads as a tie when the scores are level', () => {
    const tie = makeGame(['g', 13], ['a', 13], { week: 3, neutralSite: true });
    expect(formatLastGame([tie], 'a', getName)).toBe('tied Georgia 13-13 (week 3, neutral site)');
  });

  it('names the championship game in place of its week', () => {
    expect(formatResults([homeLoss, titleLoss], 'a', getName)).toBe(
      'lost to Oklahoma 23-21 (week 12, at Alabama), lost to Georgia 28-7 (championship game)'
    );
  });

  it('names the winner first when the away team won', () => {
    expect(formatResult(titleLoss, getName)).toBe('Georgia beat Alabama 28-7');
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

  it('lists each with its week and venue', () => {
    expect(formatGamesLeft([homeLoss, next], 'a', getName)).toBe('1 left: week 6 at Oklahoma');
  });

  it('counts a game being played apart from them', () => {
    expect(formatGamesLeft([live, next], 'a', getName)).toBe(
      'Right now Alabama lead Georgia 20-6 and are still playing (week 5, at Alabama). 1 left after that: week 6 at Oklahoma'
    );
  });

  it('says so when there are none', () => {
    expect(formatGamesLeft([homeLoss], 'a', getName)).toBe('No games left');
  });
});
