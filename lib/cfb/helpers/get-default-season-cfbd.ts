import { getCalendar } from '../calendar-cached';
import { logError } from '../../errorLogger';
import { getFixtureYear } from './fixture-year';
import { readRedisValue, storeRedisValue } from '../../redis';

const LAST_SEASON_KEY = 'cfbd:cfb:default-season';

let lastSeason: number | null = null;

export const getDefaultSeasonFromCfbd = async (): Promise<number> => {
  if (process.env.FIXTURE_YEAR) {
    const fixtureYear = await getFixtureYear();
    if (fixtureYear !== null) return fixtureYear;
  }

  const currentYear = new Date().getFullYear();

  try {
    const calendar = await getCalendar(currentYear);
    const season = calendar && calendar.length > 0 ? currentYear : currentYear - 1;
    if (season !== lastSeason) {
      await storeRedisValue(LAST_SEASON_KEY, season);
      lastSeason = season;
    }
    return season;
  } catch (error) {
    await logError(error, { action: 'get-default-season' });
    const season = lastSeason ?? (await readRedisValue<number>(LAST_SEASON_KEY));
    if (season === null) throw error;
    return season;
  }
};
