import { NextRequest } from 'next/server';
import { POST } from '@/app/api/chat/route';

const NVIDIA = 'https://integrate.api.nvidia.com';

jest.mock('next/server', () => ({
  ...jest.requireActual<typeof import('next/server')>('next/server'),
  after: jest.fn(),
}));

jest.mock('@/lib/db/client', () => ({ db: {} }));

jest.mock('@/lib/chat/usage', () => ({
  checkAndDeductUsage: jest.fn().mockResolvedValue({
    allowed: true,
    source: 'free',
    freeRemaining: 7,
    creditsRemaining: 0,
  }),
}));

jest.mock('@/lib/redis', () => ({
  redis: null,
  fetch: jest.fn((_key: string, fetcher: () => Promise<unknown>) => fetcher()),
}));

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

jest.mock('@/lib/rag/retrieval', () => ({
  retrieveRelevantChunks: jest.fn().mockResolvedValue([]),
}));

describe('POST /api/chat when CFBD refuses every request', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      VERCEL_ENV: 'production',
      CHAT_IDENTITY_SECRET: 'test-secret',
      NVIDIA_API_KEY: 'made-up-nvidia-key',
      CLOUDFLARE_AI_TOKEN: '',
    };
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation((url) =>
        Promise.resolve(
          String(url).startsWith(NVIDIA)
            ? Response.json({ choices: [{ message: { content: 'They did not load.' } }] })
            : new Response('{}', { status: 429 })
        )
      );
  });

  afterAll(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('still answers, and tells the model the games could not be loaded', async () => {
    const response = await POST(
      new NextRequest('https://example.com/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
        body: JSON.stringify({ message: 'Who leads?', conferenceHint: 'mac' }),
      })
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toContain('"type":"done"');
    const [, sent] = jest
      .mocked(fetch)
      .mock.calls.filter(([url]) => String(url).startsWith(NVIDIA))[0];
    expect(String(sent?.body)).toContain('games and standings could not be loaded');
  });
});
