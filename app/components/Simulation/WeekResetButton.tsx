'use client';

import { cn } from '@/lib/utils';
import { GameLean } from '@/lib/types';
import { isPickAtDefault } from '@/lib/utils/getDefaultPick';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { clearGamePick } from '../../store/gamePicksSlice';
import { Button } from '../Button';

interface WeekResetButtonProps {
  weekGames: GameLean[];
  className?: string;
}

const WeekResetButton = ({ weekGames, className }: WeekResetButtonProps) => {
  const dispatch = useAppDispatch();
  const picks = useAppSelector((state) => state.gamePicks.picks);
  const hasOverrides = weekGames.some((game) => !isPickAtDefault(game, picks[game.id]));

  const handleClick = () => {
    weekGames.forEach((game) => dispatch(clearGamePick(game.id)));
  };

  if (!hasOverrides) return null;

  return (
    <div className={cn('flex items-center justify-end', className)}>
      <Button.Stroked
        data-testid="week-reset-button"
        size="md"
        color="primary"
        onClick={handleClick}
        className="text-xs"
      >
        Reset Week
      </Button.Stroked>
    </div>
  );
};

export default WeekResetButton;
