/**
 * @jest-environment jsdom
 */
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import chatReducer, { setSessions } from '@/app/store/chatSlice';
import { useChatSessions } from '@/app/components/Chat/hooks/useChatSessions';

describe('useChatSessions', () => {
  it('drops a message that was still waiting to be sent when the chat was left', () => {
    const store = configureStore({ reducer: { chat: chatReducer } });
    store.dispatch(
      setSessions([
        {
          id: 's1',
          label: 'First',
          lastActiveAt: Date.now(),
          messages: [
            { id: 'u1', role: 'user', content: 'First' },
            { id: 'p1', role: 'user', content: 'Queued', pending: true },
          ],
        },
      ])
    );
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );

    const { result } = renderHook(() => useChatSessions(), { wrapper });

    expect(result.current.messages.map((m) => m.content)).toEqual(['First']);
  });
});
