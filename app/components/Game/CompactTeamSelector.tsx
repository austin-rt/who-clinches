'use client';

import { memo } from 'react';
import { cn } from '@/lib/utils';
import { GameLean } from '@/lib/types';
import Team from './Team';
import TeamRankAbbrev from './TeamRankAbbrev';

export type PickResult = 'W' | 'L' | 'T';

interface CompactTeamSelectorProps {
  testId: string;
  team: GameLean['home'] | GameLean['away'];
  teamId: string;
  result: PickResult;
  onTeamClick: (teamId: string) => void;
}

const CompactTeamSelector = ({
  testId,
  team,
  teamId,
  result,
  onTeamClick,
}: CompactTeamSelectorProps) => {
  const handleClick = () => {
    onTeamClick(teamId);
  };

  const hasRank = team.rank !== null;
  const isWon = result === 'W';

  return (
    <button
      type="button"
      data-testid={testId}
      onClick={handleClick}
      aria-label={`Pick ${team.abbrev} to win`}
      aria-pressed={isWon}
      className={cn('flex cursor-pointer flex-col items-center rounded-lg', {
        'opacity-50': result === 'L',
      })}
    >
      <Team team={team} />
      <div
        className={cn('flex flex-col items-center', {
          'pl-3': hasRank,
        })}
      >
        <TeamRankAbbrev team={team} isSelected={isWon} />
        <span
          data-testid="pick-result"
          className={cn('text-base-content/70 w-full text-center text-xxs leading-none', {
            'font-extrabold': isWon,
            'font-normal': !isWon,
          })}
        >
          {result}
        </span>
      </div>
    </button>
  );
};

export default memo(CompactTeamSelector);
