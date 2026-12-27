export interface TeamIndexEntry {
  id: number;
  school: string;
  mascot: string | null;
  abbreviation: string;
  alternateNames: string[];
  conference: string | null;
}

export interface NamedTeams {
  name: string;
  teams: TeamIndexEntry[];
}

const SHORT_NAME_LENGTH = 4;

const toNamePattern = (name: string): RegExp => {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w&])${escaped}(?![\\w&])`, name.length > SHORT_NAME_LENGTH ? 'i' : '');
};

const MISSPELLED_NAME_LENGTH = 6;
const LONG_NAME_LENGTH = 8;
const WORDS_CLOSE_TO_A_NAME = ['sooner', 'tiers', 'pursue', 'standard'];

const countEdits = (a: string, b: string): number => {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    rows.push([i]);
    for (let j = 1; j <= b.length; j++) {
      const isSwap = a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        isSwap ? rows[i - 2][j - 2] + 1 : Infinity
      );
    }
  }
  return rows[a.length][b.length];
};

const countWords = (text: string): number => text.split(' ').length;

const isMisspelling = (words: string, name: string, isSchool: boolean): boolean => {
  const canHaveTwoEdits =
    isSchool && name.length >= LONG_NAME_LENGTH && countWords(words) === countWords(name);
  return (
    !WORDS_CLOSE_TO_A_NAME.includes(words) &&
    name.length >= MISSPELLED_NAME_LENGTH &&
    words[0] === name[0] &&
    countEdits(words, name) <= (canHaveTwoEdits ? 2 : 1)
  );
};

export const createTeamMatcher = (teams: TeamIndexEntry[]) => {
  const teamsByName = new Map<string, NamedTeams>();
  for (const team of teams) {
    for (const name of [team.school, team.mascot, ...team.alternateNames]) {
      if (!name) continue;
      const key = name.length > SHORT_NAME_LENGTH ? name.toLowerCase() : name;
      const entry = teamsByName.get(key) ?? { name, teams: [] };
      if (team.school === name) entry.name = name;
      if (!entry.teams.includes(team)) entry.teams.push(team);
      teamsByName.set(key, entry);
    }
  }

  const names = [...teamsByName.values()]
    .map(({ name, teams: sharers }) => {
      const owner = sharers.find((team) => team.school === name);
      return { name, teams: owner ? [owner] : sharers, pattern: toNamePattern(name) };
    })
    .sort((a, b) => b.name.length - a.name.length);

  const findNamedTeams = (query: string): NamedTeams[] => {
    let rest = query;
    return names.flatMap(({ name, teams: named, pattern }) => {
      if (!pattern.test(rest)) return [];
      rest = rest.replace(pattern, ' ');
      return [{ name, teams: named }];
    });
  };

  const findMisspelledTeams = (query: string): NamedTeams[] => {
    let rest = (query.toLowerCase().match(/[a-z&]+/g) ?? []).join(' ');
    return names.flatMap(({ name, teams: named }) => {
      const isSchool = named.some((team) => team.school === name);
      if (!isSchool && !named.some((team) => team.mascot === name)) return [];
      const words = rest.split(' ');
      const phrase = [3, 2, 1]
        .flatMap((size) =>
          words.slice(0, words.length - size + 1).map((_, i) => words.slice(i, i + size).join(' '))
        )
        .find((candidate) => isMisspelling(candidate, name.toLowerCase(), isSchool));
      if (!phrase) return [];
      rest = ` ${rest} `.replace(` ${phrase} `, ' | ').trim();
      return [{ name, teams: named }];
    });
  };

  const findCandidates = (query: string): TeamIndexEntry[] => {
    const [longest, ...others] = findNamedTeams(query);
    if (!longest) return [];
    return others.reduce((candidates, { teams: named }) => {
      const inBoth = candidates.filter((team) => named.includes(team));
      return inBoth.length > 0 ? inBoth : candidates;
    }, longest.teams);
  };

  return { findNamedTeams, findMisspelledTeams, findCandidates };
};
