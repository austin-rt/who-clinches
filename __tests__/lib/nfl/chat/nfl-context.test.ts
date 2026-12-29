import { formatNflContext } from '@/lib/nfl/chat/nfl-context';
import type { NflGame } from '@/lib/nfl/types';
import { NFL_SEASON, makeNflGame } from './nfl-games';

describe('formatNflContext', () => {
  const text = formatNflContext(NFL_SEASON, 2026);

  it('says which teams can still match a division leader and which are out', () => {
    const open = NFL_SEASON.filter((g) => !(g.week === 3 && g.away.abbrev === 'BUF'));
    expect(formatNflContext(open, 2026)).toContain(
      'AFC East. Nobody has clinched the division on record yet. Still able to match the Buffalo Bills on record: New England Patriots. Can no longer win the division, though a wild card is a separate race: Miami Dolphins, New York Jets.'
    );
  });

  describe('eliminated teams', () => {
    const beat = (winner: string, loser: string, week: number) =>
      makeNflGame(week, [winner, 20], [loser, 10]);
    const WINNERS = ['BUF', 'NE', 'BAL', 'CIN', 'HOU', 'IND'];
    const NFC_OPPONENTS = ['DAL', 'PHI', 'NYG', 'WSH', 'CHI', 'DET'];
    const wins = (winners: string[]) =>
      winners.flatMap((winner, i) => [
        beat(winner, NFC_OPPONENTS[i], 1),
        beat(winner, NFC_OPPONENTS[i], 2),
      ]);
    const jetsLeft = makeNflGame(3, ['NYJ', null], ['GB', null], 'pre');
    const readAfc = (games: NflGame[], season = 2026) =>
      formatNflContext(games, season)
        .match(/on record:\nAFC: (.*)/)?.[1]
        .split(', ') ?? [];

    it('are those the division and every wild card are out of reach for', () => {
      expect(readAfc([...wins(WINNERS), jetsLeft])).toContain('New York Jets');
    });

    it('leave out a team that can still match the last wild card', () => {
      expect(
        readAfc([...wins(WINNERS), jetsLeft, { ...jetsLeft, id: 'x', week: 4 }])
      ).not.toContain('New York Jets');
    });

    it('leave out a team when only two wild cards are out of reach', () => {
      expect(readAfc([...wins(WINNERS.slice(0, 5)), jetsLeft])).not.toContain('New York Jets');
    });

    it('take a team when both wild cards of a season before 2020 are out of reach', () => {
      expect(readAfc([...wins(WINNERS.slice(0, 5)), jetsLeft], 2019)).toContain('New York Jets');
    });

    it('leave out a team that can still win its division', () => {
      expect(readAfc([...wins(WINNERS), jetsLeft])).not.toContain('Kansas City Chiefs');
    });

    it('are nobody before any is certain', () => {
      expect(readAfc(NFL_SEASON)).toEqual(['nobody yet']);
    });

    it('are all the teams without a seed once every game is played', () => {
      expect(readAfc(wins(WINNERS))).toHaveLength(9);
    });

    it.each([
      [
        'Jets',
        'are out',
        [...wins(WINNERS), jetsLeft],
        'Eliminated from the playoffs for certain.',
      ],
      [
        'Jets',
        'are in by winning out',
        [...wins(WINNERS.slice(0, 2)), jetsLeft],
        'Not eliminated. In for certain if they win every game they have left.',
      ],
      [
        'Jets',
        'are neither',
        [...wins(WINNERS.slice(0, 3)), jetsLeft],
        '(week 3). Not eliminated on record, though a tiebreaker could still leave them out.',
      ],
      ['Jets', 'missed the playoffs', wins(WINNERS), 'Missed the playoffs.'],
      ['Bills', 'made the playoffs', wins(WINNERS), 'Made the playoffs.'],
    ])('tell a question about the %s that they %s', (team, _name, games, expected) => {
      const asked = formatNflContext(games, 2026, `How are the ${team} doing?`).split('\n')[0];
      expect(asked.endsWith(expected)).toBe(true);
    });

    describe('the teams in for certain by winning out', () => {
      const readAfcSure = (games: NflGame[]) =>
        formatNflContext(games, 2026)
          .match(/whatever the other results, on record:\nAFC: (.*)/)?.[1]
          .split(', ') ?? [];

      const oneWinEach = (winners: string[]) =>
        winners.map((winner, i) => beat(winner, NFC_OPPONENTS[i], 1));

      it.each([
        ['two other teams can match it', wins(WINNERS.slice(0, 2)), ['New York Jets']],
        [
          'only teams outside its division can match it',
          wins(['BAL', 'CIN', 'HOU']),
          ['New York Jets'],
        ],
        [
          'three other teams, a division rival among them, can match it',
          wins(WINNERS.slice(0, 3)),
          ['nobody yet'],
        ],
        [
          'three other teams, a division rival among them, can draw level with it',
          oneWinEach(WINNERS.slice(0, 3)),
          ['nobody yet'],
        ],
      ])('take a team when %s', (_name, games, expected) => {
        expect(readAfcSure([...games, jetsLeft])).toEqual(expected);
      });
    });
  });

  describe('the schedules left', () => {
    const season = [
      ...NFL_SEASON.slice(0, 4),
      makeNflGame(5, ['NYJ', null], ['BUF', null], 'pre'),
      makeNflGame(5, ['NE', null], ['MIA', null], 'pre'),
    ];

    it('names the easiest and the hardest games left', () => {
      expect(formatNflContext(season, 2026)).toContain(
        'Easiest games left in the NFL, easiest first: New England Patriots (opponents a combined 0-2), Buffalo Bills (opponents a combined 0-1), Miami Dolphins (opponents a combined 1-1).\n' +
          'Hardest games left in the NFL, hardest first: New York Jets (opponents a combined 3-0), Miami Dolphins (opponents a combined 1-1), Buffalo Bills (opponents a combined 0-1).'
      );
    });

    it('names the hardest path among the teams that hold a seed', () => {
      expect(formatNflContext(season, 2026)).toContain(
        'hardest games left, hardest first: New York Jets (opponents a combined 3-0), Buffalo Bills (opponents a combined 0-1), New England Patriots (opponents a combined 0-2).'
      );
    });
  });

  it.each([
    [
      'Who do the Bills have left?',
      'Asked about the Buffalo Bills: 3-0. Last game: beat New York Jets 27-3 (week 3, at New York Jets) on Sunday, September 8. 1 left: at home against New England Patriots (week 5).',
    ],
    ['Who leads the AFC?', 'NFL 2026 playoff seeds'],
  ])('starts with the teams %s names', (question, start) => {
    expect(formatNflContext(NFL_SEASON, 2026, question).startsWith(start)).toBe(true);
  });

  it('gives a team its records, last result and games left on one line', () => {
    expect(text).toContain(
      '1. Buffalo Bills (BUF): 3-0 overall, 3-0 in the division, 3-0 in the conference. Last game: beat New York Jets 27-3 (week 3, at New York Jets) on Sunday, September 8. 1 left: at home against New England Patriots (week 5).'
    );
  });

  it('leaves a game being played out of the results', () => {
    expect(text).toContain(
      'Miami Dolphins: lost to Bills 30-10 (week 1, at Bills), lost to Patriots 21-14 (week 3, at Dolphins)\n'
    );
  });

  it('gives the score of a game being played as not final', () => {
    expect(text).toContain(
      'Being played now, not final:\nMiami Dolphins lead New York Jets 9-6 and are still playing (week 4, at Miami Dolphins)'
    );
  });

  it('counts the leader of a game being played as its winner in the projection, and says so', () => {
    expect(text).toContain(
      'if the favorite wins every game left, and the team ahead now wins each game being played, or the favorite when it is level.'
    );
  });

  it('names each projected seed with the record it finishes on', () => {
    expect(text).toContain(
      'The projected 1 seed in the AFC is the Buffalo Bills, who finish 4-0.\n'
    );
  });

  it('says a division is clinched once no other team can reach the leader', () => {
    const clinched = [...NFL_SEASON.slice(0, 5), makeNflGame(5, ['NE', 3], ['BUF', 10])];
    const seeds = formatNflContext(clinched, 2026);
    expect([
      seeds.includes('1. Buffalo Bills 4-0 (clinched the AFC East)'),
      seeds.includes('The Buffalo Bills have clinched the division'),
    ]).toEqual([true, true]);
  });

  it('names the rule that broke a tie, and what did not break it', () => {
    expect(text).toContain(
      'How the ties were broken:\nNew York Jets, Miami Dolphins (division tie): Strength of Schedule put New York Jets ahead (NYJ .000, MIA .800 SOS). Not decided by head-to-head or division record or '
    );
  });

  it('leaves out a tie that no rule broke', () => {
    expect(text).not.toContain('Dallas Cowboys, New York Giants, Philadelphia Eagles');
  });

  it('names a tied team that has not played yet', () => {
    expect(text).toMatch(/\n[^\n]*Baltimore Ravens[^\n]*\(wildcard tie\)/);
  });

  it('gives a level division to its leader once every game is played', () => {
    const level = [
      makeNflGame(1, ['MIA', 10], ['BUF', 30]),
      makeNflGame(2, ['BUF', 3], ['MIA', 20]),
    ];
    expect(formatNflContext(level, 2026)).toMatch(/won the division on the tiebreakers/);
  });

  it('names nobody as the leader before the first game', () => {
    const unplayed = formatNflContext([makeNflGame(1, ['NE', null], ['BUF', null], 'pre')], 2026);
    expect([unplayed.includes('so nobody leads'), unplayed.includes('Division standings')]).toEqual(
      [true, false]
    );
  });

  it('still projects the seeds while the last game is being played', () => {
    const last = formatNflContext(NFL_SEASON.slice(0, 5), 2026);
    expect([
      last.includes('Every regular season game has been played.'),
      last.includes('Projected final seeds'),
      last.includes('Next games:'),
    ]).toEqual([false, true, false]);
  });

  it('gives no next games or projection once the season is played out', () => {
    const over = formatNflContext(NFL_SEASON.slice(0, 4), 2026);
    expect([
      over.includes('Every regular season game has been played.'),
      over.includes('Projected final seeds'),
    ]).toEqual([true, false]);
  });
});
