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

const toNamePattern = (name: string, isSchool: boolean): RegExp => {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ignoresCase = isSchool || name.length > SHORT_NAME_LENGTH;
  return new RegExp(`(?<![\\w&])${escaped}(?![\\w&])`, ignoresCase ? 'i' : '');
};

const MISSPELLED_NAME_LENGTH = 6;
const LONG_NAME_LENGTH = 8;
const WORDS_CLOSE_TO_A_NAME = [
  ...['sooner', 'tiers', 'pursue', 'standard', 'stafford'],
  ...['stat', 'stats', 'slate', 'stage', 'stake'],
];

const spellOut = (text: string): string =>
  text
    .replace(/\b([a-z]|st)\./gi, '$1')
    .replace(/(?<=\w )st\b/gi, 'State')
    .replace(/\bnorth carolina state\b/gi, 'NC State');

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

const isMisspelling = (words: string, name: string, isSchool: boolean): boolean => {
  const isOneWord = !`${words}${name}`.includes(' ');
  const canHaveTwoEdits = isSchool && isOneWord && name.length >= LONG_NAME_LENGTH;
  return (
    !words.split(' ').some((word) => WORDS_CLOSE_TO_A_NAME.includes(word)) &&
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
      return { name, teams: owner ? [owner] : sharers, pattern: toNamePattern(name, !!owner) };
    })
    .sort((a, b) => b.name.length - a.name.length);

  const findNamedTeams = (query: string): NamedTeams[] => {
    let rest = query;
    return names.flatMap(({ name, teams: named, pattern }) => {
      if (!pattern.test(rest)) return [];
      rest = rest.replace(new RegExp(pattern.source, `${pattern.flags}g`), ' ');
      return [{ name, teams: named }];
    });
  };

  const correctNames = (query: string): string =>
    names.reduce((text, { name, teams: named }) => {
      const isSchool = named.some((team) => team.school === name);
      if (!isSchool && !named.some((team) => team.mascot === name)) return text;
      const words = [...text.matchAll(/[a-z&]+/gi)];
      const phrases = [3, 2, 1].flatMap((size) =>
        words.slice(0, words.length - size + 1).map((first, i) => {
          const last = words[i + size - 1];
          return { start: first.index, end: last.index + last[0].length };
        })
      );
      const exact = phrases.filter(({ start, end }) =>
        teamsByName.has(text.slice(start, end).toLowerCase())
      );
      const misspelled = phrases.find(({ start, end }) => {
        const phrase = text.slice(start, end).toLowerCase();
        const isInsideName = exact.some((name) => name.start <= start && end <= name.end);
        return !isInsideName && isMisspelling(phrase, name.toLowerCase(), isSchool);
      });
      if (!misspelled) return text;
      return text.slice(0, misspelled.start) + name + text.slice(misspelled.end);
    }, spellOut(query));

  const findCandidates = (query: string): TeamIndexEntry[] => {
    const [longest, ...others] = findNamedTeams(query);
    if (!longest) return [];
    return others.reduce((candidates, { teams: named }) => {
      const inBoth = candidates.filter((team) => named.includes(team));
      return inBoth.length > 0 ? inBoth : candidates;
    }, longest.teams);
  };

  return { findNamedTeams, findCandidates, correctNames };
};
