import type { Game } from 'cfbd';

export const LIVE_GAMES_TTL_SECONDS = 30;
export const IMMINENT_GAMES_TTL_SECONDS = 300;
export const PENDING_GAMES_TTL_SECONDS = 6 * 60 * 60;
export const SCOREBOARD_TTL_SECONDS = 10;
export const LIVE_WINDOW_MS = 6 * 60 * 60 * 1000;
export const IMMINENT_WINDOW_MS = 3 * 60 * 60 * 1000;

const startedAt = (game: Pick<Game, 'startDate'>): number => new Date(game.startDate).getTime();

export const getGamesCacheTtl = (
  games: Array<Pick<Game, 'completed' | 'startDate'>>,
  now: number = Date.now()
): number | undefined => {
  if (games.length === 0) return PENDING_GAMES_TTL_SECONDS;

  const pending = games.filter((game) => !game.completed);
  if (pending.length === 0) return undefined;

  const hasLive = pending.some((game) => {
    const start = startedAt(game);
    return Number.isFinite(start) && start <= now && now - start <= LIVE_WINDOW_MS;
  });
  if (hasLive) return LIVE_GAMES_TTL_SECONDS;

  const hasImminent = pending.some((game) => {
    const start = startedAt(game);
    return Number.isFinite(start) && start > now && start - now <= IMMINENT_WINDOW_MS;
  });
  if (hasImminent) return IMMINENT_GAMES_TTL_SECONDS;

  return PENDING_GAMES_TTL_SECONDS;
};
