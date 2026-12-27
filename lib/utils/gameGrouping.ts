import { GameLean } from '@/lib/types';

export type WeekDay = {
  label: string;
  games: GameLean[];
};

export const groupGamesByDay = (weekGames: GameLean[]): WeekDay[] => {
  const days = new Map<string, WeekDay>();

  [...weekGames]
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .forEach((game) => {
      const label = new Date(game.date).toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      });
      const day = days.get(label) ?? { label, games: [] };
      day.games.push(game);
      days.set(label, day);
    });

  return [...days.values()];
};
