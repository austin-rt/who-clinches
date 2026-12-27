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
import { NFL_TEAMS } from '@/lib/nfl/constants';

type TeamMatcher = ReturnType<typeof createTeamMatcher>;

export interface LeagueChoice {
  conf: CFBConferenceAbbreviation | null;
  wantsNfl: boolean;
  team: TeamIndexEntry | null;
  ambiguousTeams: TeamIndexEntry[];
}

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
const ABBREVIATIONS_THAT_ARE_WORDS = ['CAR', 'DEN', 'MIN', 'NE', 'NO', 'SEA', 'TEN'];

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
  NFL_TEAMS.map((t) => t.abbrev).filter((a) => !ABBREVIATIONS_THAT_ARE_WORDS.includes(a)),
  'g'
);

const isInside = (name: string, longer: string): boolean =>
  longer.length > name.length && longer.includes(name);

const findNflNames = (message: string) =>
  [...message.matchAll(NFL_NAMES), ...message.matchAll(NFL_ABBREVIATIONS)].map((match) => ({
    name: match[0].toLowerCase(),
    isPlace: /\bin $/i.test(message.slice(0, match.index)),
  }));

const splitLeagues = (
  message: string,
  matcher: TeamMatcher,
  conf: CFBConferenceAbbreviation | null,
  onNflPage: boolean
): { college: NamedTeams[]; asksNfl: boolean } => {
  const collegeNames = matcher.findNamedTeams(message).map(({ name }) => name.toLowerCase());
  const nflNames = findNflNames(message).filter(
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
  };
};

const findTeam = (
  named: NamedTeams[],
  pageConf: CFBConferenceAbbreviation | null
): Pick<LeagueChoice, 'team' | 'ambiguousTeams'> => {
  const unique = named.filter(({ teams }) => teams.length === 1);
  const teams = (unique.length > 0 ? unique : named.slice(0, 1)).flatMap((n) => n.teams);
  const onPage = teams.filter((team) => resolveTeamConference(team) === pageConf);
  const candidates = pageConf && onPage.length > 0 ? onPage : teams;
  return unique.length > 0 || candidates.length === 1
    ? { team: candidates[0], ambiguousTeams: [] }
    : { team: null, ambiguousTeams: candidates };
};

const pickFromMessage = (
  message: string,
  page: string | undefined,
  matcher: TeamMatcher
): LeagueChoice & { namesNothing: boolean } => {
  const onNflPage = page === 'NFL';
  const pageConf =
    page && page in CFB_CONFERENCE_METADATA ? (page as CFBConferenceAbbreviation) : null;
  const namedConf = resolveConferenceFromMessage(message);
  const { college, asksNfl } = splitLeagues(message, matcher, namedConf ?? pageConf, onNflPage);
  const isNfl = asksNfl || onNflPage;
  const canBeMisspelled = !isNfl && college.length === 0;
  const named = canBeMisspelled ? matcher.findMisspelledTeams(message) : college;
  const { team, ambiguousTeams } = findTeam(namedConf ? [] : named, pageConf);

  const [sharedConf, ...otherConfs] = new Set(ambiguousTeams.map(resolveTeamConference));
  const teamConf = team
    ? resolveTeamConference(team)
    : (otherConfs.length === 0 && sharedConf) || null;
  const conf = namedConf ?? teamConf ?? (isNfl ? null : pageConf);
  return {
    conf,
    wantsNfl: asksNfl || (onNflPage && !conf),
    team,
    ambiguousTeams,
    namesNothing: !namedConf && !asksNfl && !team && ambiguousTeams.length === 0,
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
    (ASKS_ABOUT_THEM.test(message) || !NAMES_ITS_OWN_TEAMS.test(message));
  if (!namesNothing || !refersBack) return choice;
  for (const question of [...earlierQuestions].reverse()) {
    const { namesNothing: isVague, ...earlier } = pickFromMessage(question, page, matcher);
    if (!isVague) return earlier;
  }
  return choice;
};
