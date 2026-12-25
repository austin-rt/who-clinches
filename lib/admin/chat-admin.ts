import { createHash, randomBytes } from 'crypto';
import { db } from '@/lib/db/client';

const COOKIE_NAME = 'cadm';
const MAX_AGE_S = 30 * 24 * 60 * 60;

export interface CookieReader {
  get: (name: string) => { value: string } | undefined;
}

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

const buildCookieHeader = (value: string, maxAge: number): string => {
  const secure = process.env.VERCEL_ENV ? '; Secure' : '';
  return `${COOKIE_NAME}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
};

export const isChatAdmin = async (cookies: CookieReader): Promise<boolean> => {
  const token = cookies.get(COOKIE_NAME)?.value;
  if (!token) return false;
  const session = await db.adminSession.findUnique({ where: { tokenHash: hashToken(token) } });
  return session !== null && session.expiresAt > new Date();
};

export const startAdminSession = async (): Promise<string> => {
  const token = randomBytes(32).toString('hex');
  await db.adminSession.create({
    data: { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + MAX_AGE_S * 1000) },
  });
  return buildCookieHeader(token, MAX_AGE_S);
};

export const buildAdminClearCookieHeader = (): string => buildCookieHeader('', 0);

export const endAdminSession = async (cookies: CookieReader): Promise<void> => {
  const token = cookies.get(COOKIE_NAME)?.value;
  if (token) await db.adminSession.deleteMany({ where: { tokenHash: hashToken(token) } });
};
