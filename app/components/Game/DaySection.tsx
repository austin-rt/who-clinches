'use client';

import { GameLean } from '@/lib/types';
import GameCard from './GameCard';
import { Divider } from '../Common';

interface DaySectionProps {
  games: GameLean[];
  label: string;
}

const DaySection = ({ games, label }: DaySectionProps) => {
  return (
    <div className="flex flex-col gap-y-4 rounded-lg bg-base-100 px-4 pb-4">
      <div className="flex flex-col gap-1">
        <h3 data-testid="day-heading" className="text-sm font-semibold">
          {label}
        </h3>
        <Divider />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {games.map((game) => (
          <GameCard key={game._id} game={game} />
        ))}
      </div>
    </div>
  );
};

export default DaySection;
