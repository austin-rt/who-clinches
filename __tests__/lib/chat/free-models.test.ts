import {
  askFreeModel,
  getModelsRestSeconds,
  getRestingProviders,
  ModelsRestingError,
  type ModelTool,
} from '@/lib/chat/free-models';
import { logError } from '@/lib/errorLogger';

const store = new Map<string, number>();
const mockSet = jest.fn<Promise<string>, [string, number, { ex: number }]>((key, value) => {
  store.set(key, value);
  return Promise.resolve('OK');
});

jest.mock('@/lib/redis', () => ({
  redis: {
    get: (key: string) => Promise.resolve(store.get(key) ?? null),
    set: (key: string, value: number, options: { ex: number }) => mockSet(key, value, options),
  },
}));

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

const NOW = Date.parse('2026-12-27T18:00:00Z');
const ONE_HOUR = 60 * 60;
const mockFetch = jest.fn<Promise<Response>, [string, RequestInit]>();

const answer = (message: object) => Response.json({ choices: [{ message }] });
const isNvidia = (url: string) => url.includes('nvidia');
const askedNames = () =>
  mockFetch.mock.calls.map(([url]) => (isNvidia(url) ? 'nvidia' : 'cloudflare'));
const refuseWith = (makeRefusal: () => Response) =>
  mockFetch.mockImplementation((url) =>
    Promise.resolve(isNvidia(url) ? makeRefusal() : answer({ content: 'From the other one' }))
  );
const ask = (tools: ModelTool[] = [], requiredTool?: string) =>
  askFreeModel([{ role: 'user', content: 'Who leads?' }], tools, requiredTool);

