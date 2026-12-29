/**
 * @jest-environment jsdom
 */
import { TextDecoder, TextEncoder } from 'node:util';
import { useState } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ChatMessage } from '@/app/components/Chat/ChatDrawer';
import { useChatStream } from '@/app/components/Chat/hooks/useChatStream';

const mockDispatch = jest.fn();
jest.mock('@/app/store/hooks', () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: () => 2025,
}));

const encode = (event: object) => new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);

Object.assign(globalThis, { TextDecoder });

const originalFetch = globalThis.fetch;

const openChat = () => {
  const chunks: Array<(chunk: { done: boolean; value?: Uint8Array }) => void> = [];
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    body: { getReader: () => ({ read: () => new Promise((resolve) => chunks.push(resolve)) }) },
  });
  const { result } = renderHook(() => {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    return { messages, ...useChatStream({ messages, setMessages, sessionId: 'session-1' }) };
  });
  act(() => void result.current.sendMessage('Who leads?'));

  const read = async () => {
    await waitFor(() => expect(chunks).toHaveLength(1));
    return chunks.pop()!;
  };
  return {
    result,
    receive: async (...events: object[]) => {
      const resolve = await read();
      await act(async () => {
        const parts = events.map(encode);
        const value = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
        parts.reduce((at, part) => (value.set(part, at), at + part.length), 0);
        resolve({ done: false, value });
        await Promise.resolve();
      });
    },
    end: async () => {
      const resolve = await read();
      await act(async () => {
        resolve({ done: true });
        await Promise.resolve();
      });
    },
    finish: async () => {
      const resolve = await read();
      await act(async () => {
        resolve({ done: false, value: encode({ type: 'done' }) });
        await Promise.resolve();
      });
      (await read())({ done: true });
      await waitFor(() => expect(result.current.isStreaming).toBe(false));
    },
    getTexts: () => result.current.messages.map((m) => m.content),
  };
};

describe('useChatStream', () => {
  beforeEach(() => jest.clearAllMocks());

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('shows the typing dots and no empty bubble until the first text', async () => {
    const { result, receive, finish, getTexts } = openChat();
    const waiting = [result.current.showTyping, getTexts()];

    await receive({ type: 'delta', text: 'Alabama' });

    expect(waiting).toEqual([true, ['Who leads?']]);
    expect([result.current.showTyping, getTexts()]).toEqual([false, ['Who leads?', 'Alabama']]);
    await finish();
  });

  it('adds later text to the same bubble, and starts a new one after a break', async () => {
    const { receive, finish, getTexts } = openChat();

    await receive({ type: 'delta', text: 'Looking' });
    await receive({ type: 'delta', text: ' that up...' });
    await receive({ type: 'break' });
    await new Promise((resolve) => setTimeout(resolve, 2));
    await receive({ type: 'delta', text: 'Alabama leads.' });
    await finish();

    expect(getTexts()).toEqual(['Who leads?', 'Looking that up...', 'Alabama leads.']);
  });

  it('keeps each bubble its own text when a break and both texts come in one read', async () => {
    const { result, receive, finish, getTexts } = openChat();

    await receive(
      { type: 'delta', text: 'Looking' },
      { type: 'delta', text: ' that up...' },
      { type: 'break' },
      { type: 'delta', text: 'Alabama leads.' },
      { type: 'delta', text: ' Georgia is second.' }
    );
    await finish();

    const ids = result.current.messages.map((m) => m.id);
    expect([getTexts(), new Set(ids).size]).toEqual([
      ['Who leads?', 'Looking that up...', 'Alabama leads. Georgia is second.'],
      3,
    ]);
  });

  it('gives the answers to two messages sent in one millisecond their own ids', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_000);
    const { result, receive, finish } = openChat();
    await receive({ type: 'delta', text: 'Alabama leads.' });
    await finish();

    act(() => void result.current.sendMessage('And the Big Ten?'));
    await receive({ type: 'delta', text: 'Ohio State leads.' });
    await finish();

    const answers = result.current.messages.filter((m) => m.role === 'assistant');
    expect(new Set(answers.map((m) => m.id)).size).toBe(2);
    jest.restoreAllMocks();
  });

  it('says the chat is resting with no error in the chat', async () => {
    const { result, receive, getTexts } = openChat();

    await receive({ type: 'resting' });

    await waitFor(() => expect(result.current.isStreaming).toBe(false));
    expect([result.current.providerLimit, result.current.showTyping, getTexts()]).toEqual([
      true,
      false,
      ['Who leads?'],
    ]);
  });

  it('clears the resting notice when another message is sent', async () => {
    const { result, receive, finish } = openChat();
    await receive({ type: 'resting' });
    await waitFor(() => expect(result.current.isStreaming).toBe(false));

    act(() => void result.current.sendMessage('And now?'));

    expect(result.current.providerLimit).toBe(false);
    await finish();
  });

  it('asks for another try when the answer is cut off', async () => {
    const { result, receive, end, getTexts } = openChat();

    await receive({ type: 'delta', text: 'Alabama' });
    await end();

    await waitFor(() => expect(result.current.isStreaming).toBe(false));
    expect(getTexts().at(-1)).toBe('The answer was cut off. Try again.');
  });

  it('asks for another try when the answer fails', async () => {
    const { result, receive, getTexts } = openChat();

    await receive({ type: 'error' });

    await waitFor(() => expect(result.current.isStreaming).toBe(false));
    expect(getTexts()).toEqual(['Who leads?', 'Sorry, something went wrong. Try again.']);
  });
});
