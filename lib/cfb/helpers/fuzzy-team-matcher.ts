import Fuse, { type IFuseOptions } from 'fuse.js';

export interface TeamIndexEntry {
  id: number;
  school: string;
  mascot: string | null;
  abbreviation: string;
  alternateNames: string[];
  conference: string | null;
}

const fuseOptions: IFuseOptions<TeamIndexEntry> = {
  keys: [
    { name: 'school', weight: 0.35 },
    { name: 'mascot', weight: 0.25 },
    { name: 'abbreviation', weight: 0.2 },
    { name: 'alternateNames', weight: 0.2 },
  ],
  threshold: 0.35,
  includeScore: true,
};

export interface FuzzyMatchResult {
  team: TeamIndexEntry;
  score: number;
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
const LONG_NAME_LENGTH = 10;
const WORDS_CLOSE_TO_A_NAME = ['sooner', 'tiers', 'pursue'];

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

const isMisspelling = (words: string, name: string): boolean =>
  !WORDS_CLOSE_TO_A_NAME.includes(words) &&
  name.length >= MISSPELLED_NAME_LENGTH &&
  words[0] === name[0] &&
  countEdits(words, name) <= (name.length >= LONG_NAME_LENGTH ? 2 : 1);

export const createTeamMatcher = (teams: TeamIndexEntry[]) => {
  const fuse = new Fuse(teams, fuseOptions);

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
    const words = query.toLowerCase().match(/[a-z&]+/g) ?? [];
    const phrases = [3, 2, 1].flatMap((size) =>
      words.slice(0, words.length - size + 1).map((_, i) => words.slice(i, i + size).join(' '))
    );
    return names
      .filter(({ name, teams: named }) => named.some((t) => [t.school, t.mascot].includes(name)))
      .filter(({ name }) => phrases.some((phrase) => isMisspelling(phrase, name.toLowerCase())))
      .map(({ name, teams: named }) => ({ name, teams: named }));
  };

  const findCandidates = (query: string): TeamIndexEntry[] => {
    const [longest, ...others] = findNamedTeams(query);
    if (!longest) return [];
    return others.reduce((candidates, { teams: named }) => {
      const inBoth = candidates.filter((team) => named.includes(team));
      return inBoth.length > 0 ? inBoth : candidates;
    }, longest.teams);
  };

  return {
    findNamedTeams,
    findMisspelledTeams,
    findCandidates,

    search: (query: string, limit: number = 5): FuzzyMatchResult[] =>
      fuse.search(query, { limit }).map((r) => ({ team: r.item, score: r.score ?? 1 })),

    bestMatch: (query: string): FuzzyMatchResult | null => {
      const [named] = findCandidates(query);
      if (named) return { team: named, score: 0 };

      const direct = fuse.search(query, { limit: 1 });
      if (direct.length > 0 && (direct[0].score ?? 1) < 0.15) {
        return { team: direct[0].item, score: direct[0].score ?? 1 };
      }

      const words = query
        .replace(/[^a-zA-Z\s]/g, '')
        .split(/\s+/)
        .filter(Boolean);
      let best: FuzzyMatchResult | null = null;
      for (let len = 3; len >= 1; len--) {
        for (let i = 0; i <= words.length - len; i++) {
          const ngram = words.slice(i, i + len).join(' ');
          if (ngram.length < 2) continue;
          const results = fuse.search(ngram, { limit: 1 });
          if (results.length > 0) {
            const score = results[0].score ?? 1;
            if (!best || score < best.score) {
              best = { team: results[0].item, score };
            }
          }
        }
      }
      return best;
    },
  };
};
