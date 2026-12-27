import { cfbdClient } from './cfbd-client';
import { getScoreboardFromCfbd } from './cfbd-rest-client';
import { getSeasonAwareTtl } from './helpers/season-phase';
import { fetch, shortenRedisExpiry } from '@/lib/redis';
import { getGamesCacheTtl } from './helpers/games-cache-ttl';
import { CFBD_CONFERENCE_NAME_TO_ABBR } from '@/lib/cfb/constants';
import type { Team } from 'cfbd';
const KEY_PREFIX = 'cfbd:cfb';
const SCOREBOARD_TTL_SECONDS = 10;

export const getTeams = (season: number): Promise<Record<string, Team[]>> => {
  return fetch<Record<string, Team[]>>(
    `${KEY_PREFIX}:teams:${season}`,
    async () => {
      const allTeams = await cfbdClient.getTeams({ classification: 'fbs' });
      const grouped: Record<string, Team[]> = {};
      for (const team of allTeams) {
        const confName = team.conference ?? '';
        const abbr = CFBD_CONFERENCE_NAME_TO_ABBR[confName];
        if (!abbr) continue;
        if (!grouped[abbr]) grouped[abbr] = [];
        grouped[abbr].push(team);
      }
      return grouped;
    },
    () => getSeasonAwareTtl(season)
  );
};

export const getGames = async (params: {
  year: number;
  conference: string;
  seasonType: string;
  week?: number;
}) => {
  const weekKey = params.week !== null && params.week !== undefined ? String(params.week) : 'all';
  const key = `${KEY_PREFIX}:games:${params.conference}:${params.year}:${params.seasonType}:${weekKey}`;

  const games = await fetch(
    key,
    () => cfbdClient.getGames(params),
    (fresh) => getGamesCacheTtl(fresh)
  );

  const ttlSeconds = getGamesCacheTtl(games);
  if (ttlSeconds !== undefined) await shortenRedisExpiry(key, ttlSeconds);

  return games;
};

export const getScoreboard = (conference: string) =>
  fetch(
    `${KEY_PREFIX}:scoreboard:${conference}`,
    () => getScoreboardFromCfbd(conference),
    SCOREBOARD_TTL_SECONDS
  );

export const getRankings = (params: { year: number; week?: number; seasonType?: string }) => {
  const weekKey =
    params.week !== null && params.week !== undefined ? String(params.week) : 'latest';
  const seasonType = params.seasonType ?? 'regular';
  return fetch(
    `${KEY_PREFIX}:rankings:${params.year}:${weekKey}:${seasonType}`,
    () => cfbdClient.getRankings(params),
    () => getSeasonAwareTtl(params.year, 'sunday')
  );
};

export const getSp = (params: { year: number; team?: string }) => {
  const teamKey = params.team ?? 'all';
  return fetch(
    `${KEY_PREFIX}:sp:${params.year}:${teamKey}`,
    () => cfbdClient.getSp(params),
    () => getSeasonAwareTtl(params.year)
  );
};

export const getFpi = (params: { year: number; team?: string }) => {
  const teamKey = params.team ?? 'all';
  return fetch(
    `${KEY_PREFIX}:fpi:${params.year}:${teamKey}`,
    () => cfbdClient.getFpi(params),
    () => getSeasonAwareTtl(params.year)
  );
};
