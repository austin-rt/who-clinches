export type SnapshotScore = number | string;

interface SnapshotGameResult {
  winner: 'home' | 'away' | null;
  homeLabel: string;
  awayLabel: string;
}

const toNumber = (score: SnapshotScore): number => {
  if (score === 'W') return 1;
  if (score === 'L') return 0;
  return Number(score);
};

export const readSnapshotGameResult = (
  homeScore: SnapshotScore,
  awayScore: SnapshotScore
): SnapshotGameResult => {
  const home = toNumber(homeScore);
  const away = toNumber(awayScore);

  if (home === away) {
    return { winner: null, homeLabel: String(home), awayLabel: String(away) };
  }

  const winner = home > away ? 'home' : 'away';
  const isPickWithoutScore = Math.max(home, away) === 1;
  if (isPickWithoutScore) {
    return {
      winner,
      homeLabel: winner === 'home' ? 'W' : 'L',
      awayLabel: winner === 'away' ? 'W' : 'L',
    };
  }

  return { winner, homeLabel: String(home), awayLabel: String(away) };
};
