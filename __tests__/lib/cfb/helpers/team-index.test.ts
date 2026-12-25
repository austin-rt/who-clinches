import { getTeamsFromCfbd } from '@/lib/cfb/cfbd-rest-client';
import { loadTeamIndex } from '@/lib/cfb/helpers/team-index';
import { createMockTeam } from '../../../mocks/cfbd-rest-client';

jest.mock('@/lib/cfb/cfbd-rest-client', () => ({ getTeamsFromCfbd: jest.fn() }));

const mockGetTeams = getTeamsFromCfbd as jest.MockedFunction<typeof getTeamsFromCfbd>;

describe('loadTeamIndex', () => {
  it('answers no teams when the request fails, and asks again on the next call', async () => {
    mockGetTeams
      .mockRejectedValueOnce(new Error('CFBD answered 429'))
      .mockResolvedValueOnce([createMockTeam()]);

    await expect(loadTeamIndex()).resolves.toEqual([]);

    const index = await loadTeamIndex();
    expect(index.map((team) => team.school)).toEqual(['Alabama']);
  });
});
