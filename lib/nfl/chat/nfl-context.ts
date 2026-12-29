import { logError } from '@/lib/errorLogger';
import { getAllSeasonGames } from '@/lib/nfl/espn-cached';
import {
  formatGamesLeft,
  formatLastGame,
  formatLatestGames,
  formatLiveGame,
  formatResults,
  formatSchedulesLeft,
  formatWeeks,
} from '@/lib/chat/format-games';
import { getWildCardCount, NFL_TEAM_BY_ESPN_ID, NFL_TEAMS } from '@/lib/nfl/constants';
import { getDefaultNflSeason } from '@/lib/nfl/helpers/get-default-season-nfl';
import { reshapeEspnGames } from '@/lib/nfl/reshape-espn';
import { runNflSimulation } from '@/lib/nfl/runNflSimulation';
import { formatRecord } from '@/lib/nfl/tiebreaker-rules/helpers';
import type { GameTeam, NflGame, NflStandingEntry, NflTieLog } from '@/lib/nfl/types';

export const formatProjection = (entries: NflStandingEntry[]): string =>
  entries
    .map(
      (e) =>
        `${e.seed}. ${e.displayName} ${formatRecord(e.record)} (${e.isDivisionWinner ? `wins the ${e.division}` : 'wild card'})`
    )
    .join(', ');

const formatForecast = (conference: string, entries: NflStandingEntry[]): string =>
  entries
    .map(
      (e) =>
        `The projected ${e.seed} seed in the ${conference} is the ${e.displayName}, who finish ${formatRecord(e.record)}.`
    )
    .join('\n');

interface Race {
  leader: NflStandingEntry;
  alive: NflStandingEntry[];
  out: NflStandingEntry[];
  isPlayedOut: boolean;
}

const countLeft = (games: NflGame[], { teamId }: NflStandingEntry): number =>
  games.filter((g) => !g.completed && [g.home.teamId, g.away.teamId].includes(teamId)).length;

const countWins = ({ record }: NflStandingEntry): number => record.wins + 0.5 * record.ties;

const getRace = (entries: NflStandingEntry[], games: NflGame[]): Race => {
  const [leader, ...others] = entries;
  const canMatch = (e: NflStandingEntry) => countWins(e) + countLeft(games, e) >= countWins(leader);
  return {
    leader,
    alive: others.filter(canMatch),
    out: others.filter((e) => !canMatch(e)),
    isPlayedOut: entries.every((e) => countLeft(games, e) === 0),
  };
};

const getEliminated = (
  divisions: NflStandingEntry[][],
  games: NflGame[],
  wildCards: number
): NflStandingEntry[] =>
  divisions.flatMap((division) =>
    division.filter((entry) => {
      const most = countWins(entry) + countLeft(games, entry);
      const countAhead = (entries: NflStandingEntry[]) =>
        entries.filter((e) => countWins(e) > most).length;
      const wildCardsTaken = divisions
        .map((entries) => Math.max(0, countAhead(entries) - 1))
        .reduce((sum, count) => sum + count, 0);
      return countAhead(division) > 0 && wildCardsTaken >= wildCards;
    })
  );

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
    race += ` Can no longer win the division, though a wild card is a separate race: ${list(out)}.`;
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

const getInByWinningOut = (
  divisions: NflStandingEntry[][],
  games: NflGame[],
  wildCards: number
): NflStandingEntry[] => {
  const getMost = (entry: NflStandingEntry) => countWins(entry) + countLeft(games, entry);
  return divisions.flatMap((division) =>
    division.filter((entry) => {
      if (countLeft(games, entry) === 0) return false;
      const canReach = (other: NflStandingEntry) =>
        other !== entry && getMost(other) >= getMost(entry);
      return !division.some(canReach) || divisions.flat().filter(canReach).length < wildCards;
    })
  );
};

const getConferenceDivisions = (
  conference: 'AFC' | 'NFC',
  divisionStandings: Record<string, NflStandingEntry[]>
): NflStandingEntry[][] =>
  Object.entries(divisionStandings)
    .filter(([division]) => division.startsWith(conference))
    .map(([, entries]) => entries);

const getOut = (
  conference: 'AFC' | 'NFC',
  seeds: NflStandingEntry[],
  divisionStandings: Record<string, NflStandingEntry[]>,
  games: NflGame[],
  wildCards: number
): NflStandingEntry[] => {
  const divisions = getConferenceDivisions(conference, divisionStandings);
  const seeded = seeds.map((e) => e.teamId);
  return games.every((g) => g.completed)
    ? divisions.flat().filter((e) => !seeded.includes(e.teamId))
    : getEliminated(divisions, games, wildCards);
};

const formatTeams = (conference: 'AFC' | 'NFC', teams: NflStandingEntry[]): string =>
  `${conference}: ${teams.map((e) => e.displayName).join(', ') || 'nobody yet'}`;

const describePlayoffChance = (
  teamId: string,
  out: NflStandingEntry[],
  sure: NflStandingEntry[],
  isOver: boolean
): string => {
  const isOut = out.some((e) => e.teamId === teamId);
  if (isOver) return isOut ? 'Missed the playoffs.' : 'Made the playoffs.';
  if (isOut) return 'Eliminated from the playoffs for certain.';
  if (sure.some((e) => e.teamId === teamId)) {
    return 'Not eliminated. In for certain if they win every game they have left.';
  }
  return 'Not eliminated on record, though a tiebreaker could still leave them out.';
};

