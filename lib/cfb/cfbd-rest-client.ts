import {
  client,
  getGames,
  getTeams,
  getLines,
  getCalendar,
  getUserInfo,
  getVenues,
  getRankings,
  getScoreboard,
  getSp,
  getFpi,
  type Game,
  type ScoreboardGame,
  type BettingGame,
  type Team,
  type CalendarWeek,
  type UserInfo,
  type PollWeek,
  type TeamSP,
  type TeamFPI,
} from 'cfbd';
import { logError } from '@/lib/errorLogger';
import { JSON_SERVER_URL } from '@/lib/constants';
import { isFixtureDataSource, isFixtureDataSourceAsync } from './helpers/fixture-year';
import {
  CFBD_PREPROD_ROTATION_THRESHOLD,
  applyPreprodKeyRotationPolicy,
  parseCfbdApiKeyPool,
  selectActiveApiKey,
  type PreprodKeyUsage,
} from './helpers/cfbd-preprod-key-rotation';

const isDeployedOnVercel = (): boolean => Boolean(process.env.VERCEL);

const cfbdApiKeyPool = parseCfbdApiKeyPool(process.env.CFBD_API_KEY);
let activePreprodKeyIndex = 0;
const preprodKeyUsage = new Map<number, PreprodKeyUsage>();

export const getActiveApiKey = (): string =>
  selectActiveApiKey(cfbdApiKeyPool, isDeployedOnVercel(), activePreprodKeyIndex);

export const getCfbdApiStatus = () => ({
  activeKeyIndex: activePreprodKeyIndex,
  poolSize: cfbdApiKeyPool.length,
  usage: Object.fromEntries(preprodKeyUsage),
});

const rotatePreprodKeyIfNeeded = (remainingCalls: number): void => {
  const prevIndex = activePreprodKeyIndex;
  const result = applyPreprodKeyRotationPolicy({
    isDeployedOnVercel: isDeployedOnVercel(),
    poolLength: cfbdApiKeyPool.length,
    activeIndex: activePreprodKeyIndex,
    usageByIndex: preprodKeyUsage,
    remainingCallsForActiveKey: remainingCalls,
    threshold: CFBD_PREPROD_ROTATION_THRESHOLD,
    now: Date.now(),
  });

  if (result.kind === 'no_attempt') return;

  preprodKeyUsage.clear();
  for (const [key, usage] of result.nextUsageByIndex.entries()) {
    preprodKeyUsage.set(key, usage);
  }
  activePreprodKeyIndex = result.nextActiveIndex;

  if (result.nextActiveIndex !== prevIndex) {
    const baseUrl = getBaseUrl();
    client.setConfig({
      headers: { Authorization: `Bearer ${cfbdApiKeyPool[result.nextActiveIndex]}` },
      ...(baseUrl && { baseUrl }),
    });
  }

  if (result.logAllKeysExhausted) {
    void logError(new Error('All preprod CFBD API keys below rotation threshold'), {
      action: 'cfbd-key-rotation',
      preprodKeyCount: cfbdApiKeyPool.length,
      usageSnapshot: Object.fromEntries(preprodKeyUsage),
    });
  }
};

const getBaseUrl = (): string | undefined => {
  if (isDeployedOnVercel()) return undefined;
  if (isFixtureDataSource()) {
    return JSON_SERVER_URL;
  }
  return undefined;
};

const baseUrl = getBaseUrl();
client.setConfig({
  headers: {
    Authorization: `Bearer ${getActiveApiKey()}`,
  },
  ...(baseUrl && { baseUrl }),
});

let lastConfigCheck = 0;
const CONFIG_CHECK_TTL_MS = 5000;

const ensureBaseUrl = async () => {
  if (isDeployedOnVercel()) return;
  const now = Date.now();
  if (now - lastConfigCheck < CONFIG_CHECK_TTL_MS) return;
  lastConfigCheck = now;

  const useFixtures = await isFixtureDataSourceAsync();
  client.setConfig({
    headers: { Authorization: `Bearer ${getActiveApiKey()}` },
    ...(useFixtures && { baseUrl: JSON_SERVER_URL }),
  });
};

let lastUserInfoCheck: { info: UserInfo; timestamp: number } | null = null;
const USER_INFO_CACHE_MS = 60000;

const logRemainingCalls = async (info: UserInfo) => {
  const { patronLevel, remainingCalls } = info;

  const TIER_LIMITS: Record<number, number> = {
    0: 1000, // Free tier
    1: 5000, // Patreon Tier 1 ($1/month)
    2: 30000, // Patreon Tier 2 ($5/month)
    3: 75000, // Patreon Tier 3 ($10/month)
  };
  const TIER_THRESHOLD_PERCENTAGES: Record<number, number> = {
    0: 0.1, // 10% for Free tier
    1: 0.1, // 10% for Tier 1
    2: 0.05, // 5% for Tier 2
    3: 0.025, // 2.5% for Tier 3
  };
  const tierLimit = TIER_LIMITS[patronLevel] ?? TIER_LIMITS[0];
  const percentage = TIER_THRESHOLD_PERCENTAGES[patronLevel] ?? TIER_THRESHOLD_PERCENTAGES[0];
  const threshold = Math.floor(tierLimit * percentage);

  if (remainingCalls < threshold) {
    if (process.env.NODE_ENV === 'production') {
      const { sendLowCallsAlert } = await import('./helpers/email-alerts');
      void sendLowCallsAlert(info).catch((error) => {
        void logError(error, {
          action: 'send-low-calls-alert',
          patronLevel: info.patronLevel,
          remainingCalls: info.remainingCalls,
        });
      });
    }
  }
};

