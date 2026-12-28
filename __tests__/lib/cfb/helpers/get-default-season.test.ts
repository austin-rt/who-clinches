import type { getCalendar } from '@/lib/cfb/calendar-cached';
import type { getFixtureYear } from '@/lib/cfb/helpers/fixture-year';
import { createMockCalendarWeek } from '@/__tests__/mocks/cfbd-rest-client';

jest.mock('@/lib/cfb/calendar-cached', () => ({
  getCalendar: jest.fn(),
}));

jest.mock('@/lib/cfb/helpers/fixture-year', () => ({
  getFixtureYear: jest.fn().mockResolvedValue(null),
  isFixtureDataSource: jest.fn().mockReturnValue(false),
}));

jest.mock('@/lib/errorLogger', () => ({
  logError: jest.fn(),
}));

const mockStored = new Map<string, unknown>();
const mockWrites = { fail: false };

jest.mock('@/lib/redis', () => ({
  storeRedisValue: (key: string, value: unknown) => {
    if (mockWrites.fail) return Promise.resolve(false);
    mockStored.set(key, value);
    return Promise.resolve(true);
  },
  readRedisValue: (key: string) => Promise.resolve(mockStored.get(key) ?? null),
}));

const newServer = async () => {
  jest.resetModules();
  const calendar = await import('@/lib/cfb/calendar-cached');
  const { getDefaultSeasonFromCfbd } = await import('@/lib/cfb/helpers/get-default-season-cfbd');
  return { getDefaultSeasonFromCfbd, mockGetCalendar: jest.mocked(calendar.getCalendar) };
};

const calendarOf2026 = [createMockCalendarWeek({ season: 2026, week: 1 })];

describe('getDefaultSeasonFromCfbd', () => {
  let getDefaultSeasonFromCfbd: () => Promise<number>;
  let mockGetCalendar: jest.MockedFunction<typeof getCalendar>;

  beforeEach(async () => {
    mockStored.clear();
    mockWrites.fail = false;
    delete process.env.FIXTURE_YEAR;
    ({ getDefaultSeasonFromCfbd, mockGetCalendar } = await newServer());
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('returns current year when CFBD has calendar data', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-06-15T12:00:00Z'));
    mockGetCalendar.mockResolvedValue(calendarOf2026);

    const result = await getDefaultSeasonFromCfbd();

    expect(result).toBe(2026);
    expect(mockGetCalendar).toHaveBeenCalledWith(2026);
  });

  it('returns previous year when CFBD has no calendar for current year', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-10T12:00:00Z'));
    mockGetCalendar.mockResolvedValue([]);

    const result = await getDefaultSeasonFromCfbd();

    expect(result).toBe(2025);
  });

  it('keeps the season it last gave when the calendar request fails', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-20T12:00:00Z'));
    mockGetCalendar.mockResolvedValueOnce(calendarOf2026);
    await getDefaultSeasonFromCfbd();
    mockStored.clear();
    mockGetCalendar.mockRejectedValue(new Error('API Error'));

    expect(await getDefaultSeasonFromCfbd()).toBe(2026);
  });

  it('gives a new server the season an earlier one stored when the request fails', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-20T12:00:00Z'));
    mockGetCalendar.mockResolvedValueOnce(calendarOf2026);
    await getDefaultSeasonFromCfbd();
    const server = await newServer();
    server.mockGetCalendar.mockRejectedValue(new Error('API Error'));

    expect(await server.getDefaultSeasonFromCfbd()).toBe(2026);
  });

  it('stores the season again after a write to Redis failed', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-20T12:00:00Z'));
    mockGetCalendar.mockResolvedValue(calendarOf2026);
    mockWrites.fail = true;
    await getDefaultSeasonFromCfbd();
    mockWrites.fail = false;

    await getDefaultSeasonFromCfbd();

    expect(mockStored.get('cfbd:cfb:default-season')).toBe(2026);
  });

  it('keeps a season it read from Redis for when Redis can no longer be read', async () => {
    mockStored.set('cfbd:cfb:default-season', 2026);
    mockGetCalendar.mockRejectedValue(new Error('API Error'));
    await getDefaultSeasonFromCfbd();
    mockStored.clear();

    expect(await getDefaultSeasonFromCfbd()).toBe(2026);
  });

  it('fails when the request fails and no season was ever stored', async () => {
    mockGetCalendar.mockRejectedValue(new Error('API Error'));

    await expect(getDefaultSeasonFromCfbd()).rejects.toThrow('API Error');
  });

  describe('fixture year branch', () => {
    let mockGetFixtureYear: jest.MockedFunction<typeof getFixtureYear>;

    beforeEach(async () => {
      const fixtureYear = await import('@/lib/cfb/helpers/fixture-year');
      mockGetFixtureYear = jest.mocked(fixtureYear.getFixtureYear);
    });

    afterEach(() => {
      delete process.env.FIXTURE_YEAR;
    });

    it('returns fixture year when FIXTURE_YEAR env var is set', async () => {
      process.env.FIXTURE_YEAR = '2024';
      mockGetFixtureYear.mockResolvedValue(2024);

      const result = await getDefaultSeasonFromCfbd();

      expect(result).toBe(2024);
      expect(mockGetCalendar).not.toHaveBeenCalled();
    });

    it('ignores fixture year when FIXTURE_YEAR env var is not set', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-06-15T12:00:00Z'));
      mockGetFixtureYear.mockResolvedValue(2024);
      mockGetCalendar.mockResolvedValue([createMockCalendarWeek({ season: 2026, week: 1 })]);

      const result = await getDefaultSeasonFromCfbd();

      expect(result).not.toBe(2024);
      expect(mockGetCalendar).toHaveBeenCalled();
    });
  });
});