describe('the free models', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    store.clear();
    jest.clearAllMocks();
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });
    jest.spyOn(Math, 'random').mockReturnValue(0.9);
    globalThis.fetch = mockFetch as typeof fetch;
    process.env = {
      ...originalEnv,
      NVIDIA_API_KEY: 'made-up-nvidia-key',
      CLOUDFLARE_AI_TOKEN: 'made-up-cloudflare-token',
      CLOUDFLARE_ACCOUNT_ID: 'made-up-account',
    };
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    process.env = originalEnv;
  });

  it.each([
    [0.9, 'nvidia'],
    [0.1, 'cloudflare'],
  ])('take turns at going first (%s asks %s)', async (random, name) => {
    jest.spyOn(Math, 'random').mockReturnValue(random);
    mockFetch.mockResolvedValue(answer({ content: 'Alabama' }));

    await ask();

    expect(askedNames()).toEqual([name]);
  });

  it('answer from the other provider when the first refuses', async () => {
    refuseWith(() => new Response('{}', { status: 429 }));

    expect((await ask()).text).toBe('From the other one');
  });

  it.each([
    ['a daily allowance used up', 429, { errors: [{ code: 4006 }] }, {}, ONE_HOUR],
    ['the documented allowance code', 429, { errors: [{ code: 3036 }] }, {}, ONE_HOUR],
    ['a refusal that names its wait', 429, {}, { 'retry-after': '42' }, 42],
    ['a refusal that names no wait', 429, {}, {}, 300],
    ['a key that was cut off', 403, {}, {}, 300],
    ['a fault on their side', 503, {}, {}, 60],
  ])('rest a provider after %s', async (_name, status, body, headers, seconds) => {
    refuseWith(() => Response.json(body, { status, headers }));

    await ask();

    expect(mockSet.mock.calls).toEqual([
      ['chat:rest:nvidia', NOW + seconds * 1000, { ex: seconds }],
    ]);
  });

  it('stop, ask no other provider and rest none when the visitor leaves', async () => {
    const leaving = new AbortController();
    mockFetch.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        )
    );

    const asked = askFreeModel(
      [{ role: 'user', content: 'Who leads?' }],
      [],
      undefined,
      leaving.signal
    );
    await new Promise((resolve) => setImmediate(resolve));
    leaving.abort();

    await expect(asked).rejects.toThrow();
    expect([
      askedNames(),
      mockFetch.mock.calls[0][1].signal?.aborted,
      mockSet.mock.calls.length,
    ]).toEqual([['nvidia'], true, 0]);
  }, 2000);

  it('rest a provider for a minute when the connection fails', async () => {
    mockFetch.mockImplementation((url) =>
      isNvidia(url)
        ? Promise.reject(new Error('fetch failed'))
        : Promise.resolve(answer({ content: 'x' }))
    );

    await ask();

    expect(mockSet.mock.calls[0][2]).toEqual({ ex: 60 });
  });

  it.each([
    ['a question it cannot read', () => new Response('{}', { status: 400 })],
    ['an empty answer', () => answer({ content: '' })],
    ['an answer that is only its thinking', () => answer({ content: '<think>Hm.</think>' })],
  ])('try the other provider with no rest after %s', async (_name, makeRefusal) => {
    refuseWith(makeRefusal);

    expect([(await ask()).text, mockSet.mock.calls.length]).toEqual(['From the other one', 0]);
  });

  it('are not asked while they rest', async () => {
    store.set('chat:rest:nvidia', NOW + 60_000);
    mockFetch.mockResolvedValue(answer({ content: 'Alabama' }));

    await ask();

    expect(askedNames()).toEqual(['cloudflare']);
  });

  it.each([
    ['NVIDIA_API_KEY', 0.9, 'cloudflare'],
    ['CLOUDFLARE_AI_TOKEN', 0.1, 'nvidia'],
    ['CLOUDFLARE_ACCOUNT_ID', 0.1, 'nvidia'],
  ])('are not asked without %s', async (variable, random, name) => {
    delete process.env[variable];
    jest.spyOn(Math, 'random').mockReturnValue(random);
    mockFetch.mockResolvedValue(answer({ content: 'Alabama' }));

    await ask();

    expect(askedNames()).toEqual([name]);
  });

  it('say how long the chat rests when both refuse', async () => {
    mockFetch.mockImplementation((url) =>
      Promise.resolve(new Response('{}', { status: isNvidia(url) ? 429 : 503 }))
    );

    await expect(ask()).rejects.toEqual(
      expect.objectContaining({ name: 'ModelsRestingError', retryAfter: 60 })
    );
  });

  it('call nobody when both rest', async () => {
    store.set('chat:rest:nvidia', NOW + 60_000);
    store.set('chat:rest:cloudflare', NOW + 60_000);

    await expect(ask()).rejects.toThrow(ModelsRestingError);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('keep the key out of what is logged', async () => {
    refuseWith(() =>
      Response.json(
        { errors: [{ code: 1, message: 'Bad key made-up-nvidia-key' }] },
        { status: 401 }
      )
    );

    await ask();

    expect(String(jest.mocked(logError).mock.calls[0][0])).toBe(
      'ProviderRefusal: Answered 401, code 1'
    );
  });

  it('must call the tool a question requires', async () => {
    mockFetch.mockResolvedValue(answer({ content: 'x' }));

    await ask([{ name: 'simulate', description: '', parameters: {} }], 'simulate');

    expect(JSON.parse(String(mockFetch.mock.calls[0][1].body)).tool_choice).toEqual({
      type: 'function',
      function: { name: 'simulate' },
    });
  });

  it('hand back the tool calls they ask for', async () => {
    const call = { id: '1', type: 'function', function: { name: 'simulate', arguments: '{}' } };
    mockFetch.mockResolvedValue(answer({ content: null, tool_calls: [call] }));

    const { toolCalls } = await ask([{ name: 'simulate', description: '', parameters: {} }]);

    expect(toolCalls).toEqual([call]);
  });

  it('try the other provider after a call to a tool that was not offered', async () => {
    const call = { id: '1', type: 'function', function: { name: 'simulate', arguments: '{}' } };
    refuseWith(() => answer({ content: null, tool_calls: [call] }));

    expect((await ask()).text).toBe('From the other one');
  });

  it('are resting only when both are, until the first is back', async () => {
    store.set('chat:rest:nvidia', NOW + 90_000);
    const withOneResting = await getModelsRestSeconds();
    store.set('chat:rest:cloudflare', NOW + 30_000);

    expect([withOneResting, await getModelsRestSeconds()]).toEqual([0, 30]);
  });

  it('are resting when no key is set at all', async () => {
    delete process.env.NVIDIA_API_KEY;
    delete process.env.CLOUDFLARE_AI_TOKEN;

    expect(await getModelsRestSeconds()).toBe(300);
  });

  it('are listed with the time each comes back', async () => {
    store.set('chat:rest:cloudflare', NOW + ONE_HOUR * 1000);

    expect(await getRestingProviders()).toEqual([
      { name: 'cloudflare', until: '2026-12-27T19:00:00.000Z' },
    ]);
  });
});
