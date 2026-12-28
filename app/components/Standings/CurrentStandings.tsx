'use client';

import { useMemo, useEffect } from 'react';
import { useGetSeasonGameDataQuery, TeamMetadata } from '@/app/store/api';
import { useParams } from 'next/navigation';
import type { CFBConferenceAbbreviation } from '@/lib/cfb/constants';
import { isValidSport, isValidConference, type SportSlug } from '@/lib/constants';
import { useAppSelector } from '@/app/store/hooks';
import { LoadingSpinner, Divider } from '../Common';
import { cn } from '@/lib/utils';

interface CurrentStandingsProps {
  isOpen: boolean;
}

const CurrentStandings = ({ isOpen }: CurrentStandingsProps) => {
  const params = useParams();
  const sportParam = params.sport as string;
  const confParam = params.conf as string;
  const season = useAppSelector((state) => state.app.season);

  const isValid = isValidSport(sportParam) && isValidConference(confParam, sportParam);
  const sport = isValid ? (sportParam as SportSlug) : null;
  const conf = isValid ? (confParam as CFBConferenceAbbreviation) : null;

  const isInSeason = useAppSelector((state) => state.app.isInSeason);
  const isSeasonUnknown = isInSeason !== null && season === null;

  const { data, isLoading, isError, isUninitialized, refetch } = useGetSeasonGameDataQuery(
    {
      sport: sport!,
      conf: conf!,
      season: season!,
    },
    {
      refetchOnMountOrArgChange: true,
      skip: season === null || !isValid || !sport || !conf,
    }
  );

  useEffect(() => {
    if (isOpen && !isUninitialized) {
      void refetch();
    }
  }, [isOpen, isUninitialized, refetch]);

  const sortedStandings = useMemo((): TeamMetadata[] => {
    if (!data?.teams) return [];

    return data.teams
      .map((team: TeamMetadata) => ({
        team,
        rank: team.rank ?? Infinity,
      }))
      .sort(
        (a: { rank: number; team: TeamMetadata }, b: { rank: number; team: TeamMetadata }) =>
          a.rank - b.rank || a.team.shortDisplayName.localeCompare(b.team.shortDisplayName)
      )
      .map((item: { team: TeamMetadata }) => item.team);
  }, [data]);

  const groupedStandings = useMemo(() => {
    const hasDivisions = sortedStandings.some((team) => team.division);
    if (!hasDivisions) {
      return { null: sortedStandings };
    }

    const grouped: Record<string, TeamMetadata[]> = {};
    for (const team of sortedStandings) {
      const division = team.division || 'null';
      if (!grouped[division]) {
        grouped[division] = [];
      }
      grouped[division].push(team);
    }

    const sortedDivisions = Object.keys(grouped).sort((a, b) => {
      if (a === 'East') return -1;
      if (b === 'East') return 1;
      if (a === 'West') return -1;
      if (b === 'West') return 1;
      return a.localeCompare(b);
    });

    const result: Record<string, TeamMetadata[]> = {};
    for (const div of sortedDivisions) {
      result[div] = grouped[div];
    }
    return result;
  }, [sortedStandings]);

  const hasDivisions = sortedStandings.some((team) => team.division);

  if (!isValid || !sport || !conf) {
    return null;
  }

  if (isSeasonUnknown || (isError && !data)) {
    return (
      <p data-testid="standings-error" className="py-4 text-center text-sm text-error">
        Error loading standings
      </p>
    );
  }

  return (
    <>
      {isLoading || !data || sortedStandings.length === 0 ? (
        <div className="flex items-center justify-center py-4">
          <LoadingSpinner size="h-6 w-6" />
        </div>
      ) : (
        <>
          <Divider className="-mt-4 pb-4" />
          <div className="flex flex-col gap-4">
            {Object.entries(groupedStandings).map(([division, divisionTeams]) => (
              <div key={division} className="flex flex-col gap-2">
                {hasDivisions && division !== 'null' && (
                  <div className="text-base-content/80 text-sm font-bold uppercase">{division}</div>
                )}
                <div className="columns-1 gap-x-4 text-xs sm:columns-2 md:columns-4">
                  {divisionTeams.map((team: TeamMetadata) => {
                    const isTopTeam = hasDivisions
                      ? team.rank === 1
                      : team.rank === 1 || team.rank === 2;
                    return (
                      <div
                        key={team.id}
                        className={cn(
                          'flex items-baseline gap-1 whitespace-nowrap py-0.5 text-left',
                          isTopTeam ? 'font-bold' : ''
                        )}
                      >
                        <span className="min-w-[1.25rem] text-right">{team.rank}.</span>
                        <span>{team.shortDisplayName}</span>
                        <span className="text-base-content/70">
                          ({team.conferenceRecord})
                          {isTopTeam && <span className="text-base-content/70">*</span>}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            <Divider />
            <div className="text-base-content/60 w-full text-right text-xxs font-bold">
              * - Clinched Title Bid
            </div>
          </div>
        </>
      )}
    </>
  );
};

export default CurrentStandings;