export const getUserInfoFromCfbd = async (forceRefresh = false): Promise<UserInfo | null> => {
  try {
    const now = Date.now();

    if (
      !forceRefresh &&
      lastUserInfoCheck &&
      now - lastUserInfoCheck.timestamp < USER_INFO_CACHE_MS
    ) {
      return lastUserInfoCheck.info;
    }

    const result = await getUserInfo({
      headers: { Authorization: `Bearer ${getActiveApiKey()}` },
      baseUrl: 'https://api.collegefootballdata.com',
    });
    const info = result.data;

    if (info) {
      lastUserInfoCheck = { info, timestamp: now };
      void logRemainingCalls(info);
      rotatePreprodKeyIfNeeded(info.remainingCalls);
      return info;
    }

    return lastUserInfoCheck?.info ?? null;
  } catch (error) {
    await logError(error, {
      action: 'get-user-info',
    });
    return lastUserInfoCheck?.info ?? null;
  }
};

const requestCfbd = async <T>(
  action: string,
  params: Record<string, unknown>,
  send: () => Promise<{ data: T | undefined; error: unknown; response: Response }>
): Promise<T> => {
  await ensureBaseUrl();
  try {
    const { data, error, response } = await send();
    if (data === undefined) {
      throw new Error(`CFBD answered ${response.status}`, { cause: JSON.stringify(error) });
    }
    return data;
  } catch (error) {
    const errorObj = error instanceof Error ? error : new Error(String(error));
    await logError(errorObj, { action, params });
    throw errorObj;
  }
};

export const getGamesFromCfbd = (params: {
  year?: number;
  week?: number;
  seasonType?: string;
  team?: string;
  conference?: string;
  id?: number;
}): Promise<Game[]> =>
  requestCfbd('get-games-from-cfbd', params, async () => {
    const result = await getGames({
      query: {
        year: params.year,
        week: params.week,
        seasonType: params.seasonType as Game['seasonType'] | undefined,
        home: params.team,
        away: params.team,
        conference: params.conference,
        gameId: params.id,
      },
    });
    void getUserInfoFromCfbd();
    return result;
  });

export const getScoreboardFromCfbd = (conference: string): Promise<ScoreboardGame[]> =>
  requestCfbd('get-scoreboard-from-cfbd', { conference }, () =>
    getScoreboard({ query: { conference } })
  );

export const getTeamsFromCfbd = (
  params: {
    conference?: string;
    classification?: string;
  } = {}
): Promise<Team[]> =>
  requestCfbd('get-teams-from-cfbd', params, async () => {
    const result = await getTeams({
      query: {
        conference: params.conference,
        classification: params.classification,
      },
    });
    void getUserInfoFromCfbd();
    return result;
  });

export const getLinesFromCfbd = (params: {
  year?: number;
  week?: number;
  seasonType?: string;
  team?: string;
  conference?: string;
}): Promise<BettingGame[]> =>
  requestCfbd('get-lines-from-cfbd', params, async () => {
    const result = await getLines({
      query: {
        year: params.year,
        week: params.week,
        seasonType: params.seasonType as BettingGame['seasonType'] | undefined,
        home: params.team,
        away: params.team,
        conference: params.conference,
      },
    });
    void getUserInfoFromCfbd();
    return result;
  });

export interface CfbdVenue {
  id: number;
  name: string | null;
  city: string | null;
  state: string | null;
  timezone: string | null;
}

export const getVenuesFromCfbd = async (): Promise<CfbdVenue[]> =>
  (await requestCfbd('get-venues-from-cfbd', {}, () => getVenues())) as CfbdVenue[];

export const getCalendarFromCfbd = (year: number): Promise<CalendarWeek[]> =>
  requestCfbd('get-calendar-from-cfbd', { year }, () => getCalendar({ query: { year } }));

export const getRankingsFromCfbd = (params: {
  year: number;
  week?: number;
  seasonType?: string;
}): Promise<PollWeek[]> =>
  requestCfbd('get-rankings-from-cfbd', params, async () => {
    const result = await getRankings({
      query: {
        year: params.year,
        ...(params.week !== undefined && { week: params.week }),
        ...(params.seasonType && { seasonType: params.seasonType as 'regular' | 'postseason' }),
      },
    });
    void getUserInfoFromCfbd();
    return result;
  });

export const getSpFromCfbd = (params: { year: number; team?: string }): Promise<TeamSP[]> =>
  requestCfbd('get-sp-from-cfbd', params, async () => {
    const result = await getSp({
      query: {
        year: params.year,
        ...(params.team && { team: params.team }),
      },
    });
    void getUserInfoFromCfbd();
    return result;
  });

export const getFpiFromCfbd = (params: { year: number; team?: string }): Promise<TeamFPI[]> =>
  requestCfbd('get-fpi-from-cfbd', params, async () => {
    const result = await getFpi({
      query: {
        year: params.year,
        ...(params.team && { team: params.team }),
      },
    });
    void getUserInfoFromCfbd();
    return result;
  });
