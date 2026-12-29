import {
  resolveConferenceFromMessage,
  resolveTeamConference,
} from '@/lib/cfb/chat/context-assembly';
import { CFB_CONFERENCE_METADATA, type CFBConferenceAbbreviation } from '@/lib/cfb/constants';
import type {
  createTeamMatcher,
  NamedTeams,
  TeamIndexEntry,
} from '@/lib/cfb/helpers/fuzzy-team-matcher';
import type { PresetScope } from '@/lib/chat/preset-scope';
import { findTeamsInCity, NFL_TEAMS } from '@/lib/nfl/constants';

type TeamMatcher = ReturnType<typeof createTeamMatcher>;

export interface LeagueChoice {
  conf: CFBConferenceAbbreviation | null;
  wantsNfl: boolean;
  teams: TeamIndexEntry[];
  couldBe: string[];
}

export const ASKS_WHICH_TEAMS_CAN =
  /(?<!\bother )\bteams\b(?!.*\bthem\b|.*\bthey\b.*\bif they\b|.*\b(need to|have to|must)\b(?!.*\band\b.*\bif they\b).*\bif they\b).*\bif they (win|beat|lose)\b/i;
const WHOLE_SEASON_SCENARIOS: Array<[string, RegExp]> = [
  ['home_wins', /\b(all|every)\b.*\bhome (team|side)s?\b|\bhome (team|side)s?\b.*\b(all|every)\b/i],
  [
    'away_wins',
    /\b(all|every)\b.*\b(road|away|visiting) (team|side)s?\b|\b(road|away|visiting) (team|side)s?\b.*\b(all|every)\b/i,
  ],
  [
    'flip_results',
    /\b(all|every)\b.*\b((?<!coin )flip(ped)?|reversed?|(gone|went|go) the other way)\b|\b((?<!coin )flip(ped)?|reverse[sd]?)\b.*\b(all|every)\b/i,
  ],
  ['favorites_win', /\bno upsets?\b|\bchalk\b/i],
];

export const WHICH_TEAM_QUESTION = 'Which team do you mean:';

export const askWhichTeam = (couldBe: string[]): string =>
  `${WHICH_TEAM_QUESTION} ${couldBe.slice(0, -1).join(', ')} or ${couldBe.at(-1)}?`;

const ASKS_FOR_LOSSES =
  /\b(home|road|away|visiting) (team|side)s?(\s+(?!(win|wins|won|winning|beat|beats|never|not|no)\b)\w+){0,4}\s+los(e|es|t|ing)\b/i;
const NEXT_WEEK = /\b(this|next) week(end)?\b/i;
const WEEK_NUMBER = /\bweek (\d+)\b/i;
const GAMES_LEFT =
  /\b(remaining|left|rest of|from now on|from here|going forward|(win|wins|lose|loses) out)\b/i;
const LAST_WEEK_OR_ONE_DAY = /\blast week(end)?\b|\b(tonight|today|tomorrow)\b/i;
const OPPOSITE: Record<string, string> = { home_wins: 'away_wins', away_wins: 'home_wins' };

export interface PresetChoice {
  scenario: string;
  scope?: PresetScope;
  week?: number;
}

export const findPresetScenario = (message: string): PresetChoice | null => {
  const found = WHOLE_SEASON_SCENARIOS.filter(([, pattern]) => pattern.test(message));
  if (found.length !== 1 || LAST_WEEK_OR_ONE_DAY.test(message)) return null;
  const [named] = found[0];
  const scenario = ASKS_FOR_LOSSES.test(message) ? OPPOSITE[named] : named;
  if (!scenario) return null;
  const week = message.match(WEEK_NUMBER);
  let scope: PresetScope | null = null;
  if (GAMES_LEFT.test(message)) scope = 'games_left';
  if (NEXT_WEEK.test(message)) scope = 'next_week';
  if (scenario in OPPOSITE) {
    if (week) return { scenario, week: Number(week[1]) };
    return { scenario, scope: scope ?? 'season' };
  }
  const coversGamesLeft = scenario === 'favorites_win' && scope === 'games_left';
  return (!week && !scope) || coversGamesLeft ? { scenario } : null;
};

const REFERS_BACK = /\b(they|them|their|theirs|that team|this team)\b/i;
const NAMES_ITS_OWN_TEAMS =
  /\b(who|nobody|no one|(any|every)(one|body)|teams|(each|every|any|which|what) team)\b.*\b(they|their|theirs)\b/i;
const ASKS_ABOUT_THEM =
  /\b((is|are|was|were) (they|their|theirs)|(if|do|did|have|had|can|could|will|would|should|must) they|them|that team|this team)\b/i;

