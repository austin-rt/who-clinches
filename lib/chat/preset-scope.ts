import type { Game } from '@/lib/types';

export type PresetScope = 'season' | 'games_left' | 'next_week';

export const PRESET_SCOPES: PresetScope[] = ['season', 'games_left', 'next_week'];

export const PRESET_SCOPE_DESCRIPTION =
  'For home_wins and away_wins only. season (the default) changes every game, the ones already played included. ' +
  'games_left changes only the games not played yet. next_week changes only the next week that has games left.';

export const PRESET_WEEK_DESCRIPTION =
  'For home_wins and away_wins only: change only the games of this week number, in place of scope.';

export const pickScopedGames = <G extends Pick<Game, 'completed' | 'week'>>(
  games: G[],
  noun: string,
  scope: PresetScope = 'season',
  week?: number
): { games: G[]; label: string } => {
  if (week !== undefined) {
    return { games: games.filter((g) => g.week === week), label: `every ${noun} of week ${week}` };
  }
  const left = games.filter((g) => !g.completed);
  if (scope === 'games_left') return { games: left, label: `every ${noun} left` };
  if (scope === 'next_week') {
    const weeks = left.flatMap((g) => (typeof g.week === 'number' ? [g.week] : []));
    if (weeks.length === 0) return { games: [], label: `every ${noun} of the next week` };
    const next = Math.min(...weeks);
    return { games: left.filter((g) => g.week === next), label: `every ${noun} of week ${next}` };
  }
  return {
    games,
    label: `every ${noun} of the season, the games already played included`,
  };
};
