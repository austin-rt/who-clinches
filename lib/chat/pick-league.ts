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

const FUZZY_MATCH_SCORE = 0.3;
const REFERS_BACK = /\b(they|them|their|theirs|that team|this team)\b/i;

const nicknames = NFL_TEAMS.map((t) => t.name);
const fullNames = NFL_TEAMS.map((t) => t.displayName);
const cities = NFL_TEAMS.map((t) => t.displayName.replace(` ${t.name}`, ''));

const toWords = (names: string[], flags: string): RegExp =>
  new RegExp(`\\b(${names.join('|')})\\b`, flags);

const NFL_TERMS = toWords(
  ['nfl', 'afc', 'nfc', 'super bowl', 'wild ?cards?', 'niners', ...fullNames],
  'i'
);
const NFL_NICKNAMES = toWords(nicknames, 'gi');
const NFL_NAMES = toWords([...fullNames, ...cities, ...nicknames], 'gi');

const isCollegeNickname = (
  nickname: string,
  named: NamedTeams[],
  pageConf: CFBConferenceAbbreviation | null
): boolean => {
  const word = nickname.toLowerCase();
  const isNamedBySchool = (team: TeamIndexEntry) =>
    named.some(({ name, teams }) => name === team.school && teams.includes(team));
  return named.some(({ name, teams }) => {
    const text = name.toLowerCase();
    if (text !== word) return text.includes(word);
    return teams.some(
      (team) =>
        isNamedBySchool(team) || (pageConf !== null && resolveTeamConference(team) === pageConf)
    );
  });
};

const asksAboutNfl = (
  message: string,
  matcher: TeamMatcher,
  pageConf: CFBConferenceAbbreviation | null
): boolean => {
  if (NFL_TERMS.test(message)) return true;
  const found = message.match(NFL_NICKNAMES) ?? [];
  if (found.length === 0) return false;
  const named = matcher.findNamedTeams(message);
  return found.some((nickname) => !isCollegeNickname(nickname, named, pageConf));
};

const findFuzzyTeam = (
  message: string,
  matcher: TeamMatcher,
  pageConf: CFBConferenceAbbreviation | null
): Pick<LeagueChoice, 'team' | 'ambiguousTeams'> => {
  const match = matcher.bestMatch(message);
  if (!match || match.score >= FUZZY_MATCH_SCORE) return { team: null, ambiguousTeams: [] };
  if (matcher.isAmbiguous(message, 0.05)) {
    return { team: null, ambiguousTeams: matcher.topMatches(message, 3).map((m) => m.team) };
  }
  const isOnPage = !pageConf || resolveTeamConference(match.team) === pageConf;
  return { team: isOnPage ? match.team : null, ambiguousTeams: [] };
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
  const asksNfl = asksAboutNfl(message, matcher, pageConf);
  const isNfl = asksNfl || onNflPage;
  const named = namedConf
    ? []
    : matcher.findNamedTeams(isNfl ? message.replace(NFL_NAMES, ' ') : message);

  const canBeMisspelled = !namedConf && !isNfl && named.length === 0;
  const { team, ambiguousTeams } = canBeMisspelled
    ? findFuzzyTeam(message, matcher, pageConf)
    : findTeam(named, pageConf);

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
  if (!namesNothing || !REFERS_BACK.test(message)) return choice;
  for (const question of [...earlierQuestions].reverse()) {
    const { namesNothing: isVague, ...earlier } = pickFromMessage(question, page, matcher);
    if (!isVague) return earlier;
  }
  return choice;
};