const NFL_TERMS = /\b(nfl|afc|nfc|super bowl|wild ?cards?)\b/i;
const NFL_SHORT_NAMES = [
  '(?<=the )pack',
  'cards',
  'hawks',
  'big blue',
  'cincy',
  'philly',
  'niners',
  'bucs',
  'pats',
  'jags',
  'phins',
  'vikes',
];
const ABBREVIATIONS_THAT_ARE_WORDS = ['NO', 'TEN'];
const NAMES_ONLY_IN_CAPITALS = ['Pack', 'LA(?! (?:Tech|Monroe|Lafayette)\\b)', 'NY'];

const toWords = (names: string[], flags: string): RegExp =>
  new RegExp(`\\b(${names.join('|')})\\b`, flags);

const cities = NFL_TEAMS.map((t) => t.displayName.replace(` ${t.name}`, ''));
const NFL_CITIES = new Set(cities.map((city) => city.toLowerCase()));
const NFL_NAMES = toWords(
  [
    ...NFL_TEAMS.map((t) => t.displayName),
    ...cities,
    ...NFL_TEAMS.map((t) => t.name),
    ...NFL_SHORT_NAMES,
  ],
  'gi'
);
const NFL_ABBREVIATIONS = toWords(
  [
    ...NFL_TEAMS.map((t) => t.abbrev).filter((a) => !ABBREVIATIONS_THAT_ARE_WORDS.includes(a)),
    ...NAMES_ONLY_IN_CAPITALS,
  ],
  'g'
);
const GOES_TO =
  /\b(go|goes|going|went|gone|travel\w*|head(s|ed|ing)?|trips?|fly|flies|flying|flew|move[sd]?|moving|comes?|coming|came|gets?|getting|got|make it|makes it|made it|making it|way|path|road|route|tickets?|back|returns?|returning) to $/i;
const HEADS_FOR = /\b(head(s|ed|ing)?|bound|leaves?|leaving) for $/i;
const MAKES_IT_TO = /(?<!\bwhat )\b(makes?|made|reach(es|ed)?) $/i;
const PLACE_WORDS = [/\bin $/i, GOES_TO, HEADS_FOR, MAKES_IT_TO];

const isPlaceAfter = (before: string, placeWords = PLACE_WORDS): boolean =>
  placeWords.some((words) => words.test(before));

const leaveOutTitleGameCity = (message: string): string =>
  message.replace(/\bcharlotte\b/gi, (city, start: number) =>
    isPlaceAfter(message.slice(0, start)) ? '' : city
  );

const isInside = (name: string, longer: string): boolean =>
  longer.length > name.length && longer.includes(name);

const findNflNames = (message: string, isAboutCollege: boolean) => {
  const matches = [...message.matchAll(NFL_NAMES), ...message.matchAll(NFL_ABBREVIATIONS)];
  const isAlone = new Set(matches.map((match) => match[0].toLowerCase())).size === 1;
  const placeWords = isAboutCollege && isAlone ? [...PLACE_WORDS, /\bat $/i] : PLACE_WORDS;
  return matches.map((match) => ({
    name: match[0].toLowerCase(),
    isPlace: isPlaceAfter(message.slice(0, match.index), placeWords),
  }));
};

const findSharedCities = (message: string, nflNames: ReturnType<typeof findNflNames>): string[] =>
  nflNames.flatMap(({ name, isPlace }) => {
    const teams = findTeamsInCity(name);
    const isSettled = teams.some((t) => toWords([t.name], 'i').test(message));
    const meansEach = toWords(
      [
        `(both|either|which|any|the two) ${name}`,
        `(an?|best|better|worst|worse) ${name} team`,
        `${name} teams`,
      ],
      'i'
    );
    const isClear = isPlace || isSettled || meansEach.test(message);
    return isClear || teams.length < 2 ? [] : teams.map((t) => t.displayName);
  });

