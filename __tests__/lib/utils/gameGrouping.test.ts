import { groupGamesByDay } from '@/lib/utils/gameGrouping';
import { GameLean } from '@/lib/types';

const game = (id: string, date: string) => ({ id, date }) as GameLean;

describe('groupGamesByDay', () => {
  it('lists an NFL opening week from its first date to its last', () => {
    const days = groupGamesByDay([
      game('sunday', '2026-09-13T17:00Z'),
      game('monday', '2026-09-14T17:00Z'),
      game('wednesday', '2026-09-09T17:00Z'),
      game('thursday', '2026-09-10T17:00Z'),
    ]);

    expect(days.map((day) => day.label)).toEqual([
      'Wednesday, Sep 9',
      'Thursday, Sep 10',
      'Sunday, Sep 13',
      'Monday, Sep 14',
    ]);
  });

  it('keeps two dates apart when they fall on the same day of the week', () => {
    const days = groupGamesByDay([
      game('first', '2026-08-29T17:00Z'),
      game('second', '2026-09-05T17:00Z'),
      game('third', '2026-09-05T20:00Z'),
    ]);

    expect(days.map((day) => day.games.map(({ id }) => id))).toEqual([
      ['first'],
      ['second', 'third'],
    ]);
  });
});
