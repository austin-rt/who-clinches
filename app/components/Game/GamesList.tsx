'use client';

import { useParams } from 'next/navigation';
import type { CFBConferenceAbbreviation } from '@/lib/cfb/constants';
import { isValidSport, isValidConference, type SportSlug } from '@/lib/constants';
import { useUIState } from '@/app/store/useUI';
import { useGamesData } from '@/app/hooks/useGamesData';
import { organizeGames } from '@/lib/utils/organizeGames';
import { CompletedWeeks, RemainingWeeks } from '../Week';
import CompactWeekGrid from './CompactWeekGrid';
import { LoadingSpinner } from '../Common';

interface GamesListProps {
  onReset?: () => void;
}

const GamesList = ({ onReset }: GamesListProps) => {
  const params = useParams();
  const sportParam = params.sport as string;
  const confParam = params.conf as string;
  const { view } = useUIState();

  const isValid = isValidSport(sportParam) && isValidConference(confParam);
  const sport = isValid ? (sportParam as SportSlug) : null;
  const conf = isValid ? (confParam as CFBConferenceAbbreviation) : null;

  const { games, isLoading, isError, isUninitialized } = useGamesData({
    sport: sport!,
    conf: conf!,
  });

  if (!isValid || !sport || !conf) {
    return null;
  }

  const { completedWeeks, remainingWeeks } = organizeGames(games);

  if (isLoading || isUninitialized) {
    return (
      <div className="flex flex-1 items-center justify-center py-8">
        <LoadingSpinner size="h-12 w-12" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="py-8 text-center">
        <p data-testid="games-error" className="text-base-content/70">
          Error loading games
        </p>
      </div>
    );
  }

  const totalGames =
    completedWeeks.reduce((sum, week) => sum + week.length, 0) +
    remainingWeeks.reduce((sum, week) => sum + week.length, 0);

  if (totalGames === 0) {
    return (
      <div className="py-8 text-center">
        <p className="text-base-content/70">No games found</p>
      </div>
    );
  }

  if (view === 'picks') {
    return (
      <CompactWeekGrid
        completedWeeks={completedWeeks}
        remainingWeeks={remainingWeeks}
        onReset={onReset}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <CompletedWeeks weeks={completedWeeks} onReset={onReset} />
      <RemainingWeeks weeks={remainingWeeks} onReset={onReset} />
    </div>
  );
};

export default GamesList;
