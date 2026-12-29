import { NextRequest } from 'next/server';
import { POST } from '@/app/api/chat/route';
import { createTeamMatcher } from '@/lib/cfb/helpers/fuzzy-team-matcher';
import { FREE_WINDOW_LIMIT, FREE_WINDOW_LIMIT_PER_ADDRESS } from '@/lib/chat/free-limits';

const mockUpsert = jest.fn();
const mockUpdate = jest.fn();
const mockTake = jest.fn();
const mockModelFetch = jest.fn();
const mockFindConfig = jest.fn();
const mockEvalsha = jest.fn();
const mockGetSeason = jest.fn();
const mockGetMatcher = jest.fn();
const mockLoadNfl = jest.fn();

jest.mock('@/lib/cfb/helpers/team-index', () => ({ getTeamMatcher: () => mockGetMatcher() }));

jest.mock('@/lib/nfl/chat/nfl-context', () => ({
  ...jest.requireActual<typeof import('@/lib/nfl/chat/nfl-context')>('@/lib/nfl/chat/nfl-context'),
  loadNflContext: () => mockLoadNfl(),
}));

jest.mock('next/server', () => ({
  ...jest.requireActual<typeof import('next/server')>('next/server'),
  after: jest.fn(),
}));

jest.mock('@/lib/cfb/helpers/get-default-season-cfbd', () => ({
  getDefaultSeasonFromCfbd: () => mockGetSeason(),
}));

jest.mock('@/lib/db/client', () => ({
  db: {
    runtimeConfig: { findUnique: () => mockFindConfig() },
    chatUser: {
      upsert: (...args: unknown[]) => mockUpsert(...args),
      update: (...args: unknown[]) => mockUpdate(...args),
      updateManyAndReturn: () => mockTake(),
    },
  },
}));

jest.mock('@/lib/redis', () => ({
  redis: {
    get: () => Promise.resolve(null),
    evalsha: (...args: unknown[]) => mockEvalsha(...args),
  },
  fetch: jest.fn(),
}));

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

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
    globalThis.fetch = mockModelFetch;
    process.env = {
      ...originalEnv,
      VERCEL_ENV: 'production',
      CHAT_IDENTITY_SECRET: 'test-secret',
      NVIDIA_API_KEY: 'made-up-nvidia-key',
      VERCEL_AUTOMATION_BYPASS_SECRET: TOKEN,
    };
    mockTake.mockResolvedValue([]);
    mockGetMatcher.mockResolvedValue(createTeamMatcher([]));
    mockLoadNfl.mockResolvedValue('The NFL text');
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
    expect(mockModelFetch).not.toHaveBeenCalled();
  });

  it.each([
    ['production', true, '203.0.113.3'],
    ['preview', false, '203.0.113.4'],
  ])(
    'answers with the usage limit to a new visitor in %s with the limit per visitor on: %s',
    async (environment, chatRateLimitOn, address) => {
      process.env.VERCEL_ENV = environment;
      mockFindConfig.mockResolvedValue({ aiChatOn: true, chatRateLimitOn });
      mockUpsert.mockResolvedValue({
        id: 'user-2',
        freeUsedInWindow: 0,
        windowExpiresAt: null,
        purchasedCredits: 0,
      });
      mockEvalsha.mockResolvedValue([
        FREE_WINDOW_LIMIT_PER_ADDRESS + 1,
        FREE_WINDOW_LIMIT_PER_ADDRESS,
      ]);

      const response = await POST(makeRequest('', address));

      expect(response.status).toBe(429);
      expect((await response.json()).error).toBe('window_limit');
    }
  );

  it('counts nothing on a local run with the limit per visitor off', async () => {
    delete process.env.VERCEL_ENV;
    mockFindConfig.mockResolvedValue({ aiChatOn: true, chatRateLimitOn: false });
    mockGetSeason.mockRejectedValue(new Error('season unavailable'));

    await POST(makeRequest('', '203.0.113.6'));

    expect(mockGetSeason).toHaveBeenCalled();
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('gives the message back when the answer fails before it starts', async () => {
    mockUpsert.mockResolvedValue({
      id: 'user-3',
      freeUsedInWindow: 0,
      windowExpiresAt: null,
      purchasedCredits: 0,
    });
    mockTake.mockResolvedValue([{ freeUsedInWindow: 1, purchasedCredits: 0 }]);
    mockEvalsha.mockResolvedValue([1, FREE_WINDOW_LIMIT_PER_ADDRESS]);
    mockLoadNfl.mockRejectedValue(new Error('NFL games unavailable'));

    const response = await POST(makeRequest('', '203.0.113.5'));

    expect(response.status).toBe(500);
    expect(mockUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: { freeUsedInWindow: { decrement: 1 } } })
    );
    expect(mockEvalsha.mock.calls.map(([, , [, , rate]]) => rate)).toEqual([1, -1]);
  });
});
