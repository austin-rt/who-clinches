import {
  askFreeModel,
  getModelsRestSeconds,
  getRestingProviders,
  ModelsRestingError,
  type ModelTool,
} from '@/lib/chat/free-models';
import { logError } from '@/lib/errorLogger';

const store = new Map<string, number>();
type Rest = { score: number; member: string };
const mockZadd = jest.fn<Promise<number>, [string, { gt: boolean }, Rest]>(
  (_key, _options, { score, member }) => {
    store.set(member, score);
    return Promise.resolve(1);
  }
);

jest.mock('@/lib/redis', () => ({
  redis: {
    zscore: (_key: string, member: string) => Promise.resolve(store.get(member) ?? null),
    zadd: (key: string, options: { gt: boolean }, rest: Rest) => mockZadd(key, options, rest),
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

  it('say the models rest when both refuse, with no rest stored', async () => {
    mockZadd.mockImplementation(() => Promise.resolve(0));
    mockFetch.mockImplementation(() => Promise.resolve(new Response('{}', { status: 429 })));

    const failure = await ask().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ModelsRestingError);
  });

  it('fail without saying the models rest when both are cut off at their limit', async () => {
    mockFetch.mockImplementation(() =>
      Promise.resolve(
        Response.json({
          choices: [{ message: { content: 'Alabama is' }, finish_reason: 'length' }],
        })
      )
    );

    const failure = await ask().catch((error: unknown) => error);

    expect([failure instanceof Error, failure instanceof ModelsRestingError]).toEqual([
      true,
      false,
    ]);
  });

  it('answer from the other provider, resting none, when the first is cut off at its limit', async () => {
    refuseWith(() =>
      Response.json({ choices: [{ message: { content: 'Alabama is' }, finish_reason: 'length' }] })
    );

    const { text } = await ask();

    expect([text, mockZadd.mock.calls.length]).toEqual(['From the other one', 0]);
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

    expect(mockZadd.mock.calls).toEqual([
      ['chat:rests', { gt: true }, { score: NOW + seconds * 1000, member: 'nvidia' }],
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
      mockZadd.mock.calls.length,
    ]).toEqual([['nvidia'], true, 0]);
  }, 2000);

  it('rest a provider for a minute when the connection fails', async () => {
    mockFetch.mockImplementation((url) =>
      isNvidia(url)
        ? Promise.reject(new Error('fetch failed'))
        : Promise.resolve(answer({ content: 'x' }))
    );

    await ask();

    expect(mockZadd.mock.calls[0][2]).toEqual({ score: NOW + 60_000, member: 'nvidia' });
  });

  it.each([
    ['a question it cannot read', () => new Response('{}', { status: 400 })],
    ['an empty answer', () => answer({ content: '' })],
    ['an answer that is only its thinking', () => answer({ content: '<think>Hm.</think>' })],
  ])('try the other provider with no rest after %s', async (_name, makeRefusal) => {
    refuseWith(makeRefusal);

    expect([(await ask()).text, mockZadd.mock.calls.length]).toEqual(['From the other one', 0]);
  });

  it('are not asked while they rest', async () => {
    store.set('nvidia', NOW + 60_000);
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
    store.set('nvidia', NOW + 60_000);
    store.set('cloudflare', NOW + 60_000);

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
    store.set('nvidia', NOW + 90_000);
    const withOneResting = await getModelsRestSeconds();
    store.set('cloudflare', NOW + 30_000);

    expect([withOneResting, await getModelsRestSeconds()]).toEqual([0, 30]);
  });

  it('are resting when no key is set at all', async () => {
    delete process.env.NVIDIA_API_KEY;
    delete process.env.CLOUDFLARE_AI_TOKEN;

    expect(await getModelsRestSeconds()).toBe(300);
  });

  it('are listed with the time each comes back', async () => {
    store.set('cloudflare', NOW + ONE_HOUR * 1000);

    expect(await getRestingProviders()).toEqual([
      { name: 'cloudflare', until: '2026-12-27T19:00:00.000Z' },
    ]);
  });
});
