import { NextRequest } from 'next/server';
import { DELETE, GET as askWhoIsSignedIn, POST } from '@/app/api/chat/auth/route';
import { GET } from '@/app/auth/verify/route';
import { signId } from '@/lib/chat/identity';

interface StoredLink {
  token: string;
  email: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

let mockLinks: StoredLink[] = [];
const mockSendEmail = jest.fn();
const mockFindUser = jest.fn();
const mockCreateSession = jest.fn();
const mockDeleteSession = jest.fn();

jest.mock('@/lib/db/client', () => ({
  db: {
    magicLink: {
      create: ({ data }: { data: StoredLink }) =>
        Promise.resolve(mockLinks.push({ ...data, usedAt: null, createdAt: new Date() })),
      count: ({ where }: { where: { email: string; createdAt: { gt: Date } } }) =>
        Promise.resolve(
          mockLinks.filter(
            (link) => link.email === where.email && link.createdAt > where.createdAt.gt
          ).length
        ),
      deleteMany: ({ where }: { where: { token: string } }) => {
        mockLinks = mockLinks.filter((link) => link.token !== where.token);
        return Promise.resolve();
      },
      updateManyAndReturn: ({
        where,
        data,
      }: {
        where: { token: string; usedAt: null; expiresAt: { gte: Date } };
        data: { usedAt: Date };
      }) =>
        Promise.resolve(
          mockLinks
            .filter(
              (link) =>
                link.token === where.token &&
                link.usedAt === where.usedAt &&
                link.expiresAt >= where.expiresAt.gte
            )
            .map((link) => Object.assign(link, data))
        ),
    },
    chatUser: {
      findUnique: (...args: unknown[]) => mockFindUser(...args),
      upsert: () => Promise.resolve({ id: 'user-1', anonymousId: 'visitor-1' }),
      update: () => Promise.resolve({ id: 'user-1', anonymousId: 'visitor-1' }),
    },
    donation: { findMany: () => Promise.resolve([]) },
    adminSession: {
      create: (...args: unknown[]) => mockCreateSession(...args),
      deleteMany: (...args: unknown[]) => mockDeleteSession(...args),
    },
  },
}));
jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));
jest.mock('@/lib/email', () => ({ sendEmail: (...args: unknown[]) => mockSendEmail(...args) }));

const askForLink = (email: string) =>
  POST(
    new NextRequest('https://example.com/api/chat/auth', {
      method: 'POST',
      body: JSON.stringify({ email }),
    })
  );

const askWithCookie = (cookie: string) =>
  askWhoIsSignedIn(
    new NextRequest('https://example.com/api/chat/auth', { headers: cookie ? { cookie } : {} })
  );

const openLink = (token: string) =>
  GET(new NextRequest(`https://example.com/auth/verify?token=${token}`));

const signOut = () =>
  DELETE(
    new NextRequest('https://example.com/api/chat/auth', {
      method: 'DELETE',
      headers: { cookie: 'cadm=token' },
    })
  );

