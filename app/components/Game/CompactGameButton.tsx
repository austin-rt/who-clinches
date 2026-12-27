'use client';

import { GameLean } from '@/lib/types';
import { getDefaultPick, calculateDefaultScores } from '@/lib/utils/getDefaultPick';
import CompactTeamSelector, { type PickResult } from './CompactTeamSelector';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { setGamePick } from '../../store/gamePicksSlice';
import { memo, useMemo, useEffect } from 'react';

interface CompactGameButtonProps {
  game: GameLean;
}

const getPickResult = (ownScore: number, opponentScore: number): PickResult => {
  if (ownScore === opponentScore) return 'T';
  return ownScore > opponentScore ? 'W' : 'L';
};

const CompactGameButton = ({ game }: CompactGameButtonProps) => {
  const dispatch = useAppDispatch();
  const gamePick = useAppSelector((state) => state.gamePicks.picks[game.id]);
  const defaultPick = useMemo(() => getDefaultPick(game), [game]);

  useEffect(() => {
    const isStaleDefault =
      gamePick?.isDefault &&
      (gamePick.homeScore !== defaultPick.homeScore ||
        gamePick.awayScore !== defaultPick.awayScore);
    if (!gamePick || isStaleDefault) {
      dispatch(setGamePick({ gameId: game.id, pick: { ...defaultPick, isDefault: true } }));
    }
  }, [gamePick, defaultPick, game.id, dispatch]);

  const { homeScore, awayScore } = gamePick ?? defaultPick;

  const handleTeamClick = (teamId: string) => {
    dispatch(setGamePick({ gameId: game.id, pick: calculateDefaultScores(game, teamId) }));
  };

  return (
    <div
      data-testid={`game-${game.id}`}
      className="relative flex w-full items-center justify-around rounded-lg border border-stroke-alt bg-base-200 px-1 py-1 sm:w-36 sm:py-2 dark:bg-base-300"
    >
      {game.state === 'in' && (
        <span
          aria-label="Live game"
          className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-pulse rounded-full bg-red-500"
        />
      )}
      <CompactTeamSelector
        testId="pick-away"
        team={game.away}
        teamId={game.away.teamId}
        result={getPickResult(awayScore, homeScore)}
        onTeamClick={handleTeamClick}
      />
      <span className="text-base-content/60 text-xxs leading-none">vs</span>
      <CompactTeamSelector
        testId="pick-home"
        team={game.home}
        teamId={game.home.teamId}
        result={getPickResult(homeScore, awayScore)}
        onTeamClick={handleTeamClick}
      />
    </div>
  );
};

export default memo(CompactGameButton);