const splitLeagues = (
  message: string,
  matcher: TeamMatcher,
  conf: CFBConferenceAbbreviation | null,
  onNflPage: boolean
): { college: NamedTeams[]; asksNfl: boolean; sharedCities: string[] } => {
  const collegeNames = matcher.findNamedTeams(message).map(({ name }) => name.toLowerCase());
  const nflNames = findNflNames(message, conf !== null).filter(
    ({ name }) => !collegeNames.some((longer) => isInside(name, longer))
  );
  const onlyNfl = nflNames.filter(({ name }) => !collegeNames.includes(name));
  const rest = onlyNfl.reduce(
    (text, { name }) => text.replace(toWords([name], 'gi'), ' '),
    message
  );
  const named = matcher.findNamedTeams(rest);
  const isShared = ({ name }: NamedTeams) => nflNames.some((n) => n.name === name.toLowerCase());
  const onlyCollege = named.filter((n) => !isShared(n));

  const saysNfl =
    NFL_TERMS.test(message) ||
    onlyNfl.some(
      ({ name, isPlace }) => !NFL_CITIES.has(name) || (!isPlace && onlyCollege.length === 0)
    );
  const isNamedInFull = (team: TeamIndexEntry) =>
    onlyCollege.some(({ teams }) => teams.includes(team)) ||
    message.toLowerCase().includes(`${team.school} ${team.mascot}`.toLowerCase());
  const isCollege = (n: NamedTeams) => {
    if (!isShared(n) || n.teams.some(isNamedInFull)) return true;
    if (saysNfl || onNflPage) return false;
    return (
      NFL_CITIES.has(n.name.toLowerCase()) ||
      (conf !== null && n.teams.some((team) => resolveTeamConference(team) === conf))
    );
  };
  return {
    college: named.filter(isCollege),
    asksNfl: saysNfl || !named.every(isCollege),
    sharedCities: findSharedCities(message, onlyNfl),
  };
};

const settleTeams = (
  named: NamedTeams[],
  namedConf: CFBConferenceAbbreviation | null,
  pageConf: CFBConferenceAbbreviation | null
): Pick<LeagueChoice, 'teams' | 'couldBe'> => {
  const settled = new Set(
    named.filter(({ teams }) => teams.length === 1).flatMap(({ teams }) => teams)
  );
  const pageAndOpponents = [pageConf, ...[...settled].map(resolveTeamConference)];
  const couldBe: string[] = [];
  const isIn = (confs: Array<CFBConferenceAbbreviation | null>) => (team: TeamIndexEntry) => {
    const conf = resolveTeamConference(team);
    return conf !== null && confs.includes(conf);
  };

  for (const { teams } of named) {
    if (teams.some((team) => settled.has(team))) continue;
    const likely = [[namedConf], pageAndOpponents].map((confs) => teams.filter(isIn(confs)));
    const choices = likely.find((inConf) => inConf.length > 0) ?? teams;
    if (choices.length === 1) settled.add(choices[0]);
    else couldBe.push(...choices.map((team) => `${team.school} (${team.conference})`));
  }

  const teams = [...settled];
  const isLikely = isIn([namedConf, pageConf]);
  return {
    teams: [...teams.filter(isLikely), ...teams.filter((team) => !isLikely(team))],
    couldBe,
  };
};

const pickFromMessage = (
  question: string,
  page: string | undefined,
  matcher: TeamMatcher
): LeagueChoice & { namesNothing: boolean } => {
  const message = leaveOutTitleGameCity(matcher.correctNames(question));
  const onNflPage = page === 'NFL';
  const pageConf =
    page && page in CFB_CONFERENCE_METADATA ? (page as CFBConferenceAbbreviation) : null;
  const namedConf = resolveConferenceFromMessage(message);
  const { college, asksNfl, sharedCities } = splitLeagues(
    message,
    matcher,
    namedConf ?? pageConf,
    onNflPage
  );
  const { teams, couldBe } = settleTeams(college, namedConf, pageConf);

  const teamConf = teams.length > 0 ? resolveTeamConference(teams[0]) : null;
  const conf = namedConf ?? teamConf ?? (asksNfl || onNflPage ? null : pageConf);
  return {
    conf,
    wantsNfl: asksNfl || (onNflPage && !conf),
    teams,
    couldBe: [...new Set([...couldBe, ...sharedCities])],
    namesNothing: !namedConf && !asksNfl && teams.length === 0 && couldBe.length === 0,
  };
};

export const pickLeague = (
  message: string,
  earlierQuestions: string[],
  page: string | undefined,
  matcher: TeamMatcher
): LeagueChoice => {
  const { namesNothing, ...choice } = pickFromMessage(message, page, matcher);
  const refersBack =
    REFERS_BACK.test(message) &&
    !ASKS_WHICH_TEAMS_CAN.test(message) &&
    (ASKS_ABOUT_THEM.test(message) || !NAMES_ITS_OWN_TEAMS.test(message));
  const hasLeague = choice.conf !== null || choice.wantsNfl;
  if (!namesNothing || (hasLeague && !refersBack)) return choice;
  for (const question of [...earlierQuestions].reverse()) {
    const { namesNothing: isVague, ...earlier } = pickFromMessage(question, page, matcher);
    if (!isVague) return refersBack ? earlier : { ...earlier, teams: [], couldBe: [] };
  }
  return choice;
};
