/**
 * @jest-environment jsdom
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import WeekResetButton from '@/app/components/Simulation/WeekResetButton';
import gamePicksReducer from '@/app/store/gamePicksSlice';
import { GameLean } from '@/lib/types';

const buildGame = (id: string, completed: boolean) =>
  ({
    id,
    league: 'nfl',
    state: completed ? 'post' : 'pre',
    completed,
    home: { teamId: '6', abbrev: 'DAL', logo: '', score: completed ? 20 : null, rank: null },
    away: { teamId: '9', abbrev: 'GB', logo: '', score: completed ? 10 : null, rank: null },
    odds: { favoriteTeamId: null, spread: null, overUnder: null },
    predictedScore: { home: 20, away: 10 },
  }) as unknown as GameLean;

const awayWin = { homeScore: 0, awayScore: 1 };

it("resets a part-finished week's finished games along with its other games", () => {
  const store = configureStore({
    reducer: { gamePicks: gamePicksReducer },
    preloadedState: {
      gamePicks: { picks: { finished: awayWin, upcoming: awayWin, 'next-week': awayWin } },
    },
  });
  render(
    <Provider store={store}>
      <WeekResetButton weekGames={[buildGame('finished', true), buildGame('upcoming', false)]} />
    </Provider>
  );

  fireEvent.click(screen.getByTestId('week-reset-button'));

  expect(store.getState().gamePicks.picks).toEqual({ 'next-week': awayWin });
});
