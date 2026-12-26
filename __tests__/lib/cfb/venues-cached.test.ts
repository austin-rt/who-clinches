import { clearVenueMemo, getVenueMap } from '@/lib/cfb/venues-cached';
import { getVenuesFromCfbd } from '@/lib/cfb/cfbd-rest-client';

jest.mock('@/lib/cfb/cfbd-rest-client', () => ({ getVenuesFromCfbd: jest.fn() }));

jest.mock('@/lib/redis', () => ({
  fetch: jest.fn((_key: string, fetcher: () => Promise<unknown>) => fetcher()),
  persistRedisKey: jest.fn(),
}));

const mockGetVenues = getVenuesFromCfbd as jest.MockedFunction<typeof getVenuesFromCfbd>;
const venue = { id: 7, name: 'Glass Bowl', city: 'Toledo', state: 'OH', timezone: null };

describe('getVenueMap', () => {
  beforeEach(() => {
    clearVenueMemo();
    mockGetVenues.mockReset();
  });

  it('answers without venues when the request fails, and asks again on the next call', async () => {
    mockGetVenues
      .mockRejectedValueOnce(new Error('CFBD answered 429'))
      .mockResolvedValueOnce([venue]);

    await expect(getVenueMap()).resolves.toEqual(new Map());
    await expect(getVenueMap()).resolves.toEqual(new Map([[7, venue]]));
  });
});
