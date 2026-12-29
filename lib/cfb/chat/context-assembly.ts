import { getGames, getTeams } from '@/lib/cfb/cfbd-cached';
import { loadConferenceGames } from '@/lib/cfb/load-conference-games';
import { reshapeCfbdGames } from '@/lib/reshape-games';
import { extractTeamsFromCfbd } from '@/lib/reshape-teams-from-cfbd';
import { runConferenceSimulation } from '@/lib/cfb/runConferenceSimulation';
import {
  CFB_CONFERENCE_METADATA,
  CFBD_CONFERENCE_NAME_TO_ABBR,
  type CFBConferenceAbbreviation,
} from '@/lib/cfb/constants';
import {
  formatGamesLeft,
  formatLastGame,
  formatLatestGames,
  formatLiveGame,
  formatResult,
  formatResults,
  formatSchedulesLeft,
  formatWeeks,
  isChampionship,
} from '@/lib/chat/format-games';
import { CFBD_SEASON_TYPE } from '@/lib/constants';
import { getDefaultSeasonFromCfbd } from '@/lib/cfb/helpers/get-default-season-cfbd';
import { logError } from '@/lib/errorLogger';
import type { TeamIndexEntry } from '@/lib/cfb/helpers/fuzzy-team-matcher';
import type { StandingEntry } from '@/lib/api-types';
import type { GameLean, TeamLean } from '@/lib/types';
import type { RetrievedChunk } from '@/lib/rag/retrieval';

const CFBD_NAME_TO_ROUTE_SLUG: Record<string, CFBConferenceAbbreviation> = {};
for (const [slug, meta] of Object.entries(CFB_CONFERENCE_METADATA)) {
  CFBD_NAME_TO_ROUTE_SLUG[meta.cfbdId] = slug as CFBConferenceAbbreviation;
}

export const resolveConferenceSlug = (
  cfbdConferenceName: string
): CFBConferenceAbbreviation | null => {
  const abbr = CFBD_CONFERENCE_NAME_TO_ABBR[cfbdConferenceName];
  if (abbr && abbr in CFBD_NAME_TO_ROUTE_SLUG) {
    return CFBD_NAME_TO_ROUTE_SLUG[abbr] ?? null;
  }
  return CFBD_NAME_TO_ROUTE_SLUG[cfbdConferenceName] ?? null;
};

const CONFERENCE_ALIASES: Record<string, CFBConferenceAbbreviation> = {
  'big 10': 'b1g',
  'big ten': 'b1g',
  'big 12': 'big12',
  'big twelve': 'big12',
  'pac 12': 'pac',
  'pac twelve': 'pac',
  'sun belt': 'sunbelt',
  'mountain west': 'mwc',
  'conference usa': 'cusa',
  'c-usa': 'cusa',
  'american athletic': 'aac',
};

export const resolveConferenceFromMessage = (message: string): CFBConferenceAbbreviation | null => {
  const mentions = (name: string): boolean => new RegExp(`\\b${name}\\b`, 'i').test(message);

  for (const [alias, conf] of Object.entries(CONFERENCE_ALIASES)) {
    if (mentions(alias)) return conf;
  }

  for (const [abbr, meta] of Object.entries(CFB_CONFERENCE_METADATA)) {
    if ([abbr, meta.name, meta.cfbdId].some(mentions)) return abbr as CFBConferenceAbbreviation;
  }

  return null;
};

interface ConferenceData {
  conf: CFBConferenceAbbreviation;
  season: number;
  games: GameLean[];
  teams: TeamLean[];
  standings: StandingEntry[];
  championship: string[];
}

