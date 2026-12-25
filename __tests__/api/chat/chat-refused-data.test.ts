import { NextRequest } from 'next/server';
import { POST } from '@/app/api/chat/route';

const mockStream = jest.fn();

jest.mock('next/server', () => ({
  ...jest.requireActual<typeof import('next/server')>('next/server'),
  after: jest.fn(),
}));

jest.mock('@/lib/db/client', () => ({
  db: {
    chatUser: {
      upsert: jest.fn().mockResolvedValue({
        id: 'user-1',
        freeUsedInWindow: 0,
        windowExpiresAt: new Date(Date.now() + 60 * 60_000),
        purchasedCredits: 0,
      }),
      update: jest.fn().mockResolvedValue({}),
    },
  },
}));

jest.mock('@/lib/redis', () => ({
  redis: null,
  fetch: jest.fn((_key: string, fetcher: () => Promise<unknown>) => fetcher()),
}));

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

jest.mock('@/lib/rag/retrieval', () => ({
  retrieveRelevantChunks: jest.fn().mockResolvedValue([]),
}));

jest.mock('@anthropic-ai/sdk', () => ({
  __esModule: true,
  default: class {
    messages = { stream: mockStream };
  },
}));

describe('POST /api/chat when CFBD refuses every request', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      VERCEL_ENV: 'production',
      CHAT_IDENTITY_SECRET: 'test-secret',
    };
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response('{}', { status: 429 })));
    mockStream.mockReturnValue((async function* () {})());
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
    expect(JSON.stringify(mockStream.mock.calls[0][0].messages)).toContain(
      'games and standings could not be loaded'
    );
  });
});
