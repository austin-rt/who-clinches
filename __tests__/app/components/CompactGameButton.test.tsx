/**
 * @jest-environment jsdom
 */
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import CompactGameButton from '@/app/components/Game/CompactGameButton';
import gamePicksReducer, { clearAllPicks } from '@/app/store/gamePicksSlice';
import { GameLean } from '@/lib/types';

const tiedGame = {
  id: 'game-1',
  league: 'nfl',
  state: 'post',
  completed: true,
  home: { teamId: '6', abbrev: 'DAL', logo: '', score: 40, rank: null },
  away: { teamId: '9', abbrev: 'GB', logo: '', score: 40, rank: null },
  odds: { favoriteTeamId: null, spread: null, overUnder: null },
  predictedScore: { home: 40, away: 40 },
} as unknown as GameLean;

const renderGame = (game: GameLean) => {
  const store = configureStore({ reducer: { gamePicks: gamePicksReducer } });
  render(
    <Provider store={store}>
      <CompactGameButton game={game} />
    </Provider>
  );
  return store;
};

const result = (side: 'home' | 'away') =>
  within(screen.getByTestId(`pick-${side}`)).getByTestId('pick-result').textContent;

describe('a finished NFL tie in Picks view', () => {
  it('shows a tie for both teams', () => {
    renderGame(tiedGame);

    expect([result('away'), result('home')]).toEqual(['T', 'T']);
  });

  it('marks neither team as the picked winner', () => {
    renderGame(tiedGame);

    const pressed = (['away', 'home'] as const).map((side) =>
      screen.getByTestId(`pick-${side}`).getAttribute('aria-pressed')
    );
    expect(pressed).toEqual(['false', 'false']);
  });

  it('sends the simulation the score the game ended with', () => {
    const store = renderGame(tiedGame);

    expect(store.getState().gamePicks.picks['game-1']).toEqual({
      homeScore: 40,
      awayScore: 40,
      isDefault: true,
    });
  });

  it('lets the visitor pick a winner', () => {
    renderGame(tiedGame);

    fireEvent.click(screen.getByTestId('pick-away'));

    expect([result('away'), result('home')]).toEqual(['W', 'L']);
  });

  it('shows the tie again once the picks are reset', () => {
    const store = renderGame(tiedGame);
    fireEvent.click(screen.getByTestId('pick-away'));

    act(() => {
      store.dispatch(clearAllPicks());
    });

    expect([result('away'), result('home')]).toEqual(['T', 'T']);
  });
});