const loadConferenceData = async (conf: CFBConferenceAbbreviation): Promise<ConferenceData> => {
  const meta = CFB_CONFERENCE_METADATA[conf];
  const season = await getDefaultSeasonFromCfbd();
  const cfbdId = meta.cfbdId;

  const page = await loadConferenceGames(meta, season);
  const pageTeams = new Map(page.teams.map((t) => [t.id, t]));
  const pageGames = new Map(page.events.map((g) => [g._id, g]));

  const [teamsByConf, cfbdGames] = await Promise.all([
    getTeams(season),
    getGames({
      year: season,
      conference: cfbdId,
      seasonType: CFBD_SEASON_TYPE.REGULAR,
    }),
  ]);

  const cfbdTeams = teamsByConf[cfbdId] ?? [];
  const reshapedTeams = extractTeamsFromCfbd(cfbdTeams, cfbdId);
  const teams: TeamLean[] = reshapedTeams.map((t) => ({
    _id: t._id,
    name: t.name,
    displayName: t.displayName,
    shortDisplayName: t.shortDisplayName,
    abbreviation: t.abbreviation,
    mascot: t.mascot,
    alternateNames: t.alternateNames,
    logo: t.logo,
    color: t.color,
    alternateColor: t.alternateColor,
    conferenceId: cfbdId,
    division: t.division,
    record: t.record,
    conferenceStanding: t.conferenceStanding,
    spPlusRating: pageTeams.get(t._id)?.spPlusRating,
    sor: pageTeams.get(t._id)?.sor,
    nationalRank: pageTeams.get(t._id)?.nationalRank,
  }));

  const teamMap = new Map<string, TeamLean>(teams.map((t) => [t._id, t]));
  const reshaped = reshapeCfbdGames(cfbdGames, teamMap);
  const games: GameLean[] = reshaped.games.map((g) => pageGames.get(g.id) ?? { _id: g.id, ...g });

  const completedGames = games.filter((g) => g.completed && g.conferenceGame);

  let standings: ConferenceData['standings'] = [];
  let championship: string[] = [];

  if (completedGames.length > 0) {
    const result = await runConferenceSimulation({
      games: completedGames,
      teams,
      overrides: {},
      conf,
    });
    standings = result.standings;
    championship = result.championship;
  } else {
    standings = teams.map((t, i) => ({
      rank: i + 1,
      teamId: t._id,
      displayName: t.shortDisplayName,
      abbrev: t.abbreviation,
      logo: t.logo,
      color: t.color,
      confRecord: { wins: 0, losses: 0 },
      record: { wins: 0, losses: 0 },
      explainPosition: '',
      nationalRank: null,
    }));
  }

  return {
    conf,
    season,
    games,
    teams,
    standings,
    championship,
  };
};

export const tryLoadConferenceData = (
  conf: CFBConferenceAbbreviation
): Promise<ConferenceData | null> =>
  loadConferenceData(conf).catch(async (error) => {
    await logError(error, { action: 'chat-load-conference', conf });
    return null;
  });

export const formatRagContext = (chunks: RetrievedChunk[]): string => {
  const sections = chunks.map((c) => c.content);
  return 'Relevant tiebreaker rules:\n\n' + sections.join('\n\n');
};

const isRegularSeason = (game: GameLean): boolean =>
  game.gameType?.abbreviation !== 'post' && game.gameType?.abbreviation !== 'spring_post';

const getOverallRecord = (teamId: string, games: GameLean[]): string => {
  const margins = games
    .filter((g) => g.home.teamId === teamId || g.away.teamId === teamId)
    .map((g) => {
      const homeMargin = (g.home.score ?? 0) - (g.away.score ?? 0);
      return g.home.teamId === teamId ? homeMargin : -homeMargin;
    });
  return `${margins.filter((m) => m > 0).length}-${margins.filter((m) => m < 0).length}`;
};

const getName = (names: Map<string, string>, side: GameLean['home']): string =>
  names.get(side.teamId) ?? side.shortDisplayName ?? side.displayName ?? side.abbrev;

const getOutOfTitleRace = (standings: StandingEntry[], games: GameLean[]): StandingEntry[] => {
  const getRange = ({ teamId, confRecord: { wins, losses } }: StandingEntry) => {
    const left = games.filter(
      (g) => !g.completed && [g.home.teamId, g.away.teamId].includes(teamId)
    ).length;
    const total = wins + losses + left;
    return { worst: wins / total, best: (wins + left) / total };
  };
  return standings.filter((s) => {
    const { best } = getRange(s);
    const ahead = standings.filter(
      (other) => other.division === s.division && getRange(other).worst > best
    );
    return ahead.length >= (s.division ? 1 : 2);
  });
};

const findTitleGame = ({ games, teams }: ConferenceData): GameLean | undefined => {
  const ids = teams.map((t) => t._id);
  return games.find(
    (g) =>
      isRegularSeason(g) &&
      g.conferenceGame &&
      isChampionship(g) &&
      [g.home.teamId, g.away.teamId].every((id) => ids.includes(id))
  );
};

