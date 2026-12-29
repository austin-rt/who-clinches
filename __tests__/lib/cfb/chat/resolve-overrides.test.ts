import { tryLoadConferenceData } from '@/lib/cfb/chat/context-assembly';
import { resolveOverrides } from '@/lib/cfb/chat/resolve-overrides';
import { createTeamMatcher } from '@/lib/cfb/helpers/fuzzy-team-matcher';
import { getTeamMatcher } from '@/lib/cfb/helpers/team-index';

jest.mock('@/lib/cfb/helpers/team-index', () => ({ getTeamMatcher: jest.fn() }));

jest.mock('@/lib/cfb/chat/context-assembly', () => ({
  ...jest.requireActual<typeof import('@/lib/cfb/chat/context-assembly')>(
    '@/lib/cfb/chat/context-assembly'
  ),
  tryLoadConferenceData: jest.fn(),
}));

const team = (id: number, school: string, conference: string, mascot: string) => ({
  id,
  school,
  mascot,
  abbreviation: `T${id}`,
  alternateNames: [],
  conference,
});

const resolve = (home_team: string, away_team: string, winner: string) =>
  resolveOverrides([{ home_team, away_team, winner }], 'sec');

describe('resolveOverrides', () => {
  beforeEach(() => {
    jest
      .mocked(getTeamMatcher)
      .mockResolvedValue(
        createTeamMatcher([
          team(1, 'Alabama', 'SEC', 'Crimson Tide'),
          team(2, 'Auburn', 'SEC', 'Tigers'),
          team(3, 'LSU', 'SEC', 'Tigers'),
          team(4, 'Fresno State', 'Mountain West', 'Bulldogs'),
          team(5, 'Georgia', 'SEC', 'Bulldogs'),
        ])
      );
    jest.mocked(tryLoadConferenceData).mockResolvedValue({
      games: [
        { _id: 'lsu', home: { teamId: '1' }, away: { teamId: '3' } },
        { _id: 'georgia', home: { teamId: '5' }, away: { teamId: '1' } },
      ],
    } as unknown as Awaited<ReturnType<typeof tryLoadConferenceData>>);
  });

  it.each([
    ['the winner by the nickname it shares', ['Alabama', 'LSU', 'Tigers'], ['lsu', '3']],
    [
      'a side by its nickname in the conference',
      ['Bulldogs', 'Alabama', 'Bulldogs'],
      ['georgia', '5'],
    ],
  ] as const)('reads %s', async (_name, [home, away, winner], [gameId, winnerTeamId]) => {
    const { resolved } = await resolve(home, away, winner);

    expect(resolved.get('sec')).toEqual([expect.objectContaining({ gameId, winnerTeamId })]);
  });

  it.each([
    ['home', ['Tigers', 'Alabama', 'Alabama']],
    ['away', ['Alabama', 'Tigers', 'Alabama']],
    ['winning', ['Alabama', 'Georgia', 'Tigers']],
  ] as const)('asks which %s team is meant', async (_name, [home, away, winner]) => {
    const { unresolvable } = await resolve(home, away, winner);

    expect(unresolvable.map((u) => u.reason)).toEqual([
      '"Tigers" could be Auburn or LSU. Ask the user which one they mean.',
    ]);
  });

  it('says the games could not be loaded when their source refuses them', async () => {
    jest.mocked(tryLoadConferenceData).mockResolvedValue(null);

    const { unresolvable } = await resolve('Alabama', 'LSU', 'LSU');

    expect(unresolvable.map((u) => u.reason)).toEqual(['The SEC games could not be loaded']);
  });

  it('scores a played game for the new winner the way the page does', async () => {
    jest.mocked(tryLoadConferenceData).mockResolvedValueOnce({
      games: [
        {
          _id: 'georgia',
          completed: true,
          home: { teamId: '5', score: 21 },
          away: { teamId: '1', score: 24 },
        },
      ],
    } as unknown as Awaited<ReturnType<typeof tryLoadConferenceData>>);

    const { resolved } = await resolve('Georgia', 'Alabama', 'Georgia');

    expect(resolved.get('sec')).toEqual([
      expect.objectContaining({ homeScore: 25, awayScore: 24 }),
    ]);
  });
});
