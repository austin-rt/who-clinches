import { logError } from '@/lib/errorLogger';
import { redis } from '@/lib/redis';

const CALL_TIMEOUT_MS = 20_000;
const SHORT_REST_SECONDS = 60;
const DEFAULT_REST_SECONDS = 5 * 60;
const DAY_USED_UP_REST_SECONDS = 60 * 60;
const MAX_TOKENS = 1024;
const TEMPERATURE = 0;
const REFUSED_REQUEST_STATUSES = [400, 413, 422];
const CLOUDFLARE_DAY_USED_UP_CODES: unknown[] = [3036, 4006];

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export type ModelMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface ModelTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ModelAnswer {
  text: string;
  toolCalls: ToolCall[];
  inputTokens: number;
  outputTokens: number;
}

interface Provider {
  name: 'nvidia' | 'cloudflare';
  model: string;
  url: string;
  key: string | undefined;
}

interface Completion {
  choices?: Array<{
    message?: { content?: string | null; tool_calls?: ToolCall[] | null };
    finish_reason?: string | null;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export class ModelsRestingError extends Error {
  constructor(readonly retryAfter: number) {
    super('No free model can answer right now');
    this.name = 'ModelsRestingError';
  }
}

class ProviderRefusal extends Error {
  constructor(
    message: string,
    readonly restSeconds: number
  ) {
    super(message);
    this.name = 'ProviderRefusal';
  }
}

const RESTS_KEY = 'chat:rests';

export const getProviders = (): Provider[] => {
  const providers: Provider[] = [
    {
      name: 'nvidia',
      model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      url: 'https://integrate.api.nvidia.com/v1/chat/completions',
      key: process.env.NVIDIA_API_KEY,
    },
    {
      name: 'cloudflare',
      model: '@cf/google/gemma-4-26b-a4b-it',
      url: `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/v1/chat/completions`,
      key: process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_AI_TOKEN,
    },
  ];
  return providers.filter((provider) => provider.key);
};

const getRestSeconds = async (provider: Provider): Promise<number> => {
  if (!redis) return 0;
  try {
    const until = await redis.zscore(RESTS_KEY, provider.name);
    return until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
  } catch (error) {
    await logError(error, { action: 'chat-model-rest-read', provider: provider.name });
    return 0;
  }
};

const rest = async (provider: Provider, seconds: number): Promise<void> => {
  if (!redis || seconds <= 0) return;
  try {
    await redis.zadd(
      RESTS_KEY,
      { gt: true },
      { score: Date.now() + seconds * 1000, member: provider.name }
    );
  } catch (error) {
    await logError(error, { action: 'chat-model-rest-write', provider: provider.name });
  }
};

export const getModelsRestSeconds = async (): Promise<number> => {
  const rests = await Promise.all(getProviders().map(getRestSeconds));
  return rests.length > 0 ? Math.min(...rests) : DEFAULT_REST_SECONDS;
};

export const getRestingProviders = async (): Promise<
  Array<{ name: Provider['name']; until: string }>
> => {
  const rests = await Promise.all(
    getProviders().map(async (provider) => ({
      name: provider.name,
      seconds: await getRestSeconds(provider),
    }))
  );
  return rests
    .filter(({ seconds }) => seconds > 0)
    .map(({ name, seconds }) => ({
      name,
      until: new Date(Date.now() + seconds * 1000).toISOString(),
    }));
};

const readRefusal = async (response: Response): Promise<ProviderRefusal> => {
  const body = await response.json().catch(() => null);
  const code: unknown = body?.errors?.[0]?.code;
  const message = `Answered ${response.status}${typeof code === 'number' ? `, code ${code}` : ''}`;
  if (REFUSED_REQUEST_STATUSES.includes(response.status)) return new ProviderRefusal(message, 0);
  if (CLOUDFLARE_DAY_USED_UP_CODES.includes(code))
    return new ProviderRefusal(message, DAY_USED_UP_REST_SECONDS);
  const retryAfter = Number.parseInt(response.headers.get('retry-after') ?? '', 10);
  if (retryAfter > 0) return new ProviderRefusal(message, retryAfter);
  return new ProviderRefusal(
    message,
    response.status >= 500 ? SHORT_REST_SECONDS : DEFAULT_REST_SECONDS
  );
};

const askProvider = async (
  provider: Provider,
  messages: ModelMessage[],
  tools: ModelTool[],
  requiredTool?: string,
  signal?: AbortSignal
): Promise<ModelAnswer> => {
  const timeout = AbortSignal.timeout(CALL_TIMEOUT_MS);
  const response = await fetch(provider.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${provider.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: provider.model,
      messages,
      ...(tools.length > 0
        ? { tools: tools.map((tool) => ({ type: 'function', function: tool })) }
        : {}),
      ...(requiredTool
        ? { tool_choice: { type: 'function', function: { name: requiredTool } } }
        : {}),
      max_tokens: MAX_TOKENS,
      temperature: TEMPERATURE,
      chat_template_kwargs: { enable_thinking: false },
    }),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw await readRefusal(response);

  const completion: Completion = await response.json();
  const [choice] = completion.choices ?? [];
  const message = choice?.message;
  const text = (message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  const toolCalls = tools.length > 0 ? (message?.tool_calls ?? []) : [];
  if (!text && toolCalls.length === 0) throw new ProviderRefusal('Answered with nothing', 0);
  if (choice?.finish_reason === 'length') {
    throw new ProviderRefusal('Answered past the token limit', 0);
  }

  return {
    text,
    toolCalls,
    inputTokens: completion.usage?.prompt_tokens ?? 0,
    outputTokens: completion.usage?.completion_tokens ?? 0,
  };
};

export const askFreeModel = async (
  messages: ModelMessage[],
  tools: ModelTool[],
  requiredTool?: string,
  signal?: AbortSignal
): Promise<ModelAnswer> => {
  const providers = getProviders();
  if (Math.random() < 0.5) providers.reverse();

  const waits: number[] = [];
  for (const provider of providers) {
    const resting = await getRestSeconds(provider);
    if (resting > 0) {
      waits.push(resting);
      continue;
    }
    try {
      return await askProvider(provider, messages, tools, requiredTool, signal);
    } catch (error) {
      if (signal?.aborted) throw error;
      await logError(error, { action: 'chat-model-refused', provider: provider.name });
      const seconds = error instanceof ProviderRefusal ? error.restSeconds : SHORT_REST_SECONDS;
      waits.push(seconds);
      await rest(provider, seconds);
    }
  }
  if (waits.length === 0) throw new ModelsRestingError(DEFAULT_REST_SECONDS);
  if (waits.some((seconds) => seconds === 0)) throw new Error('No free model gave a full answer');
  throw new ModelsRestingError(Math.min(...waits));
};
