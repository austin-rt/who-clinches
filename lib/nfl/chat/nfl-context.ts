import { logError } from '@/lib/errorLogger';
import { getAllSeasonGames } from '@/lib/nfl/espn-cached';
import {
  formatGamesLeft,
  formatLastGame,
  formatLiveGame,
  formatResults,
  formatWeeks,
} from '@/lib/chat/format-games';
import { NFL_TEAM_BY_ESPN_ID, NFL_TEAMS } from '@/lib/nfl/constants';
import { getDefaultNflSeason } from '@/lib/nfl/helpers/get-default-season-nfl';
import { reshapeEspnGames } from '@/lib/nfl/reshape-espn';
import { runNflSimulation } from '@/lib/nfl/runNflSimulation';
import { formatRecord } from '@/lib/nfl/tiebreaker-rules/helpers';
import type { GameTeam, NflGame, NflStandingEntry, NflTieLog } from '@/lib/nfl/types';

export const formatProjection = (entries: NflStandingEntry[]): string =>
  entries.map((e) => `${e.seed}. ${e.displayName} ${formatRecord(e.record)}`).join(', ');

interface Race {
  leader: NflStandingEntry;
  alive: NflStandingEntry[];
  out: NflStandingEntry[];
  isPlayedOut: boolean;
}

const getRace = (entries: NflStandingEntry[], games: NflGame[]): Race => {
  const countLeft = ({ teamId }: NflStandingEntry) =>
    games.filter((g) => !g.completed && [g.home.teamId, g.away.teamId].includes(teamId)).length;
  const countWins = ({ record }: NflStandingEntry) => record.wins + 0.5 * record.ties;
  const [leader, ...others] = entries;
  const canMatch = (e: NflStandingEntry) => countWins(e) + countLeft(e) >= countWins(leader);
  return {
    leader,
    alive: others.filter(canMatch),
    out: others.filter((e) => !canMatch(e)),
    isPlayedOut: entries.every((e) => countLeft(e) === 0),
  };
};

const hasWinner = ({ alive, isPlayedOut }: Race): boolean => alive.length === 0 || isPlayedOut;

const formatSeeds = (entries: NflStandingEntry[], races: Race[]): string => {
  const winners = races.filter(hasWinner).map(({ leader }) => leader.teamId);
  const describePlace = (e: NflStandingEntry) => {
    if (!e.isDivisionWinner) return 'wild card';
    return winners.includes(e.teamId) ? `clinched the ${e.division}` : `leads the ${e.division}`;
  };
  return entries
    .map((e) => `${e.seed}. ${e.displayName} ${formatRecord(e.record)} (${describePlace(e)})`)
    .join('\n');
};

const getTeamName = (teamId: string): string =>
  NFL_TEAM_BY_ESPN_ID.get(teamId)?.displayName ?? teamId;

const getSideName = (side: GameTeam): string => getTeamName(side.teamId);

const getNickname = (side: GameTeam): string =>
  NFL_TEAM_BY_ESPN_ID.get(side.teamId)?.name ?? side.abbrev;

const formatDivision = (
  division: string,
  entries: NflStandingEntry[],
  games: NflGame[]
): string => {
  const lines = entries.map(
    (e, i) =>
      `${i + 1}. ${e.displayName} (${e.abbrev}): ${formatRecord(e.record)} overall, ${formatRecord(e.divisionRecord)} in the division, ${formatRecord(e.confRecord)} in the conference. Last game: ${formatLastGame(games, e.teamId, getSideName)}. ${formatGamesLeft(games, e.teamId, getSideName)}.`
  );
  const { leader, alive, out, isPlayedOut } = getRace(entries, games);
  const list = (teams: NflStandingEntry[]) => teams.map((e) => e.displayName).join(', ');
  let race = `Nobody has clinched the division on record yet. Still able to match the ${leader.displayName} on record: ${list(alive)}.`;
  if (alive.length === 0) {
    race = `The ${leader.displayName} have clinched the division, since no other team can reach their record.`;
  } else if (isPlayedOut) {
    race = `The ${leader.displayName} won the division on the tiebreakers.`;
  } else if (out.length > 0) {
    race += ` Out of the division race: ${list(out)}.`;
  }
  return `${division}. ${race}\n${lines.join('\n')}`;
};