describe('signing in by email', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    mockFindUser.mockReset().mockResolvedValue(null);
    mockLinks = [];
    process.env = {
      ...originalEnv,
      VERCEL_ENV: 'preview',
      CHAT_IDENTITY_SECRET: 'test-secret',
      RESEND_ADMIN_EMAIL: 'admin@example.com',
    };
    jest.spyOn(process.stdout, 'write').mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = originalEnv;
  });

  it.each([['production'], ['preview'], [undefined]])(
    'answers with nothing but that the email was sent, on %s',
    async (environment) => {
      process.env.VERCEL_ENV = environment;
      if (!environment) delete process.env.VERCEL_ENV;

      expect(await (await askForLink('fan@example.com')).json()).toEqual({ sent: true });
    }
  );

  it.each([
    ['production', 'https://whoclinches.com/auth/verify?token='],
    ['preview', 'https://preview.whoclinches.com/auth/verify?token='],
    [undefined, 'http://localhost:3000/auth/verify?token='],
  ])('emails the link of %s', async (environment, address) => {
    process.env.VERCEL_ENV = environment;
    if (!environment) delete process.env.VERCEL_ENV;
    await askForLink('fan@example.com');

    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'fan@example.com',
        html: expect.stringContaining(address + mockLinks[0].token),
      })
    );
  });

  it('sends one link in 2 minutes to an address, however it is typed', async () => {
    await askForLink('fan@example.com');

    expect((await askForLink(' Fan@Example.com ')).status).toBe(429);
  });

  it('sends another link to an address after 2 minutes', async () => {
    await askForLink('fan@example.com');
    jest.useFakeTimers({ now: Date.now() + 2 * 60_000 + 1_000 });
    const response = await askForLink('fan@example.com');
    jest.useRealTimers();

    expect(response.status).toBe(200);
  });

  it('sends a link to a second address at once', async () => {
    await askForLink('fan@example.com');

    expect((await askForLink('other@example.com')).status).toBe(200);
  });

  it('answers with an error when the email cannot be sent', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockSendEmail.mockRejectedValueOnce(new Error('Resend error: 500'));

    expect((await askForLink('fan@example.com')).status).toBe(500);
  });

  it('sends a link at once after an email that could not be sent', async () => {
    mockSendEmail.mockRejectedValueOnce(new Error('Resend error: 500'));
    await askForLink('fan@example.com');

    expect((await askForLink('fan@example.com')).status).toBe(200);
  });

  it('tells a signed-in browser its address, which no cache keeps', async () => {
    mockFindUser.mockImplementation(({ where }) =>
      Promise.resolve(where.anonymousId === 'visitor-1' ? { email: 'fan@example.com' } : null)
    );
    const response = await askWithCookie(`cid=${signId('visitor-1')}`);

    expect([await response.json(), response.headers.get('cache-control')]).toEqual([
      { email: 'fan@example.com' },
      'no-store',
    ]);
  });

  it('tells a visitor who never signed in that no address is signed in', async () => {
    mockFindUser.mockResolvedValue({ email: null });

    expect(await (await askWithCookie(`cid=${signId('visitor-1')}`)).json()).toEqual({
      email: null,
    });
  });

  it.each([
    ['no cookie', ''],
    ['a made-up cookie', 'cid=visitor-1.0000000000000000'],
  ])('reads nobody from the database with %s', async (_, cookie) => {
    expect(await (await askWithCookie(cookie)).json()).toEqual({ email: null });
    expect(mockFindUser).not.toHaveBeenCalled();
  });

  it.each([
    ['https://preview.whoclinches.com/auth/verify', { referer: 'https://mail.example.org/in' }],
    ['http://0.0.0.0:3000/auth/verify', {}],
  ])('opens the home page of the site after a link opened at %s', async (address, headers) => {
    await askForLink('fan@example.com');
    const response = await GET(
      new NextRequest(`${address}?token=${mockLinks[0].token}`, { headers })
    );

    expect(response.headers.get('location')).toBe('https://preview.whoclinches.com/?auth=success');
  });

  it('refuses a link opened a second time', async () => {
    await askForLink('admin@example.com');
    await openLink(mockLinks[0].token);
    await openLink(mockLinks[0].token);

    expect(mockCreateSession).toHaveBeenCalledTimes(1);
  });

  it('refuses a link older than 15 minutes', async () => {
    await askForLink('admin@example.com');
    jest.useFakeTimers({ now: Date.now() + 15 * 60_000 + 1_000 });
    await openLink(mockLinks[0].token);
    jest.useRealTimers();

    expect(mockCreateSession).not.toHaveBeenCalled();
  });

  it('starts no admin session for any other address', async () => {
    await askForLink('fan@example.com');
    await openLink(mockLinks[0].token);

    expect(mockCreateSession).not.toHaveBeenCalled();
  });

  it('ends the admin session on sign-out', async () => {
    await signOut();

    expect(mockDeleteSession).toHaveBeenCalledTimes(1);
  });

  it('clears both cookies and answers with an error when the session cannot be removed', async () => {
    mockDeleteSession.mockRejectedValueOnce(new Error('database down'));

    const response = await signOut();

    expect(response.status).toBe(500);
    expect(response.headers.getSetCookie()).toEqual([
      expect.stringMatching(/^cid=;.*Max-Age=0/),
      expect.stringMatching(/^cadm=;.*Max-Age=0/),
    ]);
  });
});
