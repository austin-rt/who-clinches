import { NextRequest } from 'next/server';
import { POST } from '@/app/api/chat/route';
import { FREE_WINDOW_LIMIT } from '@/lib/chat/usage';

const mockUpsert = jest.fn();
const mockUpdate = jest.fn();
const mockStream = jest.fn();

jest.mock('@/lib/db/client', () => ({
  db: {
    chatUser: {
      upsert: (...args: unknown[]) => mockUpsert(...args),
      update: (...args: unknown[]) => mockUpdate(...args),
    },
  },
}));

jest.mock('@/lib/redis', () => ({ redis: null, fetch: jest.fn() }));

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

jest.mock('@anthropic-ai/sdk', () => ({
  __esModule: true,
  default: class {
    messages = { stream: mockStream };
  },
}));

const TOKEN = 'test-token';

const makeRequest = (query: string, address: string) =>
  new NextRequest(`https://example.com/api/chat${query}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': address },
    body: JSON.stringify({ message: 'Who leads the AFC East?', conferenceHint: 'NFL' }),
  });

describe('POST /api/chat with the free messages used up', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...originalEnv,
      VERCEL_ENV: 'production',
      CHAT_IDENTITY_SECRET: 'test-secret',
      VERCEL_AUTOMATION_BYPASS_SECRET: TOKEN,
    };
    mockUpsert.mockResolvedValue({
      id: 'user-1',
      freeUsedInWindow: FREE_WINDOW_LIMIT,
      windowExpiresAt: new Date(Date.now() + 60 * 60_000),
      purchasedCredits: 0,
    });
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it.each([
    ['', '203.0.113.1'],
    [`?x-vercel-protection-bypass=${TOKEN}`, '203.0.113.2'],
  ])('answers with the usage limit to /api/chat%s', async (query, address) => {
    const response = await POST(makeRequest(query, address));

    expect(response.status).toBe(429);
    expect((await response.json()).error).toBe('window_limit');
    expect(mockStream).not.toHaveBeenCalled();
  });
});
