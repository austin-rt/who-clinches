const CONNECT_TIMEOUT_SECONDS = 15;
const POOL_TIMEOUT_SECONDS = 20;

const waitsAtLeast = (url: URL, name: string, seconds: number) => {
  const current = Number(url.searchParams.get(name) ?? NaN);
  if (current === 0 || current >= seconds) return;
  url.searchParams.set(name, String(seconds));
};

export const withConnectionTimeouts = (databaseUrl: string | undefined): string | undefined => {
  if (!databaseUrl) return undefined;
  const url = new URL(databaseUrl);
  waitsAtLeast(url, 'connect_timeout', CONNECT_TIMEOUT_SECONDS);
  waitsAtLeast(url, 'pool_timeout', POOL_TIMEOUT_SECONDS);
  return url.toString();
};
