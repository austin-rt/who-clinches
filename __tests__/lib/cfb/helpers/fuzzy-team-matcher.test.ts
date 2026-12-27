import { createTeamMatcher, type TeamIndexEntry } from '@/lib/cfb/helpers/fuzzy-team-matcher';

const TEAMS: TeamIndexEntry[] = [
  {
    id: 1,
    school: 'Alabama',
    mascot: 'Crimson Tide',
    abbreviation: 'ALA',
    alternateNames: ['ALA', 'Alabama', 'Crimson'],
    conference: 'SEC',
  },
  {
    id: 7,
    school: 'Oklahoma',
    mascot: 'Sooners',
    abbreviation: 'OU',
    alternateNames: [],
    conference: 'SEC',
  },
  {
    id: 2,
    school: 'Ohio State',
    mascot: 'Buckeyes',
    abbreviation: 'OSU',
    alternateNames: ['OSU', 'Ohio State'],
    conference: 'Big Ten',
  },
  {
    id: 3,
    school: 'Ole Miss',
    mascot: 'Rebels',
    abbreviation: 'MISS',
    alternateNames: ['MISS', 'Ole Miss'],
    conference: 'SEC',
  },
  {
    id: 4,
    school: 'Texas',
    mascot: 'Longhorns',
    abbreviation: 'TEX',
    alternateNames: ['TEX', 'Texas'],
    conference: 'SEC',
  },
  {
    id: 5,
    school: 'Tennessee',
    mascot: 'Volunteers',
    abbreviation: 'TENN',
    alternateNames: ['TENN', 'Tennessee'],
    conference: 'SEC',
  },
  {
    id: 6,
    school: 'Texas A&M',
    mascot: 'Aggies',
    abbreviation: 'TAMU',
    alternateNames: ['TAMU', 'Texas A&M'],
    conference: 'SEC',
  },
];

describe('createTeamMatcher', () => {
  const matcher = createTeamMatcher(TEAMS);

  it('finds every team written out, each name once', () => {
    const named = matcher.findNamedTeams('Did Texas A&M or the Buckeyes beat Texas?');
    expect(named.map(({ name, teams }) => [name, teams.map((t) => t.school)])).toEqual([
      ['Texas A&M', ['Texas A&M']],
      ['Buckeyes', ['Ohio State']],
      ['Texas', ['Texas']],
    ]);
  });

  it('does not find a school inside the longer name of another', () => {
    const named = matcher.findNamedTeams('Did Texas A&M win?');
    expect(named.map(({ name }) => name)).toEqual(['Texas A&M']);
  });

  it('finds every team that shares a nickname', () => {
    const [auburn, lsu] = ['Auburn', 'LSU'].map((school) => ({
      ...TEAMS[0],
      school,
      mascot: 'Tigers',
      alternateNames: [],
    }));
    expect(createTeamMatcher([auburn, lsu]).findNamedTeams('Did the Tigers win?')).toEqual([
      { name: 'Tigers', teams: [auburn, lsu] },
    ]);
  });

  it.each([
    ['the one team that has both names', 'Georgia Bulldogs', ['Georgia']],
    ['every team that has the only name', 'the Bulldogs', ['Georgia', 'Fresno State']],
    [
      'the teams of the longer name when none has both',
      'Bulldogs at Texas',
      ['Georgia', 'Fresno State'],
    ],
    ['no team for no name', 'anybody', []],
  ])('takes %s', (_name, query, schools) => {
    const bulldogs = ['Georgia', 'Fresno State'].map((school) => ({
      ...TEAMS[0],
      school,
      mascot: 'Bulldogs',
      alternateNames: [],
    }));
    const found = createTeamMatcher([...bulldogs, ...TEAMS]).findCandidates(query);
    expect(found.map((team) => team.school)).toEqual(schools);
  });

  it('gives a name to the school that has it as its own', () => {
    const miami = { ...TEAMS[0], id: 7, school: 'Miami', alternateNames: [] };
    const miamiOhio = { ...TEAMS[0], id: 8, school: 'Miami (OH)', alternateNames: ['Miami'] };
    expect(createTeamMatcher([miamiOhio, miami]).findNamedTeams('Did Miami win?')).toEqual([
      { name: 'Miami', teams: [miami] },
    ]);
  });

  it('does not take a short abbreviation for a word in lower case', () => {
    expect(matcher.findNamedTeams('did they miss the bowl?')).toEqual([]);
  });

  it.each([
    ['a letter left out', 'What if Alabma loses?', ['Alabama']],
    ['two letters swapped', 'How is alabmaa doing?', ['Alabama']],
    ['two letters wrong in a school', 'What if Oklohama loses?', ['Oklahoma']],
    ['no nickname with two letters wrong', 'Did the Volanteirs win?', []],
    ['the longer of two schools it is close to', 'Can Texs A&M win?', ['Texas A&M']],
    ['two misspelled teams', 'Tenesee or ohoi state?', ['Ohio State', 'Tennessee']],
    ['no school two letters off in more words', 'Can okla hom win?', []],
    ['a name of several words', 'Can ohio stat win?', ['Ohio State']],
    ['no short name', 'What if Texs loses?', []],
    ['no name that starts with another letter', 'Did the Tuckeyes win?', []],
    ['no word of a plain question', 'Who has the hardest path to the title?', []],
    ['no short name with two letters wrong', 'Did the Buckoyos win?', []],
    ['no other name a school goes by', 'Did the Crimsons win?', []],
    ['no word that is close to a name', 'Can they clinch sooner?', []],
  ])('finds a misspelled team: %s', (_name, question, schools) => {
    const found = matcher.findMisspelledTeams(question).flatMap(({ teams }) => teams);
    expect(found.map((team) => team.school)).toEqual(schools);
  });
});
