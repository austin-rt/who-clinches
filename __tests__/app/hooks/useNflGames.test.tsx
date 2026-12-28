/**
 * @jest-environment jsdom
 */
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import appReducer, { setSeason } from '@/app/store/appSlice';
import { useNflGames } from '@/app/hooks/useNflGames';

const store = configureStore({ reducer: { app: appReducer } });
const wrapper = ({ children }: { children: ReactNode }) => (
  <Provider store={store}>{children}</Provider>
);

describe('useNflGames', () => {
  it('shows games it kept from an earlier visit with their own season', async () => {
    globalThis.fetch = jest
      .fn()
      .mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ season: 2025, events: [], teams: [] }),
      });
    const first = renderHook(() => useNflGames(), { wrapper });
    await waitFor(() => expect(first.result.current.season).toBe(2025));
    first.unmount();
    store.dispatch(setSeason(2024));
    globalThis.fetch = jest.fn().mockReturnValue(new Promise(() => {}));

    const second = renderHook(() => useNflGames(), { wrapper });

    expect(second.result.current.season).toBe(2025);
  });
});
