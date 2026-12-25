import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';

const mockLimit = jest.fn();

jest.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow(): null {
      return null;
    }
    limit = (ip: string) => mockLimit(ip);
  },
}));

jest.mock('@upstash/redis', () => ({ Redis: class {} }));

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

const TOKEN = 'test-token';
const ADDRESS = '203.0.113.7';

const makeRequest = (path: string, headers: Record<string, string> = {}) =>
  new NextRequest(`https://example.com${path}`, {
    headers: { host: 'example.com', 'x-forwarded-for': ADDRESS, ...headers },
  });

const sameOrigin = { origin: 'https://example.com' };

describe('middleware', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    mockLimit.mockReset();
    mockLimit.mockResolvedValue({ success: true, limit: 60, remaining: 59, reset: Date.now() });
    process.env = {
      ...originalEnv,
      VERCEL_ENV: 'production',
      VERCEL_AUTOMATION_BYPASS_SECRET: TOKEN,
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it.each(['/api/season-status', `/api/season-status?x-vercel-protection-bypass=${TOKEN}`])(
    'answers 429 to %s once its address is over the limit',
    async (path) => {
      mockLimit.mockResolvedValue({
        success: false,
        limit: 60,
        remaining: 0,
        reset: Date.now() + 30_000,
      });

      const response = await middleware(makeRequest(path, sameOrigin));

      expect(mockLimit).toHaveBeenCalledWith(ADDRESS);
      expect(response.status).toBe(429);
    }
  );

  it.each(['/api/season-status', `/api/season-status?x-vercel-protection-bypass=${TOKEN}`])(
    'answers 403 to %s from another origin',
    async (path) => {
      const response = await middleware(makeRequest(path, { origin: 'https://other.com' }));

      expect(response.status).toBe(403);
    }
  );

  it.each(['/admin', '/api/admin/config'])('answers 404 to %s in production', async (path) => {
    const response = await middleware(makeRequest(path));

    expect(response.status).toBe(404);
  });

  it('opens /admin from the address bar on preview', async () => {
    process.env.VERCEL_ENV = 'preview';

    const response = await middleware(makeRequest('/admin'));

    expect(response.status).toBe(200);
  });

  it('answers /api/admin from the site itself on preview without counting it', async () => {
    process.env.VERCEL_ENV = 'preview';

    const response = await middleware(makeRequest('/api/admin/config', sameOrigin));

    expect(response.status).toBe(200);
    expect(mockLimit).not.toHaveBeenCalled();
  });

  it('answers 403 to /api/admin from another origin on preview', async () => {
    process.env.VERCEL_ENV = 'preview';

    const response = await middleware(
      makeRequest('/api/admin/config', { origin: 'https://other.com' })
    );

    expect(response.status).toBe(403);
  });
});
