import { createTeamMatcher } from '@/lib/cfb/helpers/fuzzy-team-matcher';
import { findPresetScenario, pickLeague } from '@/lib/chat/pick-league';

describe('findPresetScenario', () => {
  it.each([
    [
      'What if the home team had won every game this season?',
      { scenario: 'home_wins', scope: 'season' },
    ],
    ['What if all home teams win?', { scenario: 'home_wins', scope: 'season' }],
    ['What if every road team pulls the upset?', { scenario: 'away_wins', scope: 'season' }],
    ['What if every SEC result so far had gone the other way?', { scenario: 'flip_results' }],
    ['What if we flip every result so far?', { scenario: 'flip_results' }],
    ['What if there are no upsets all season?', { scenario: 'favorites_win' }],
    ['What if there are no upsets the rest of the way?', { scenario: 'favorites_win' }],
    ['What if the home team Alabama loses?', null],
    ['What if every game left is a coin flip?', null],
    ['What if all home teams lose?', { scenario: 'away_wins', scope: 'season' }],
    ['What if every road team loses?', { scenario: 'home_wins', scope: 'season' }],
    ['What if the home teams had all lost?', { scenario: 'away_wins', scope: 'season' }],
    [
      'What if all home teams win, does Alabama lose the SEC?',
      { scenario: 'home_wins', scope: 'season' },
    ],
    ['What if all home teams win after Georgia lost?', { scenario: 'home_wins', scope: 'season' }],
    ['What if the home teams all lose?', { scenario: 'away_wins', scope: 'season' }],
    ['What if all of the home teams lose?', { scenario: 'away_wins', scope: 'season' }],
    ['What if all home teams in the SEC lose?', { scenario: 'away_wins', scope: 'season' }],
    ['What if all the home teams never lose?', { scenario: 'home_wins', scope: 'season' }],
    ['What if all the road teams do not lose?', { scenario: 'away_wins', scope: 'season' }],
    ['What if all the home teams in week 3 lose?', { scenario: 'away_wins', week: 3 }],
    [
      'What if all home teams win and then Georgia lost?',
      { scenario: 'home_wins', scope: 'season' },
    ],
    ['What if all home teams win this week?', { scenario: 'home_wins', scope: 'next_week' }],
    ['What if the home team wins every game left?', { scenario: 'home_wins', scope: 'games_left' }],
    ['What if all road teams win in week 17?', { scenario: 'away_wins', week: 17 }],
    ['What if all home teams won last week?', null],
    ['What if all home teams win today?', null],
    ['What if all home teams win out?', { scenario: 'home_wins', scope: 'games_left' }],
    ['What if every road team wins from here?', { scenario: 'away_wins', scope: 'games_left' }],
    ['What if all home teams win going forward?', { scenario: 'home_wins', scope: 'games_left' }],
    ['What if we flip every result this week?', null],
    ['What if every home team wins and every road team loses?', null],
  ])('reads %s', (message, expected) => {
    expect(findPresetScenario(message)).toEqual(expected);
  });
});

const makeTeam = (
  id: number,
  school: string,
  conference: string,
  mascot: string,
  alternateNames: string[] = []
) => ({ id, school, conference, mascot, alternateNames, abbreviation: `T${id}` });

const matcher = createTeamMatcher([
  makeTeam(1, 'Alabama', 'SEC', 'Crimson Tide', ['ALA']),
  makeTeam(2, 'Auburn', 'SEC', 'Tigers'),
  makeTeam(3, 'LSU', 'SEC', 'Tigers'),
  makeTeam(4, 'Clemson', 'ACC', 'Tigers'),
  makeTeam(5, 'Louisville', 'ACC', 'Cardinals'),
  makeTeam(6, 'Ohio', 'Mid-American', 'Bobcats'),
  makeTeam(7, 'Ohio State', 'Big Ten', 'Buckeyes'),
  makeTeam(8, 'Michigan', 'Big Ten', 'Wolverines'),
  makeTeam(9, 'Oklahoma State', 'Big 12', 'Cowboys'),
  makeTeam(10, 'Houston', 'Big 12', 'Cougars'),
  makeTeam(11, 'Kansas', 'Big 12', 'Jayhawks'),
  makeTeam(12, 'Southern Miss', 'Sun Belt', 'Golden Eagles'),
  makeTeam(13, 'Massachusetts', 'Mid-American', 'Minutemen', ['UMass', 'Massachusetts']),
  makeTeam(14, 'Arizona', 'Big 12', 'Wildcats'),
  makeTeam(15, 'Arizona State', 'Big 12', 'Sun Devils'),
  makeTeam(16, 'NC State', 'ACC', 'Wolfpack', ['Pack']),
  makeTeam(17, 'Iowa', 'Big Ten', 'Hawkeyes', ['Hawks', 'IOWA']),
  makeTeam(18, 'Buffalo', 'Mid-American', 'Bulls', ['BUF']),
  makeTeam(19, 'Miami', 'ACC', 'Hurricanes', ['MIA']),
  makeTeam(20, 'Pittsburgh', 'ACC', 'Panthers'),
  makeTeam(21, 'Charlotte', 'American Athletic', '49ers'),
]);

