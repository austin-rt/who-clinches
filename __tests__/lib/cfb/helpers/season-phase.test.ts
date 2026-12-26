import { getCalendar } from '@/lib/cfb/calendar-cached';
import { getSeasonAwareTtl, UNKNOWN_SEASON_TTL_SECONDS } from '@/lib/cfb/helpers/season-phase';
import { createMockCalendarWeek } from '../../../mocks/cfbd-rest-client';

jest.mock('@/lib/cfb/calendar-cached', () => ({ getCalendar: jest.fn() }));

const mockGetCalendar = getCalendar as jest.MockedFunction<typeof getCalendar>;

describe('getSeasonAwareTtl', () => {
  beforeEach(() => {
    mockGetCalendar.mockReset();
  });

  it('stores data of a finished season for good', async () => {
    mockGetCalendar.mockResolvedValue([createMockCalendarWeek()]);

    await expect(getSeasonAwareTtl(2025)).resolves.toBeUndefined();
  });

  it('stores data for a short while when the calendar request fails', async () => {
    mockGetCalendar.mockRejectedValue(new Error('CFBD answered 429'));

    await expect(getSeasonAwareTtl(2025)).resolves.toBe(UNKNOWN_SEASON_TTL_SECONDS);
  });

  it('stores data for a short while when no calendar says whether the season ended', async () => {
    mockGetCalendar.mockResolvedValue([]);

    await expect(getSeasonAwareTtl(2025)).resolves.toBe(UNKNOWN_SEASON_TTL_SECONDS);
  });

  it('stores data for a short while when only the previous calendar request fails', async () => {
    mockGetCalendar.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('CFBD answered 429'));

    await expect(getSeasonAwareTtl(2025)).resolves.toBe(UNKNOWN_SEASON_TTL_SECONDS);
  });
});
