import { NFL_TEAMS } from '@/lib/nfl/constants';
import type { NflGame } from '@/lib/nfl/types';
import { createNflGame } from '../test-helpers';

const getTeam = (abbrev: string) => {
  const team = NFL_TEAMS.find((t) => t.abbrev === abbrev);
  if (!team) throw new Error(`No NFL team ${abbrev}`);
  return team;
};

export const makeNflGame = (
  week: number,
  [awayAbbrev, awayScore]: [string, number | null],
  [homeAbbrev, homeScore]: [string, number | null],
  state: 'pre' | 'in' | 'post' = 'post'
): NflGame => {
  const [away, home] = [getTeam(awayAbbrev), getTeam(homeAbbrev)];
  return {
    ...createNflGame({
      homeId: home.espnId,
      homeAbbrev,
      awayId: away.espnId,
      awayAbbrev,
      homeScore,
      awayScore,
      homeDivision: home.divisionId,
      awayDivision: away.divisionId,
      conferenceGame: home.conference === away.conference,
      completed: state === 'post',
    }),
    week,
    state,
    divisionGame: home.divisionId === away.divisionId,
  };
};

export const NFL_SEASON: NflGame[] = [
  makeNflGame(1, ['MIA', 10], ['BUF', 30]),
  makeNflGame(2, ['BUF', 24], ['NE', 20]),
  makeNflGame(3, ['BUF', 27], ['NYJ', 3]),
  makeNflGame(3, ['NE', 21], ['MIA', 14]),
  makeNflGame(4, ['NYJ', 6], ['MIA', 9], 'in'),
  makeNflGame(5, ['NE', null], ['BUF', null], 'pre'),
];