const pick = (message: string, page?: string, earlier: string[] = []) => {
  const { conf, wantsNfl } = pickLeague(message, earlier, page, matcher);
  return [conf, wantsNfl];
};
const pickTeams = (message: string, page?: string, earlier: string[] = []) => {
  const { teams, couldBe } = pickLeague(message, earlier, page, matcher);
  return [teams.map((t) => t.school), couldBe];
};

describe('pickLeague', () => {
  it.each([
    ['the page when nothing is named', 'Who leads?', 'mac', 'mac'],
    ['no league at all from the home page', 'Who leads?', undefined, null],
    ['the conference named, over the page', 'Who won the Big 12?', 'sec', 'big12'],
    ['the conference named, over a team', 'Did Alabama play a Big 12 team?', 'sec', 'big12'],
    ['the conference of a team from elsewhere', 'What if Ohio State loses?', 'sec', 'b1g'],
    ['the page when one of two teams is in it', 'Can Alabama catch Ohio State?', 'sec', 'sec'],
    ['the college team on the NFL page', 'What if Michigan loses?', 'NFL', 'b1g'],
    ['a team whose name is misspelled', 'What if Massachusets loses?', 'sec', 'mac'],
    ['a college nickname the page has', 'What if the Cowboys win out?', 'big12', 'big12'],
    ['a school with an NFL nickname', 'What if the Louisville Cardinals win?', 'sec', 'acc'],
    ['a nickname inside a longer one', 'Did the Golden Eagles win?', undefined, 'sunbelt'],
    ['a school that starts with an NFL city', 'What if Arizona State loses?', 'NFL', 'big12'],
    ['a school in an NFL city, with its mascot', 'Did the Miami Hurricanes win?', 'NFL', 'acc'],
    ['a school in an NFL city, off the NFL page', 'What if Buffalo loses?', 'sec', 'mac'],
    ['a short nickname the page has', 'Did the Pack win?', 'acc', 'acc'],
    ['a nickname the conference it names has', 'Can the Cowboys win the Big 12?', 'sec', 'big12'],
    ['a team playing in an NFL city', 'Did Alabama win in Dallas?', 'mac', 'sec'],
    ['the page for a game in an NFL city', 'Who won in Dallas?', 'mac', 'mac'],
    ['a team playing at an NFL city', 'Did Alabama win at Dallas?', 'mac', 'sec'],
    ['a team beside an NFL city', 'Is the Dallas game the next one for Alabama?', 'mac', 'sec'],
    ['a school beside its nickname', 'Did Louisville win? Go Cardinals', 'sec', 'acc'],
    ['a school that shares both names', 'Did the Pittsburgh Panthers win?', 'sec', 'acc'],
  ])('takes %s', (_name, message, page, conf) => {
    expect(pick(message, page)).toEqual([conf, false]);
  });

  it.each([
    ['its own words', 'Who leads the AFC?', 'sec'],
    ['a misspelled city on its page', 'What if Huston loses?', 'NFL'],
    ['a team nobody in college shares', 'Did the Bills clinch?', 'sec'],
    ['a shared nickname on another page', 'What if the Cowboys win out?', 'sec'],
    ['a full name on the page of its nickname', 'Did the Arizona Cardinals win?', 'acc'],
    ['a city that is also a school, with a team', 'Did the Houston Texans win?', 'big12'],
    ['a city that is also a school, on its page', 'What if Houston loses?', 'NFL'],
    ['a city that starts like a school', 'Can Kansas City get the 1 seed?', 'NFL'],
    ['its page when nothing is named', 'Who has the 1 seed?', 'NFL'],
    ['a short nickname on its page', 'Can the Pack get a wild card?', 'NFL'],
    ['a short nickname in lower case on its page', 'can the pack get in?', 'NFL'],
    ['a short nickname in lower case on another page', 'did the pack win?', 'sec'],
    ['a short nickname with no "the" on its page', 'Go Pack go', 'NFL'],
    ['a nickname only fans use, on its page', 'What if the Hawks lose?', 'NFL'],
    ['an abbreviation a school shares, on its page', 'What if BUF loses?', 'NFL'],
    ['an abbreviation that is also a word, in capitals', 'What if DEN wins out?', 'sec'],
    ['a city that starts like a school, elsewhere', 'What if Kansas City loses?', 'sec'],
    ['a city with no school, elsewhere', 'What if Green Bay loses?', 'sec'],
    ['a shared city playing an NFL team', 'What if Miami beats the Bills?', 'acc'],
  ])('takes the NFL for %s', (_name, message, page) => {
    expect(pick(message, page)).toEqual([null, true]);
  });

  it('takes both leagues when both are named', () => {
    expect(pick('Who is better, the Bills or Alabama?', 'mac')).toEqual(['sec', true]);
  });

  it.each([
    ['the team named by its school', 'How are the LSU Tigers doing?', undefined, ['LSU'], []],
    [
      'nobody for a nickname three share',
      'How are the Tigers doing?',
      undefined,
      [],
      ['Auburn (SEC)', 'LSU (SEC)', 'Clemson (ACC)'],
    ],
    ['the one on the page', 'Did the Tigers win?', 'acc', ['Clemson'], []],
    ['nobody for two on the page', 'Did the Tigers win?', 'sec', [], ['Auburn (SEC)', 'LSU (SEC)']],
    ['no team when none is named', 'Who leads?', 'sec', [], []],
    [
      'only the one that is clear of two',
      'What if the Tigers beat Alabama?',
      'sec',
      ['Alabama'],
      ['Auburn (SEC)', 'LSU (SEC)'],
    ],
    [
      'the team on the page before the other',
      'What if Alabama beats the Cowboys?',
      'big12',
      ['Oklahoma State', 'Alabama'],
      [],
    ],
    [
      'nobody when the page and the opponent each have one',
      'What if Louisville beats the Tigers?',
      'sec',
      ['Louisville'],
      ['Auburn (SEC)', 'LSU (SEC)', 'Clemson (ACC)'],
    ],
    ['the one in the conference it names', 'Can the Tigers win the ACC?', 'sec', ['Clemson'], []],
    [
      'those on the page when the conference it names has none',
      'Did the Tigers play a Big 12 team?',
      'sec',
      [],
      ['Auburn (SEC)', 'LSU (SEC)'],
    ],
    [
      'nobody for a city with two NFL teams',
      'What if New York loses?',
      'NFL',
      [],
      ['New York Giants', 'New York Jets'],
    ],
    [
      'nobody for the best a city can do',
      'What is the best LA can do?',
      'NFL',
      [],
      ['Los Angeles Rams', 'Los Angeles Chargers'],
    ],
    [
      'nobody for that city in short',
      'Is LA in? Can LA win?',
      'NFL',
      [],
      ['Los Angeles Rams', 'Los Angeles Chargers'],
    ],
    ['the NFL team named beside its city', 'Can New York win? Go Jets', 'NFL', [], []],
    ['no NFL team for a city it is played in', 'Who won in New York?', 'NFL', [], []],
    ['nobody to ask about for a city with one NFL team', 'What if Dallas loses?', 'NFL', [], []],
    ['nobody to ask about for both teams of a city', 'Which LA team is better?', 'NFL', [], []],
    ['nobody to ask about for the best of a city', 'Who is the best LA team?', 'NFL', [], []],
    ['nobody to ask about for any team of a city', 'Is any New York team in?', 'NFL', [], []],
    ['nobody to ask about for a team of a city', 'Is a New York team in?', 'NFL', [], []],
    ['nobody to ask about for the teams of a city', 'Are the New York teams in?', 'NFL', [], []],
    ['no NFL team for a school that starts with LA', 'What if LA Tech wins?', 'cusa', [], []],
    [
      'the one that shares a conference with its opponent',
      'Can Louisville beat the Tigers?',
      'mac',
      ['Louisville', 'Clemson'],
      [],
    ],
    ['no school inside an NFL city', 'Who won at Kansas City?', 'sec', [], []],
    ['a misspelled team', 'Did Clemsen win the SEC?', undefined, ['Clemson'], []],
    ['a misspelled school whole', 'What if Ohio Sate loses?', undefined, ['Ohio State'], []],
    ['no school for the title game city', 'Who is going to Charlotte?', 'acc', [], []],
    ['a school in that city', 'How is Charlotte doing?', 'acc', ['Charlotte'], []],
  ])('names %s', (_name, message, page, teams, couldBe) => {
    expect(pickTeams(message, page)).toEqual([teams, couldBe]);
  });

  it.each([
    ['the league of the question before', ['Who leads the SEC?'], ['sec', false]],
    ['the NFL when that came last', ['Who leads the SEC?', 'Did the Bills win?'], [null, true]],
    ['no league when none was named', ['Thanks'], [null, false]],
  ])('keeps, on the home page, %s', (_name, earlier, expected) => {
    expect(pick('Who is eliminated?', undefined, earlier)).toEqual(expected);
  });

  it.each([
    ['not the team before', 'Who is eliminated?', ['How is Michigan?'], [[], []]],
    [
      'the doubt in the question itself',
      'Did the Tigers win?',
      ['How is Michigan?'],
      [[], ['Auburn (SEC)', 'LSU (SEC)', 'Clemson (ACC)']],
    ],
    ['no doubt from before', 'Who is eliminated?', ['Did the Tigers win?'], [[], []]],
    ['the team before for "they"', 'Are they in?', ['How is Michigan?'], [['Michigan'], []]],
  ])('takes, on the home page, %s', (_name, message, earlier, expected) => {
    expect(pickTeams(message, undefined, earlier)).toEqual(expected);
  });

  it.each([
    ['going to', 'Who is going to Dallas?'],
    ['trip to', 'Who earns a trip to Dallas?'],
    ['path to', 'Who has the easiest path to Dallas?'],
    ['headed for', 'Who is headed for Dallas?'],
    ['makes', 'Who makes Dallas?'],
    ['at, with no other team', 'Who won at Dallas?'],
  ])('reads a city as a place after "%s"', (_name, message) => {
    expect(pick(message, 'sec')).toEqual(['sec', false]);
  });

  it.each([
    ['to, after losing', 'Who would lose to Dallas?', 'sec'],
    ['at, with another team', 'What if Houston wins at Dallas?', 'sec'],
    ['at, on the home page', 'Who won at Dallas?', undefined],
    ['what makes', 'What makes Dallas good?', 'sec'],
  ])('reads a city as a team after "%s"', (_name, message, page) => {
    expect(pick(message, page)).toEqual([null, true]);
  });

  it('takes the page for a nickname that several teams share', () => {
    expect(pick('Did the Tigers win?', 'mac')).toEqual(['mac', false]);
  });

  it.each([
    ['the last team named', ['How is Michigan?', 'Did the Bills win?', 'Thanks'], [null, true]],
    ['the page when none was', ['Thanks'], ['sec', false]],
  ])('reads "they" as %s', (_name, earlier, expected) => {
    expect(pick('What if they lose?', 'sec', earlier)).toEqual(expected);
  });

  it.each([
    'Who leads?',
    'Which teams control their own destiny?',
    'Has anyone clinched their division?',
    'Which teams are in if they win out?',
    'Which teams are eliminated if they lose?',
    'Which teams need help if they win out?',
    'Which teams must win this week and are out if they lose?',
  ])('leaves earlier questions out for "%s"', (message) => {
    expect(pick(message, 'sec', ['How is Michigan?'])).toEqual(['sec', false]);
  });

  it.each([
    'Who can catch them?',
    'Which teams do they still play?',
    'Who is their next opponent?',
    'Who gets in if they lose?',
    'Which other teams get in if they lose?',
    'Which teams need to lose if they win?',
    'Which teams have to lose if they win?',
    'Which teams must lose if they win?',
    'Which teams need to lose if they win out and finish 11-1?',
    'Which teams could they face if they win?',
    'Which teams can pass them if they lose?',
  ])('reads "%s" as being about the team before', (message) => {
    expect(pick(message, 'sec', ['How is Michigan?'])).toEqual(['b1g', false]);
  });

  it('stays on the NFL page for a team it names by its city', () => {
    expect(pick('If Houston wins, are they in?', 'NFL', ['How is Michigan?'])).toEqual([
      null,
      true,
    ]);
  });
});
