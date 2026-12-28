import { getCalendar } from '../calendar-cached';
import { logError } from '../../errorLogger';
import { getFixtureYear } from './fixture-year';
import { readRedisValue, storeRedisValue } from '../../redis';

const LAST_SEASON_KEY = 'cfbd:cfb:default-season';

let lastSeason: number | null = null;
let storedSeason: number | null = null;

export const getDefaultSeasonFromCfbd = async (): Promise<number> => {
  if (process.env.FIXTURE_YEAR) {
    const fixtureYear = await getFixtureYear();
    if (fixtureYear !== null) return fixtureYear;
  }

  const currentYear = new Date().getFullYear();

  try {
    const calendar = await getCalendar(currentYear);
    const season = calendar && calendar.length > 0 ? currentYear : currentYear - 1;
    lastSeason = season;
    if (season !== storedSeason && (await storeRedisValue(LAST_SEASON_KEY, season))) {
      storedSeason = season;
    }
    return season;
  } catch (error) {
    await logError(error, { action: 'get-default-season' });
    if (lastSeason !== null) return lastSeason;
    const season = await readRedisValue<number>(LAST_SEASON_KEY);
    if (season === null) throw error;
    lastSeason = season;
    storedSeason = season;
    return season;
  }
};
