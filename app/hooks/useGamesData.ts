import { useMemo, useEffect, useRef, useState } from 'react';
import { useGetSeasonGameDataQuery, GameLean, GamesResponse, TeamMetadata } from '@/app/store/api';
import { useAppSelector } from '@/app/store/hooks';
import { type SportSlug } from '@/lib/constants';

interface UseGamesDataParams {
  sport: SportSlug;
  conf: string;
}

interface UseGamesDataReturn {
  games: GameLean[];
  teams: TeamMetadata[];
  season: number | null;
  isLoading: boolean;
  isError: boolean;
  isUninitialized: boolean;
}

export const useGamesData = ({ sport, conf }: UseGamesDataParams): UseGamesDataReturn => {
  const season = useAppSelector((state) => state.app.season);

  const queryArgs = useMemo(
    () => ({
      sport,
      conf,
      season: season!,
    }),
    [sport, conf, season]
  );

  const {
    data: seasonData,
    isLoading,
    isError,
    isUninitialized,
  } = useGetSeasonGameDataQuery(queryArgs, {
    skip: season === null || !conf,
    refetchOnMountOrArgChange: true,
    pollingInterval: 90_000,
    skipPollingIfUnfocused: true,
  });

  const [subscriptionData, setSubscriptionData] = useState<GamesResponse | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const isInSeason = useAppSelector((state) => state.app.isInSeason);
  const isSeasonUnknown = isInSeason !== null && season === null;

  const [hasLiveOrImminentGames, setHasLiveOrImminentGames] = useState(false);

  useEffect(() => {
    const evaluate = () => {
      const dataToCheck = subscriptionData || seasonData;
      if (!dataToCheck?.events || dataToCheck.events.length === 0) {
        setHasLiveOrImminentGames(false);
        return;
      }
      const now = Date.now();
      const imminentWindowMs = 15 * 60 * 1000;
      setHasLiveOrImminentGames(
        dataToCheck.events.some((game: GameLean) => {
          if (game.state === 'in') return true;
          if (game.state !== 'pre') return false;
          const timeUntilGame = new Date(game.date).getTime() - now;
          return timeUntilGame > 0 && timeUntilGame <= imminentWindowMs;
        })
      );
    };
    evaluate();
    const timer = setInterval(evaluate, 60_000);
    return () => clearInterval(timer);
  }, [subscriptionData, seasonData]);

  const shouldSubscribe = isInSeason === true && hasLiveOrImminentGames;

  useEffect(() => {
    if (!shouldSubscribe || isLoading || isUninitialized || season === null) {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      return;
    }

    const eventSource = new EventSource(`/api/games/${sport}/${conf}/subscribe?season=${season}`);

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.error) {
          return;
        }
        setSubscriptionData(data as GamesResponse);
      } catch {
        // Ignore parse errors
      }
    };

    eventSource.onerror = () => {
      if (eventSource.readyState === EventSource.CLOSED) {
        eventSource.close();
        eventSourceRef.current = null;
      }
    };

    eventSourceRef.current = eventSource;

    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, [shouldSubscribe, isLoading, isUninitialized, sport, conf, season]);

  const finalData = shouldSubscribe && subscriptionData ? subscriptionData : seasonData;

  const games = useMemo(() => {
    if (!finalData || !finalData.events) return [];
    return finalData.events;
  }, [finalData]);

  const teams = useMemo(() => {
    if (!seasonData || !seasonData.teams) return [];
    return seasonData.teams;
  }, [seasonData]);

  return {
    games,
    teams,
    season,
    isLoading,
    isError: isError || isSeasonUnknown,
    isUninitialized,
  };
};
