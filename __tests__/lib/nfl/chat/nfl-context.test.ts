import { formatNflContext, mentionsNfl } from '@/lib/nfl/chat/nfl-context';
import { NFL_SEASON, makeNflGame } from './nfl-games';

describe('formatNflContext', () => {
  const text = formatNflContext(NFL_SEASON, 2026);

  it('says which teams can still match a division leader and which are out', () => {
    const open = NFL_SEASON.filter((g) => !(g.week === 3 && g.away.abbrev === 'BUF'));
    expect(formatNflContext(open, 2026)).toContain(
      'AFC East. Nobody has clinched the division on record yet. Still able to match the Buffalo Bills on record: New England Patriots. Out of the division race: Miami Dolphins, New York Jets.'
    );
  });

  it('gives a team its records, last result and games left on one line', () => {
    expect(text).toContain(
      '1. Buffalo Bills (BUF): 3-0 overall, 3-0 in the division, 3-0 in the conference. Last game: beat New York Jets 27-3 (week 3, at New York Jets). 1 left: week 5 against New England Patriots.'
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
      'if the favorite wins every game left and the team ahead now wins each game being played.'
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

  it('gives no next games or projection once the season is played out', () => {
    const over = formatNflContext(NFL_SEASON.slice(0, 4), 2026);
    expect([
      over.includes('Every regular season game has been played.'),
      over.includes('Projected final seeds'),
    ]).toEqual([true, false]);
  });
});

describe('mentionsNfl', () => {
  it.each([
    ['Which NFC teams are wild cards?', true],
    ['did the bills win', true],
    ['Who won the Super Bowl?', true],
    ['How did Ohio State do?', false],
    ['Who bears the loss?', true],
    ['Is the billing right?', false],
  ])('reads %s as %s', (message, expected) => {
    expect(mentionsNfl(message)).toBe(expected);
  });
});
