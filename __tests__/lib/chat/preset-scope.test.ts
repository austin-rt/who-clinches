import { pickScopedGames } from '@/lib/chat/preset-scope';

describe('pickScopedGames', () => {
  it('changes no game and names no week number when no game left has a known week', () => {
    const games = [
      { completed: true, week: 1 },
      { completed: false, week: null },
    ];

    expect(pickScopedGames(games, 'game', 'next_week')).toEqual({
      games: [],
      label: 'every game of the next week',
    });
  });
});
