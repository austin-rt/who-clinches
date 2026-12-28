'use client';

import TeamLogo from '@/app/components/Common/TeamLogo';
import { StandingEntry } from '@/app/store/api';

interface ChampionshipCardProps {
  team1: StandingEntry;
  team2: StandingEntry;
}

const ChampionshipCard = ({ team1, team2 }: ChampionshipCardProps) => {
  return (
    <div className="flex justify-center">
      <div className="flex items-center justify-center gap-4 rounded-lg bg-base-300 px-4 py-8 sm:gap-8 sm:px-10">
        <div className="flex flex-col items-center gap-2">
          <div className="flex items-start">
            <span className="text-base-content/50 text-xs font-semibold leading-tight">#1</span>
            <div className="flex h-24 w-24 items-center justify-center">
              {team1.logo && (
                <TeamLogo
                  src={team1.logo}
                  alt={team1.abbrev}
                  width={64}
                  height={64}
                  className="pointer-events-none h-24 w-auto"
                  unoptimized
                />
              )}
            </div>
          </div>
          <span className="text-center text-base font-semibold leading-none">{team1.abbrev}</span>
          <span className="text-base-content/60 text-xs">
            ({team1.confRecord.wins}-{team1.confRecord.losses})
          </span>
        </div>
        <span className="text-base-content/60 text-base leading-none">vs</span>
        <div className="flex flex-col items-center gap-2">
          <div className="flex items-start">
            <span className="text-base-content/50 text-xs font-semibold leading-tight">#2</span>
            <div className="flex h-24 w-24 items-center justify-center">
              {team2.logo && (
                <TeamLogo
                  src={team2.logo}
                  alt={team2.abbrev}
                  width={64}
                  height={64}
                  className="pointer-events-none h-24 w-auto"
                  unoptimized
                />
              )}
            </div>
          </div>
          <span className="text-center text-base font-semibold leading-none">{team2.abbrev}</span>
          <span className="text-base-content/60 text-xs">
            ({team2.confRecord.wins}-{team2.confRecord.losses})
          </span>
        </div>
      </div>
    </div>
  );
};

export default ChampionshipCard;
