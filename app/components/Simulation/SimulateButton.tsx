'use client';
import { useRef } from 'react';
import { useParams } from 'next/navigation';
import { useAppSelector } from '../../store/hooks';
import {
  SimulateResponse,
  SimulateRequestBody,
  useSimulateMutation,
  GameLean,
  TeamMetadata,
} from '../../store/api';
import type { CFBConferenceAbbreviation } from '@/lib/cfb/constants';
import { isValidSport, isValidConference, type SportSlug } from '@/lib/constants';
import { GamePick } from '../../store/gamePicksSlice';
import { Button } from '../Button';
import { buildSimulateInputKey } from '@/lib/client/input-hash';

interface SimulateButtonProps {
  games: GameLean[];
  teams: TeamMetadata[];
  dataLoading?: boolean;
  onSimulateComplete?: (
    response: SimulateResponse,
    overrides: SimulateRequestBody['overrides']
  ) => void;
}

const SimulateButton = ({ games, teams, dataLoading, onSimulateComplete }: SimulateButtonProps) => {
  const params = useParams();
  const sportParam = params.sport as string;
  const confParam = params.conf as string;
  const gamePicks = useAppSelector((state) => state.gamePicks.picks);
  const season = useAppSelector((state) => state.app.season);
  const [simulate, { isLoading }] = useSimulateMutation();
  const lastSimulateRef = useRef<{
    inputKey: string;
    result: SimulateResponse;
  } | null>(null);

  if (!isValidSport(sportParam) || !isValidConference(confParam, sportParam)) {
    return null;
  }

  const sport = sportParam as SportSlug;
  const conf = confParam as CFBConferenceAbbreviation;

  const handleSimulate = async () => {
    if (!season) {
      return;
    }

    const overrides: SimulateRequestBody['overrides'] = {};

    Object.entries(gamePicks).forEach(([gameId, pick]) => {
      const gamePick = pick as GamePick;
      overrides[gameId] = {
        homeScore: gamePick.homeScore,
        awayScore: gamePick.awayScore,
      };
    });

    const inputKey = buildSimulateInputKey(games, overrides, season);

    if (lastSimulateRef.current?.inputKey === inputKey) {
      onSimulateComplete?.(lastSimulateRef.current.result, overrides);
      return;
    }

    const simulateRequestBody: SimulateRequestBody = {
      season,
      games,
      teams,
      overrides,
    };

    try {
      const response = await simulate({
        sport,
        conf,
        simulateRequestBody,
      }).unwrap();

      lastSimulateRef.current = { inputKey, result: response };

      if (onSimulateComplete) {
        onSimulateComplete(response, overrides);
      }
    } catch {
      // Mutation error is surfaced via RTK Query state; nothing else to do here.
    }
  };

  return (
    <Button
      data-testid="simulate-button"
      size="md"
      color="primary"
      onClick={handleSimulate}
      disabled={dataLoading || season === null || games.length === 0 || teams.length === 0}
      loading={isLoading}
      className="w-[calc(50%-0.5rem)] text-xs sm:w-fit"
    >
      Simulate {conf.toUpperCase()}
    </Button>
  );
};

export default SimulateButton;
