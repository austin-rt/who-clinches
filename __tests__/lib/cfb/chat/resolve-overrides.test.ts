import { getGames, getTeams } from '@/lib/cfb/cfbd-cached';
import { resolveOverrides } from '@/lib/cfb/chat/resolve-overrides';
import { createTeamMatcher } from '@/lib/cfb/helpers/fuzzy-team-matcher';
import { getTeamMatcher } from '@/lib/cfb/helpers/team-index';

jest.mock('@/lib/cfb/cfbd-cached', () => ({ getGames: jest.fn(), getTeams: jest.fn() }));

jest.mock('@/lib/cfb/helpers/get-default-season-cfbd', () => ({
  getDefaultSeasonFromCfbd: jest.fn().mockResolvedValue(2026),
}));

jest.mock('@/lib/cfb/helpers/team-index', () => ({ getTeamMatcher: jest.fn() }));

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

const team = (id: number, school: string) => ({
  id,
  school,
  mascot: null,
  abbreviation: school.slice(0, 4).toUpperCase(),
  alternateNames: [],
  conference: 'Mid-American',
});

describe('resolveOverrides', () => {
  it('says the games could not be loaded when CFBD refuses them', async () => {
    jest
      .mocked(getTeamMatcher)
      .mockResolvedValue(createTeamMatcher([team(1, 'Buffalo'), team(2, 'Toledo')]));
    jest.mocked(getTeams).mockResolvedValue({});
    jest.mocked(getGames).mockRejectedValue(new Error('CFBD answered 429'));

    const { unresolvable } = await resolveOverrides([
      { home_team: 'Buffalo', away_team: 'Toledo', winner: 'Toledo' },
    ]);

    expect(unresolvable.map((u) => u.reason)).toEqual(['The MAC games could not be loaded']);
  });
});
