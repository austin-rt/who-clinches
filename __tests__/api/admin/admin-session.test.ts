import { readdirSync } from 'fs';
import { join } from 'path';
import { NextRequest } from 'next/server';

const mockFindSession = jest.fn();
const mockAnswers: Record<string, unknown> = {
  aggregate: { _sum: {}, _count: 0 },
  scan: ['0', []],
};

const mockStore = () =>
  new Proxy({}, { get: (_, name) => () => Promise.resolve(mockAnswers[String(name)] ?? []) });

jest.mock('@/lib/db/client', () => ({
  db: new Proxy(
    { adminSession: { findUnique: () => mockFindSession() } },
    { get: (models, name) => Reflect.get(models, name) ?? mockStore() }
  ),
}));
jest.mock('@/lib/redis', () => ({ redis: mockStore() }));
jest.mock('@/lib/cfb/cfbd-rest-client', () => ({
  getCfbdApiStatus: () => Promise.resolve({}),
  getUserInfoFromCfbd: () => Promise.resolve({}),
}));

const ADMIN_ROUTES = join(process.cwd(), 'app/api/admin');
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

type Handler = (request: NextRequest) => Promise<Response>;

const handlers = readdirSync(ADMIN_ROUTES, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('route.ts'))
  .flatMap((file) => {
    const route = jest.requireActual<Record<string, Handler>>(join(ADMIN_ROUTES, file));
    return METHODS.filter((method) => method in route).map(
      (method) => [method, file, route[method]] as const
    );
  });

const makeRequest = (method: string) =>
  new NextRequest('https://example.com/api/admin', {
    method,
    headers: { cookie: 'cadm=token' },
    ...(method === 'GET' ? {} : { body: '{}' }),
  });

describe('the admin routes', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, VERCEL_ENV: 'preview' };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it.each(handlers)('%s %s answers 404 with no session', async (method, _, handler) => {
    mockFindSession.mockResolvedValue(null);

    expect((await handler(makeRequest(method))).status).toBe(404);
  });

  it.each(handlers)('%s %s answers a session', async (method, _, handler) => {
    mockFindSession.mockResolvedValue({ expiresAt: new Date(Date.now() + 60_000) });

    expect((await handler(makeRequest(method))).status).not.toBe(404);
  });

  it.each(handlers)('%s %s answers 404 on the live site', async (method, _, handler) => {
    process.env.VERCEL_ENV = 'production';
    mockFindSession.mockResolvedValue({ expiresAt: new Date(Date.now() + 60_000) });

    expect((await handler(makeRequest(method))).status).toBe(404);
  });
});
