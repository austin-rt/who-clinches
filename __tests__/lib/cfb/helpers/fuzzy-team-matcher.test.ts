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

  it('finds a short school in lower case', () => {
    const lsu = { ...TEAMS[0], school: 'LSU', alternateNames: [] };
    expect(createTeamMatcher([lsu]).findNamedTeams('did lsu win?')).toEqual([
      { name: 'LSU', teams: [lsu] },
    ]);
  });

  it.each([
    ['a letter left out', 'What if Alabma loses?', 'What if Alabama loses?'],
    ['two letters swapped', 'How is alabmaa doing?', 'How is Alabama doing?'],
    ['two letters wrong in a school', 'What if Oklohama loses?', 'What if Oklahoma loses?'],
    ['the longer of two schools it is close to', 'Can Texs A&M win?', 'Can Texas A&M win?'],
    ['two misspelled teams', 'Tenesee or ohoi state?', 'Tennessee or Ohio State?'],
    ['a name of several words', 'Can ohio stae win?', 'Can Ohio State win?'],
    ['"St" after a name', 'Can ohio st. win?', 'Can ohio State win?'],
    ['initials with full stops', 'Did N.C. State win?', 'Did NC State win?'],
    ['the long name of NC State', 'Did North Carolina State win?', 'Did NC State win?'],
    ['a misspelled nickname', 'Did the Volunters win?', 'Did the Volunteers win?'],
  ])('corrects %s', (_name, question, corrected) => {
    expect(matcher.correctNames(question)).toBe(corrected);
  });

  it.each([
    ['a nickname with two letters wrong', 'Did the Volanteirs win?'],
    ['a school two letters off in more words', 'Can okla hom win?'],
    ['words two letters off a school of two', 'Do they make or miss the playoffs?'],
    ['a school of seven letters with two wrong', 'What if Alibema loses?'],
    ['a school with a word close to "State"', 'What are the Ohio stats?'],
    ['a short name', 'What if Texs loses?'],
    ['a name that starts with another letter', 'Did the Tuckeyes win?'],
    ['a plain question', 'Who has the hardest path to the title?'],
    ['a short name with two letters wrong', 'Did the Buckoyos win?'],
    ['another name a school goes by', 'Did the Crimsons win?'],
    ['a word that is close to a name', 'Can they clinch sooner?'],
  ])('leaves %s as it is', (_name, question) => {
    expect(matcher.correctNames(question)).toBe(question);
  });

  it('leaves a school that is close to another as it is', () => {
    const close = ['Northern', 'Northerm'].map((school) => ({ ...TEAMS[0], school }));
    expect(createTeamMatcher(close).correctNames('Did Northern win?')).toBe('Did Northern win?');
  });

  it('finds no shorter school inside a name written twice', () => {
    const ohio = { ...TEAMS[0], id: 8, school: 'Ohio', mascot: 'Bobcats', alternateNames: [] };
    const named = createTeamMatcher([...TEAMS, ohio]).findNamedTeams(
      'Did Ohio State win and can Ohio State clinch?'
    );
    expect(named.map(({ name }) => name)).toEqual(['Ohio State']);
  });

  it('leaves a nickname of two words that holds a misspelling of another', () => {
    const [tulsa, miami] = [
      ['Tulsa', 'Golden Hurricane'],
      ['Miami', 'Hurricanes'],
    ].map(([school, mascot], i) => ({
      ...TEAMS[0],
      id: 20 + i,
      school,
      mascot,
      alternateNames: [],
    }));
    const question = 'How are the Tulsa Golden Hurricane doing?';
    expect(createTeamMatcher([tulsa, miami]).correctNames(question)).toBe(question);
  });

  it('corrects a school of three words', () => {
    const sanDiego = { ...TEAMS[0], school: 'San Diego State' };
    expect(createTeamMatcher([sanDiego]).correctNames('Did San Deigo State win?')).toBe(
      'Did San Diego State win?'
    );
  });
});
