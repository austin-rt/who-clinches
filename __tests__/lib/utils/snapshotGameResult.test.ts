import { readSnapshotGameResult } from '@/lib/utils/snapshotGameResult';

describe('a game on a shared result', () => {
  it('marks the higher score as the winner when the scores were saved as text', () => {
    expect(readSnapshotGameResult('14', '7')).toEqual({
      winner: 'home',
      homeLabel: '14',
      awayLabel: '7',
    });
  });

  it('marks the winner of a pick saved as W and L', () => {
    expect(readSnapshotGameResult('L', 'W')).toEqual({
      winner: 'away',
      homeLabel: 'L',
      awayLabel: 'W',
    });
  });

  it('shows W and L for a pick saved as 1 and 0', () => {
    expect(readSnapshotGameResult(1, 0)).toEqual({
      winner: 'home',
      homeLabel: 'W',
      awayLabel: 'L',
    });
  });

  it('shows the scores saved as numbers', () => {
    expect(readSnapshotGameResult(17, 24)).toEqual({
      winner: 'away',
      homeLabel: '17',
      awayLabel: '24',
    });
  });

  it('marks no winner when the scores are equal', () => {
    expect(readSnapshotGameResult('10', '10').winner).toBeNull();
  });
});
