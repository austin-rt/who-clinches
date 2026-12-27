import { identifyTeam } from '@/lib/cfb/chat/identify-team';
import { createTeamMatcher } from '@/lib/cfb/helpers/fuzzy-team-matcher';

const team = (id: number, school: string, conference: string, mascot: string) => ({
  id,
  school,
  conference,
  mascot,
  abbreviation: `T${id}`,
  alternateNames: [],
});

const matcher = createTeamMatcher([
  team(1, 'Auburn', 'SEC', 'Tigers'),
  team(2, 'LSU', 'SEC', 'Tigers'),
  team(3, 'Clemson', 'ACC', 'Tigers'),
  team(4, 'Michigan', 'Big Ten', 'Wolverines'),
]);

const identify = (query: string, conference: string) => {
  const found = identifyTeam(matcher, query, (t) => t.conference === conference);
  return typeof found === 'string' ? found : found.school;
};

describe('identifyTeam', () => {
  it.each([
    ['the likely team of those that share a nickname', 'Tigers', 'ACC', 'Clemson'],
    ['a team named in full from elsewhere', 'LSU Tigers', 'ACC', 'LSU'],
    ['a misspelled team', 'Michign', 'SEC', 'Michigan'],
    [
      'nobody when two are likely',
      'Tigers',
      'SEC',
      '"Tigers" could be Auburn or LSU. Ask the user which one they mean.',
    ],
    [
      'nobody when none of several is likely',
      'Tigers',
      'Big 12',
      '"Tigers" could be Auburn or LSU or Clemson. Ask the user which one they mean.',
    ],
    ['nobody for a word no team has', 'xyzzyplugh', 'SEC', 'Could not identify team "xyzzyplugh"'],
  ])('takes %s', (_name, query, conference, expected) => {
    expect(identify(query, conference)).toBe(expected);
  });
});
