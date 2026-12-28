/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/admin/redis-keys/route';

const WRONG_TYPE = 'WRONGTYPE Operation against a key holding the wrong kind of value';

const mockStore: Record<string, { type: string; ttl: number; value?: unknown }> = {
  'cfbd:cfb:teams:2025': { type: 'string', ttl: 60, value: { data: [], cachedAt: 1700000000000 } },
  'espn:nfl:ai-usage': { type: 'zset', ttl: 120 },
  'ratelimit:chat': { type: 'string', ttl: -1, value: 3 },
};

const mockRead = (key: string) => {
  if (mockStore[key].type !== 'string') throw new Error(WRONG_TYPE);
  return mockStore[key].value;
};

jest.mock('@/lib/admin/is-admin-allowed', () => ({ isAdminAllowed: () => true }));

jest.mock('@/lib/redis', () => ({
  redis: {
    scan: () => Promise.resolve(['0', Object.keys(mockStore)]),
    mget: (keys: string[]) => Promise.resolve(keys.map(mockRead)),
    pipeline: () => {
      const answers: (() => unknown)[] = [];
      return {
        ttl: (key: string) => answers.push(() => mockStore[key].ttl),
        type: (key: string) => answers.push(() => mockStore[key].type),
        get: (key: string) => answers.push(() => mockRead(key)),
        exec: () => Promise.resolve().then(() => answers.map((answer) => answer())),
      };
    },
  },
}));

describe('GET /api/admin/redis-keys', () => {
  it('lists every key, a sorted set included, with when each cached value was stored', async () => {
    const response = await GET(new NextRequest('https://example.com/api/admin/redis-keys'));

    expect(await response.json()).toEqual({
      keys: [
        { key: 'cfbd:cfb:teams:2025', ttl: 60, cachedAt: 1700000000000 },
        { key: 'espn:nfl:ai-usage', ttl: 120, cachedAt: null },
        { key: 'ratelimit:chat', ttl: -1, cachedAt: null },
      ],
      count: 3,
    });
  });
});
