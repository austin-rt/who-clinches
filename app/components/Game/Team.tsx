'use client';

import TeamLogo from '@/app/components/Common/TeamLogo';
import { GameLean } from '@/lib/types';

interface TeamProps {
  team: GameLean['home'] | GameLean['away'];
}

const Team = ({ team }: TeamProps) => {
  return (
    <div className="flex items-center justify-center">
      {team.rank !== null && (
        <span className="self-start text-xxxs font-semibold leading-none">#{team.rank}</span>
      )}
      {team.logo && (
        <TeamLogo
          data-testid="game-team-logo"
          src={team.logo}
          alt={team.abbrev}
          width={64}
          height={64}
          className="pointer-events-none h-10 w-10 sm:h-16 sm:w-16"
          unoptimized
        />
      )}
    </div>
  );
};

export default Team;
