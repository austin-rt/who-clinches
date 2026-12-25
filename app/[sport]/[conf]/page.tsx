'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { GamesList } from '@/app/components/Game';
import { ViewModeButton, HideCompletedButton } from '@/app/components/Week';
import {
  ResetButton,
  SimulateButton,
  ChampionshipMatchup,
  ShareButton,
  SimulationDisclaimer,
} from '@/app/components/Simulation';
import { Standings } from '@/app/components/Standings';
import ChatDrawer from '@/app/components/Chat/ChatDrawer';
import ChatSearchBar from '@/app/components/Chat/ChatSearchBar';
import { IoChatbubblesOutline } from 'react-icons/io5';
import { useGeoTeam } from '@/app/components/Chat/GeoTeamProvider';
import { useGamesData } from '@/app/hooks/useGamesData';
import { useInSeason } from '@/app/hooks/useInSeason';
import type { CFBConferenceAbbreviation } from '@/lib/cfb/constants';
import {
  getConferenceMetadata,
  isValidSport,
  isValidConference,
  type SportSlug,
} from '@/lib/constants';
import { SimulateRequestBody, SimulateResponse } from '@/app/store/api';
import { useAppDispatch, useAppSelector } from '@/app/store/hooks';
import { clearAllPicks } from '@/app/store/gamePicksSlice';
import { setStandingsOpen } from '@/app/store/uiSlice';
const ConferencePage = () => {
  const params = useParams();
  const sportParam = params.sport as string;
  const confParam = params.conf as string;
  const dispatch = useAppDispatch();

  const [simulateResponse, setSimulateResponse] = useState<SimulateResponse | null>(null);
  const [simulatedOverrides, setSimulatedOverrides] = useState<SimulateRequestBody['overrides']>(
    {}
  );
  const [chatOpen, setChatOpen] = useState(false);
  const [initialMessage, setInitialMessage] = useState<string | null>(null);
  const [forceNewChat, setForceNewChat] = useState(false);
  const persistedSessions = useAppSelector((s) => s.chat.sessions);
  const chatHistory = useAppSelector((s) => s.chat.history ?? []);
  const hasConversation =
    persistedSessions.some((s) => s.messages.length > 0) || chatHistory.length > 0;
  const geoTeam = useGeoTeam();

  const isValid = isValidSport(sportParam) && isValidConference(confParam);
  const sport = isValid ? (sportParam as SportSlug) : null;
  const conf = isValid ? (confParam as CFBConferenceAbbreviation) : null;

  const {
    games,
    teams,
    isLoading: gamesLoading,
    isUninitialized: gamesUninitialized,
  } = useGamesData({
    sport: sport!,
    conf: conf!,
  });

  useInSeason();

  const handleSimulateComplete = (
    response: SimulateResponse,
    overrides: SimulateRequestBody['overrides']
  ) => {
    setSimulateResponse(response);
    setSimulatedOverrides(overrides);
    dispatch(setStandingsOpen(true));
    setTimeout(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 100);
  };

  const handleReset = () => {
    setSimulateResponse(null);
    dispatch(clearAllPicks());
  };

  if (!isValid || !sport || !conf) {
    return (
      <div className="container mx-auto flex min-h-full flex-col gap-8 px-4 py-8">
        <div className="flex flex-col gap-2">
          <h1 data-testid="error-heading" className="text-4xl font-bold text-error">
            Conference Not Found
          </h1>
          <p data-testid="error-message" className="text-base-content/70 text-lg">
            {!isValidSport(sportParam)
              ? `The sport &quot;${sportParam}&quot; is not supported.`
              : `The conference &quot;${confParam}&quot; for sport &quot;${sportParam}&quot; is not supported.`}
          </p>
        </div>
      </div>
    );
  }

  const conferenceMeta = getConferenceMetadata(conf);
  const conferenceName = conferenceMeta?.name;
  const conferenceId = conferenceMeta?.cfbdId;

  if (!conferenceName || !conferenceId) {
    return (
      <div className="container mx-auto flex min-h-full flex-col gap-8 px-4 py-8">
        <div className="flex flex-col gap-2">
          <h1 data-testid="error-heading" className="text-4xl font-bold text-error">
            Conference Not Found
          </h1>
          <p data-testid="error-message" className="text-base-content/70 text-lg">
            The conference &quot;{confParam}&quot; for sport &quot;{sportParam}&quot; is not
            supported.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto flex min-h-full flex-col gap-8 px-4 py-8">
      <div className="flex flex-col items-center gap-4">
        <div className="flex w-full flex-col gap-2 text-center">
          <h1 data-testid="conference-heading" className="text-2xl font-bold transition-colors">
            {conferenceName} Championship
          </h1>
          <p className="text-base-content/70 text-sm">
            Predict outcomes to see who clinches the {conferenceName} title bids
          </p>
        </div>
        <ChatSearchBar
          geoTeamName={geoTeam.teamName}
          fallbackTeamName={teams[0]?.shortDisplayName ?? null}
          onOpen={() => {
            setForceNewChat(true);
            setChatOpen(true);
          }}
          onSubmit={(msg) => {
            setForceNewChat(true);
            setInitialMessage(msg);
            setChatOpen(true);
          }}
        />
      </div>

      {simulateResponse && <SimulationDisclaimer />}

      {simulateResponse &&
        (() => {
          const team1 = simulateResponse.standings.find(
            (s) => s.teamId === simulateResponse.championship[0]
          );
          const team2 = simulateResponse.standings.find(
            (s) => s.teamId === simulateResponse.championship[1]
          );
          if (!team1 || !team2) return null;
          return (
            <div className="mx-auto flex w-full max-w-lg flex-col items-center gap-6">
              <ChampionshipMatchup team1={team1} team2={team2} />
              <ShareButton
                simulateResponse={simulateResponse}
                overrides={simulatedOverrides}
                games={games}
              />
            </div>
          );
        })()}

      <Standings simulateResponse={simulateResponse} />

      <div className="flex flex-wrap items-center justify-between gap-4 empty:hidden">
        <ViewModeButton />
        {games.some((g) => g.completed) && <HideCompletedButton />}
        <ResetButton
          games={games}
          hasSimulationResults={!!simulateResponse}
          onReset={handleReset}
          className="ml-auto w-fit"
        />
      </div>

      <GamesList onReset={handleReset} />

      <div className="flex w-full flex-row justify-center gap-4 sm:w-auto sm:justify-between">
        <ResetButton
          games={games}
          hasSimulationResults={!!simulateResponse}
          onReset={handleReset}
          className="w-1/2 sm:w-fit"
        />
        <SimulateButton
          games={games}
          teams={teams}
          dataLoading={gamesLoading || gamesUninitialized}
          onSimulateComplete={handleSimulateComplete}
        />
      </div>

      {hasConversation && !chatOpen && (
        <button
          onClick={() => setChatOpen(true)}
          className="chat-tab fixed right-0 top-1/2 z-30 flex -translate-y-1/2 flex-col items-center justify-center rounded-l-xl px-2.5 py-10 shadow-lg transition-opacity hover:opacity-90"
          aria-label="Reopen chat"
        >
          <IoChatbubblesOutline className="h-4 w-4" />
        </button>
      )}

      <ChatDrawer
        open={chatOpen}
        onClose={() => {
          setChatOpen(false);
          setForceNewChat(false);
        }}
        conferenceHint={conf}
        initialMessage={initialMessage}
        onInitialMessageSent={() => setInitialMessage(null)}
        onMessageSent={() => {}}
        forceNewChat={forceNewChat}
      />
    </div>
  );
};

export default ConferencePage;
