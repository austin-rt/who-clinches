import { getSeasonByDate } from '@/lib/utils/getSeasonByDate';

describe('the season by the date alone', () => {
  afterEach(() => jest.useRealTimers());

  it.each([
    ['2027-02-28T12:00:00', 2026],
    ['2027-03-01T12:00:00', 2027],
  ])('on %s is %i', (now, season) => {
    jest.useFakeTimers({ now: new Date(now) });

    expect(getSeasonByDate()).toBe(season);
  });
});