const formatTie = ({ procedure, teams, steps }: NflTieLog): string => {
  const list = (abbrevs: string[]) =>
    abbrevs
      .map((a) => NFL_TEAMS.find((t) => t.abbrev === a)?.displayName ?? getTeamName(a))
      .join(', ');
  const decided = steps
    .filter((step) => step.tieBroken)
    .map((step) => `${step.rule} put ${list(step.survivors)} ahead (${step.detail})`);
  const undecided = steps
    .filter((step) => !step.tieBroken)
    .map((step) => step.rule.replace(' Sweep', '').toLowerCase());
  const tried =
    undecided.length > 0 ? ` Not decided by ${[...new Set(undecided)].join(' or ')}.` : '';
  return `${list(teams)} (${procedure} tie): ${decided.join(', then ')}.${tried}`;
};

const NFL_WORDS = new RegExp(
  `\\b(nfl|afc|nfc|super bowl|wild ?cards?|niners|${NFL_TEAMS.map((t) => t.name).join('|')})\\b`,
  'i'
);

export const mentionsNfl = (message: string): boolean => NFL_WORDS.test(message);

export const formatNflContext = (games: NflGame[], season: number): string => {
  const played = games.filter((g) => g.completed);
  const { bracket, divisionStandings, tieLogs } = runNflSimulation(played, season);
  const races = Object.values(divisionStandings).map((entries) => getRace(entries, games));
  const projected = runNflSimulation(games, season).bracket;
  const brokenTies = tieLogs.filter(({ steps }) => steps.some((step) => step.tieBroken));
  const live = games.filter((g) => g.state === 'in');
  const left = games.filter((g) => !g.completed && g.state !== 'in');
  const next = left.filter((g) => g.week === left[0].week || g.week === (left[0].week ?? 0) + 1);

  const standings =
    played.length > 0
      ? [
          `NFL ${season} playoff seeds if the season ended now, from the games already played and the official tiebreakers:`,
          `AFC:\n${formatSeeds(bracket.afc, races)}`,
          `NFC:\n${formatSeeds(bracket.nfc, races)}`,
          `Division standings:\n${Object.entries(divisionStandings)
            .map(([division, entries]) => formatDivision(division, entries, games))
            .join('\n\n')}`,
          brokenTies.length > 0
            ? `How the ties were broken:\n${brokenTies.map(formatTie).join('\n')}`
            : '',
        ]
      : [`No game of the NFL ${season} season has been played yet, so nobody leads.`];

  return [
    ...standings,
    live.length > 0
      ? `Being played now, not final:\n${live.map((g) => formatLiveGame(g, getSideName)).join('\n')}`
      : '',
    played.length > 0
      ? `Every result so far, by team:\n${NFL_TEAMS.map(
          (t) => `${t.displayName}: ${formatResults(played, t.espnId, getNickname)}`
        ).join('\n')}`
      : '',
    left.length > 0
      ? `Next games:\n${formatWeeks(next, (g) => `${g.away.abbrev} at ${g.home.abbrev}`)}`
      : 'Every regular season game has been played.',
    left.length > 0
      ? `Projected final seeds if the favorite wins every game left${live.length > 0 ? ' and the team ahead now wins each game being played' : ''}. A projection, not a result:\nAFC: ${formatProjection(projected.afc)}\nNFC: ${formatProjection(projected.nfc)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
};

export const loadNflSeason = async (): Promise<{ games: NflGame[]; season: number }> => {
  const season = await getDefaultNflSeason();
  return { games: reshapeEspnGames(await getAllSeasonGames(season), season), season };
};

export const loadNflContext = async (): Promise<string> => {
  try {
    const { games, season } = await loadNflSeason();
    return formatNflContext(games, season);
  } catch (error) {
    await logError(error, { action: 'chat-load-nfl' });
    return 'The NFL games and standings could not be loaded. Say so if the question needs them.';
  }
};