const formatSchedules = (games: NflGame[], seeds: NflStandingEntry[]): string => {
  const all = NFL_TEAMS.map((t) => ({ teamId: t.espnId, name: t.displayName }));
  const everyone = formatSchedulesLeft(games, all);
  const contenders = formatSchedulesLeft(
    games,
    seeds.map((e) => ({ teamId: e.teamId, name: e.displayName }))
  );
  return [
    everyone ? `Easiest games left in the NFL, easiest first: ${everyone.easiest}.` : '',
    everyone ? `Hardest games left in the NFL, hardest first: ${everyone.hardest}.` : '',
    contenders
      ? `Hardest path to the title, the teams holding a playoff seed now with the hardest games left, hardest first: ${contenders.hardest}.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
};

const formatAskedTeams = (
  question: string,
  games: NflGame[],
  entries: NflStandingEntry[],
  describeChance: (teamId: string) => string
): string =>
  NFL_TEAMS.filter(({ name, displayName }) =>
    new RegExp(`\\b(${name}|${displayName})\\b`, 'i').test(question)
  )
    .map(({ espnId, displayName }) => {
      const entry = entries.find((e) => e.teamId === espnId);
      const record = entry ? ` ${formatRecord(entry.record)}.` : '';
      const chance = entry ? ` ${describeChance(espnId)}` : '';
      return `Asked about the ${displayName}:${record} Last game: ${formatLastGame(games, espnId, getSideName)}. ${formatGamesLeft(games, espnId, getSideName)}.${chance}`;
    })
    .join('\n');

export const formatNflContext = (games: NflGame[], season: number, question = ''): string => {
  const played = games.filter((g) => g.completed);
  const { bracket, divisionStandings, tieLogs } = runNflSimulation(played, season);
  const races = Object.values(divisionStandings).map((entries) => getRace(entries, games));
  const projected = runNflSimulation(games, season).bracket;
  const brokenTies = tieLogs.filter(({ steps }) => steps.some((step) => step.tieBroken));
  const live = games.filter((g) => g.state === 'in');
  const isOver = played.length === games.length;
  const left = games.filter((g) => !g.completed && g.state !== 'in');
  const next = left.filter((g) => g.week === left[0].week || g.week === (left[0].week ?? 0) + 1);
  const wildCards = getWildCardCount(season);
  const [afcOut, nfcOut] = [
    getOut('AFC', bracket.afc, divisionStandings, games, wildCards),
    getOut('NFC', bracket.nfc, divisionStandings, games, wildCards),
  ];
  const [afcSure, nfcSure] = (['AFC', 'NFC'] as const).map((conference) =>
    getInByWinningOut(getConferenceDivisions(conference, divisionStandings), games, wildCards)
  );

  const standings =
    played.length > 0
      ? [
          `NFL ${season} playoff seeds if the season ended now, from the games already played and the official tiebreakers:`,
          `AFC:\n${formatSeeds(bracket.afc, races)}`,
          `NFC:\n${formatSeeds(bracket.nfc, races)}`,
          `Eliminated from the playoffs for certain, on record:\n${formatTeams('AFC', afcOut)}\n${formatTeams('NFC', nfcOut)}`,
          isOver
            ? ''
            : `In the playoffs for certain if they win every game they have left, whatever the other results, on record:\n${formatTeams('AFC', afcSure)}\n${formatTeams('NFC', nfcSure)}`,
          formatSchedules(games, [...bracket.afc, ...bracket.nfc]),
          `Division standings:\n${Object.entries(divisionStandings)
            .map(([division, entries]) => formatDivision(division, entries, games))
            .join('\n\n')}`,
          brokenTies.length > 0
            ? `How the ties were broken:\n${brokenTies.map(formatTie).join('\n')}`
            : '',
        ]
      : [`No game of the NFL ${season} season has been played yet, so nobody leads.`];

  return [
    formatAskedTeams(question, games, Object.values(divisionStandings).flat(), (teamId) =>
      describePlayoffChance(teamId, [...afcOut, ...nfcOut], [...afcSure, ...nfcSure], isOver)
    ),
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
      : '',
    formatLatestGames(games, getSideName),
    isOver
      ? 'Every regular season game has been played.'
      : `Projected final seeds if the favorite wins every game left${live.length > 0 ? ', and the team ahead now wins each game being played, or the favorite when it is level' : ''}. A projection, not a result:\n${formatForecast('AFC', projected.afc)}\n${formatForecast('NFC', projected.nfc)}`,
  ]
    .filter(Boolean)
    .join('\n\n');
};

export const loadNflSeason = async (): Promise<{ games: NflGame[]; season: number }> => {
  const season = await getDefaultNflSeason();
  return { games: reshapeEspnGames(await getAllSeasonGames(season), season), season };
};

export const loadNflContext = async (question = ''): Promise<string> => {
  try {
    const { games, season } = await loadNflSeason();
    return formatNflContext(games, season, question);
  } catch (error) {
    await logError(error, { action: 'chat-load-nfl' });
    return 'The NFL games and standings could not be loaded. Say so if the question needs them.';
  }
};
