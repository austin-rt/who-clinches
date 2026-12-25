import { NextRequest, NextResponse } from 'next/server';
import { createMagicLink, sendMagicLinkEmail } from '@/lib/chat/magic-link';
import { buildAdminClearCookieHeader, endAdminSession } from '@/lib/admin/chat-admin';
import { logError } from '@/lib/errorLogger';
import { redis } from '@/lib/redis';

const RATE_LIMIT_WINDOW_S = 120;

const checkEmailRateLimit = async (email: string): Promise<boolean> => {
  if (!redis) return true;
  const key = `magic-link:${email}`;
  const exists = await redis.get(key);
  if (exists) return false;
  await redis.set(key, '1', { ex: RATE_LIMIT_WINDOW_S });
  return true;
};

export const DELETE = async (request: NextRequest) => {
  const secure = process.env.VERCEL_ENV ? '; Secure' : '';
  const clearIdentity = `cid=; HttpOnly; SameSite=Lax; Path=/api/chat; Max-Age=0${secure}`;
  let sessionEnded = true;
  try {
    await endAdminSession(request.cookies);
  } catch (error) {
    sessionEnded = false;
    await logError(error, { action: 'admin-sign-out' });
  }
  const response = NextResponse.json(
    { signedOut: sessionEnded },
    { status: sessionEnded ? 200 : 500 }
  );
  response.headers.append('Set-Cookie', clearIdentity);
  response.headers.append('Set-Cookie', buildAdminClearCookieHeader());
  return response;
};

export const POST = async (request: NextRequest) => {
  try {
    const body = await request.json();
    const email = typeof body.email === 'string' ? body.email.toLowerCase().trim() : '';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return Response.json({ error: 'Valid email is required' }, { status: 400 });
    }

    const allowed = await checkEmailRateLimit(email);
    if (!allowed) {
      return Response.json(
        { error: 'Please wait before requesting another link' },
        { status: 429 }
      );
    }

    const token = await createMagicLink(email);

    await sendMagicLinkEmail(email, token);
    return Response.json({ sent: true });
  } catch (error) {
    const { logError } = await import('@/lib/errorLogger');
    await logError(error, { endpoint: '/api/chat/auth', action: 'send-magic-link' });
    return Response.json({ error: 'Failed to send verification email' }, { status: 500 });
  }
};
