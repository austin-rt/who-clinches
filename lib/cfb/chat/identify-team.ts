import type { createTeamMatcher, TeamIndexEntry } from '@/lib/cfb/helpers/fuzzy-team-matcher';

export const identifyTeam = (
  matcher: ReturnType<typeof createTeamMatcher>,
  query: string,
  isLikely: (team: TeamIndexEntry) => boolean
): TeamIndexEntry | string => {
  const named = matcher.findCandidates(query);
  const candidates =
    named.length > 0 ? named : matcher.findMisspelledTeams(query).flatMap(({ teams }) => teams);
  const likely = candidates.filter(isLikely);
  const choices = likely.length > 0 ? likely : candidates;
  if (choices.length > 1) {
    return `"${query}" could be ${choices.map((t) => t.school).join(' or ')}. Ask the user which one they mean.`;
  }
  return choices[0] ?? `Could not identify team "${query}". Use its full school name.`;
};
