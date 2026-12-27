const GameCount = ({ count }: { count: number }) => (
  <span data-testid="game-count" className="whitespace-nowrap">
    ({count} {count === 1 ? 'game' : 'games'})
  </span>
);

export default GameCount;
