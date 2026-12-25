import { isChatAdmin, type CookieReader } from '@/lib/admin/chat-admin';

export const isAdminAllowed = async (cookies: CookieReader): Promise<boolean> =>
  process.env.VERCEL_ENV !== 'production' && (await isChatAdmin(cookies));

export const getEnvironmentLabel = (): 'local' | 'preview' | 'production' => {
  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv === 'preview') return 'preview';
  if (vercelEnv === 'production') return 'production';
  return 'local';
};
