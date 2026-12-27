const CONNECT_TIMEOUT_SECONDS = 15;
const POOL_TIMEOUT_SECONDS = 20;

export const withConnectionTimeouts = (databaseUrl: string | undefined): string | undefined => {
  if (!databaseUrl) return undefined;
  const url = new URL(databaseUrl);
  url.searchParams.set('connect_timeout', String(CONNECT_TIMEOUT_SECONDS));
  url.searchParams.set('pool_timeout', String(POOL_TIMEOUT_SECONDS));
  return url.toString();
};