const formatTitleRace = (data: ConferenceData): string => {
  const { games, teams, standings, championship } = data;
  const names = new Map(teams.map((t) => [t._id, t.shortDisplayName]));
  const list = (ids: string[]) => ids.map((id) => names.get(id) ?? id).join(', ');
  const confGames = games.filter(
    (g) => isRegularSeason(g) && g.conferenceGame && !isChampionship(g)
  );
  const title = findTitleGame(data);
  const isPlayedOut = confGames.every((g) => g.completed);
  if (title || isPlayedOut) {
    const finalists = title ? [title.home.teamId, title.away.teamId] : championship;
    const winner = title?.completed
      ? [title.home, title.away].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0].teamId
      : null;
    const stillIn = winner ? [winner] : finalists;
    const others = standings.map((s) => s.teamId).filter((id) => !stillIn.includes(id));
    const schedule = isPlayedOut
      ? ` No conference game is left${winner ? ` and the title race is over, so no team, ${list([winner])} included, has an easy or a hard path or schedule remaining.` : ', so nobody has an easy or a hard schedule remaining.'}`
      : '';
    if (title && winner) {
      return `The championship game has been played, so the title race is over: ${formatResult(title, (side) => getName(names, side))} and won the title.${standings[0] && standings[0].teamId !== winner ? ` The standings keep their order, with ${list([standings[0].teamId])} first.` : ''} Every team except ${list([winner])} is eliminated from the conference title race and has no path to the title: ${list(others)}.${schedule}`;
    }
    return `The championship game is set, so these are eliminated from the conference title race: ${list(others)}.${schedule}`;
  }
  const out = getOutOfTitleRace(standings, confGames).map((s) => s.teamId);
  const schedules = formatSchedulesLeft(
    confGames,
    teams.map((t) => ({ teamId: t._id, name: t.shortDisplayName }))
  );
  return [
    `Eliminated from the conference title race for certain, on record: ${list(out) || 'nobody yet'}.`,
    schedules ? `Easiest conference games left, easiest first: ${schedules.easiest}.` : '',
    schedules
      ? `Hardest conference games left, hardest first, which is the hardest path to the title: ${schedules.hardest}.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
};

const describeTeams = ({ games, teams }: ConferenceData) => {
  const names = new Map(teams.map((t) => [t._id, t.shortDisplayName]));
  const getSideName = (side: GameLean['home']) => getName(names, side);
  const regular = games.filter(isRegularSeason);
  const played = games.filter((g) => g.completed);
  return {
    names,
    hasStarted: played.some((g) => g.conferenceGame),
    getRecord: (s: StandingEntry) =>
      `${getOverallRecord(s.teamId, played)} overall, ${s.confRecord.wins}-${s.confRecord.losses} in the conference.`,
    getGames: (s: StandingEntry) =>
      `Last game: ${formatLastGame(regular, s.teamId, getSideName)}. ${formatGamesLeft(regular, s.teamId, getSideName)}.`,
  };
};

const formatAskedTeams = (data: ConferenceData, askedIds: string[]): string => {
  const { names, hasStarted, getRecord, getGames } = describeTeams(data);
  const { standings } = data;
  return standings
    .filter((s) => askedIds.includes(s.teamId))
    .map((s) => {
      const group = standings.filter((o) => o.division === s.division);
      const scope = s.division ? `${s.division} division` : 'conference';
      const place = hasStarted
        ? ` place ${s.rank} of ${group.length} in the ${scope} standings.`
        : '';
      return `Asked about ${names.get(s.teamId) ?? s.displayName}:${place} ${getRecord(s)} ${getGames(s)}`;
    })
    .join('\n');
};

const formatStandings = (data: ConferenceData): string => {
  const { standings, championship } = data;
  const { names, hasStarted, getRecord, getGames } = describeTeams(data);
  const lines = standings.map((s) => {
    const reason = s.explainPosition ? ` ${s.explainPosition}` : '';
    const division = s.division ? `${s.division} ` : '';
    const place = hasStarted ? `${division}${s.rank}. ` : '';
    return `${place}${names.get(s.teamId) ?? s.displayName}: ${getRecord(s)}${reason} ${getGames(s)}`;
  });
  if (!hasStarted) {
    return `No conference game has been played yet, so nobody leads. The teams, in no order:\n${lines.join('\n')}`;
  }
  const [first, second] = championship.map((id) => names.get(id) ?? id);
  const title = findTitleGame(data);
  const isAsRanked =
    !title || [title.home.teamId, title.away.teamId].every((id) => championship.includes(id));
  const matchup =
    first && second && isAsRanked
      ? `\nThe tiebreakers ${title ? 'sent' : 'send'} ${first} and ${second} to the championship game${title ? '' : ', as of the games played'}.`
      : '';
  const firstPlace = standings
    .filter((s) => s.rank === 1)
    .map((s) => `${names.get(s.teamId) ?? s.displayName}${s.division ? ` (${s.division})` : ''}`);
  const hasDivisions = standings.some((s) => s.division);
  const divisions = hasDivisions ? '' : 'The conference has no divisions. ';
  const lastRank = Math.max(...standings.map((s) => s.rank));
  const lastPlace = hasDivisions
    ? ''
    : ` Last in the standings: ${standings
        .filter((s) => s.rank === lastRank)
        .map((s) => names.get(s.teamId) ?? s.displayName)
        .join(', ')}.`;
  return `${divisions}First in the standings: ${firstPlace.join(', ')}.${lastPlace} Winning or losing the championship game does not change the order.\n\nStandings from the games already played, ties broken with the official tiebreakers:\n${lines.join('\n')}${matchup}`;
};

const describeTitleGame = (
  title: GameLean,
  getSideName: (side: GameLean['home']) => string,
  formatFixture: (game: GameLean) => string
): string => {
  if (title.completed) return `${formatResult(title, getSideName)}, final`;
  return `${formatFixture(title)}, ${title.state === 'in' ? 'being played now' : 'not played yet'}`;
};

const describeGamesLeft = (
  next: GameLean[],
  live: GameLean[],
  title: GameLean | undefined,
  formatFixture: (game: GameLean) => string
): string => {
  if (next.length > 0) return `Next games:\n${formatWeeks(next, formatFixture)}`;
  if (live.some((g) => g !== title)) {
    return 'No regular season game is left to start, and the games being played now are the last.';
  }
  return 'Every regular season game has been played.';
};

const formatGames = (data: ConferenceData): string => {
  const { games, teams } = data;
  const names = new Map(teams.map((t) => [t._id, t.shortDisplayName]));
  const getSideName = (side: GameLean['home']) => getName(names, side);
  const formatFixture = (g: GameLean) => `${getSideName(g.away)} at ${getSideName(g.home)}`;

  const regular = games.filter(isRegularSeason);
  if (!regular.some((g) => g.conferenceGame)) {
    return 'No conference games have been scheduled yet for this season.';
  }

  const title = findTitleGame(data);
  const live = regular.filter((g) => g.state === 'in');
  const left = regular.filter((g) => !g.completed && g.state !== 'in' && g !== title);
  const next = left.filter((g) => g.week === left[0].week);

  return [
    title ? `Championship game: ${describeTitleGame(title, getSideName, formatFixture)}.` : '',
    live.length > 0
      ? `Being played now, not final:\n${live.map((g) => formatLiveGame(g, getSideName)).join('\n')}`
      : '',
    formatLatestGames(regular, getSideName),
    describeGamesLeft(next, live, title, formatFixture),
    regular.some((g) => g.completed)
      ? `Every result so far, by team:\n${teams
          .map((t) => `${t.shortDisplayName}: ${formatResults(regular, t._id, getSideName)}`)
          .join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
};

export const formatConferenceContext = (data: ConferenceData, askedIds: string[] = []): string => {
  const { name } = CFB_CONFERENCE_METADATA[data.conf];
  const hasStarted = data.games.some((g) => g.completed && g.conferenceGame);
  return [
    formatAskedTeams(data, askedIds),
    `${name} football, ${data.season} season. Bowl and playoff games are not in these records or results, and neither is who is in or out of the College Football Playoff.`,
    formatStandings(data),
    hasStarted ? formatTitleRace(data) : '',
    formatGames(data),
  ]
    .filter(Boolean)
    .join('\n\n');
};

export const resolveTeamConference = (team: TeamIndexEntry): CFBConferenceAbbreviation | null => {
  if (!team.conference) return null;
  return resolveConferenceSlug(team.conference);
};
