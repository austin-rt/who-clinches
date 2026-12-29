import type { Game, ScoreboardGame, Team, TeamFPI, TeamSP } from 'cfbd';
import { getFpi, getGames, getScoreboard, getSp, getTeams } from '@/lib/cfb/cfbd-cached';
import {
  formatConferenceContext,
  resolveConferenceFromMessage,
  tryLoadConferenceData,
} from '@/lib/cfb/chat/context-assembly';
import { createMockGame, createMockTeam } from '../../../mocks/cfbd-rest-client';

jest.mock('@/lib/cfb/cfbd-cached', () => ({
  getGames: jest.fn(),
  getTeams: jest.fn(),
  getRankings: jest.fn().mockResolvedValue([]),
  getSp: jest.fn().mockResolvedValue([]),
  getFpi: jest.fn().mockResolvedValue([]),
  getScoreboard: jest.fn().mockResolvedValue([]),
}));

jest.mock('@/lib/cfb/venues-cached', () => ({
  getVenueMap: jest.fn().mockResolvedValue(new Map()),
}));

jest.mock('@/lib/cfb/helpers/get-default-season-cfbd', () => ({
  getDefaultSeasonFromCfbd: jest.fn().mockResolvedValue(2025),
}));

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

const TEAMS = [
  createMockTeam(),
  createMockTeam({ id: 2335, school: 'Auburn', abbreviation: 'AUB' }),
  createMockTeam({ id: 61, school: 'Georgia', abbreviation: 'UGA' }),
];
const [ALABAMA, AUBURN, GEORGIA] = TEAMS;

const makeGame = (
  id: number,
  [away, awayPoints]: [typeof ALABAMA, number | null],
  [home, homePoints]: [typeof ALABAMA, number | null],
  rest: Partial<Game> = {}
): Game =>
  createMockGame({
    id,
    week: id,
    homeId: home.id,
    homeTeam: home.school,
    homePoints,
    awayId: away.id,
    awayTeam: away.school,
    awayPoints,
    completed: homePoints !== null,
    ...rest,
  });

const PLAYED = [
  makeGame(1, [ALABAMA, 24], [GEORGIA, 21]),
  makeGame(2, [AUBURN, 10], [ALABAMA, 20]),
  makeGame(3, [GEORGIA, 30], [AUBURN, 3]),
  makeGame(4, [createMockTeam({ id: 52, school: 'Florida State' }), 31], [ALABAMA, 17], {
    conferenceGame: false,
  }),
];

const describeSeason = async (games: Game[], askedIds: string[] = []): Promise<string> => {
  jest.mocked(getTeams).mockResolvedValue({ SEC: TEAMS });
  jest.mocked(getGames).mockResolvedValue(games);
  const data = await tryLoadConferenceData('sec');
  if (!data) throw new Error('The conference did not load');
  return formatConferenceContext(data, askedIds);
};

describe('formatConferenceContext', () => {
  it('gives a team its overall and conference records, last result and games left', async () => {
    expect(await describeSeason(PLAYED)).toContain(
      '\n1. Alabama: 2-1 overall, 2-0 in the conference. '
    );
  });

  it('starts with the place, records and games of a team the question names', async () => {
    const text = await describeSeason(PLAYED, [String(AUBURN.id)]);
    expect(
      text.startsWith(
        'Asked about Auburn: place 3 of 3 in the conference standings. 0-2 overall, 0-2 in the conference. Last game: lost to Georgia 30-3'
      )
    ).toBe(true);
  });

  it('counts a loss outside the conference as the last game', async () => {
    expect(await describeSeason(PLAYED)).toContain(
      'Last game: lost to Florida State 31-17 (week 4, at Alabama) on Saturday, September 6. No games left.'
    );
  });

  it('names the two teams the tiebreakers send to the championship game', async () => {
    expect(await describeSeason(PLAYED)).toContain(
      'The tiebreakers send Alabama and Georgia to the championship game, as of the games played.'
    );
  });

  it('names every team out of the championship game once its two teams are certain', async () => {
    expect(await describeSeason(PLAYED)).toContain(
      'these are eliminated from the conference title race: Auburn. No conference game is left'
    );
  });

  describe('with conference games left', () => {
    const later = { startDate: '2999-10-01T20:00:00Z' };
    const rematch = makeGame(7, [ALABAMA, null], [GEORGIA, null], later);

    it('names a team that two others are certain to finish ahead of', async () => {
      const win = makeGame(8, [GEORGIA, 21], [AUBURN, 0]);
      const season = [...PLAYED, win, makeGame(9, [ALABAMA, 21], [AUBURN, 0]), rematch];
      expect(await describeSeason(season)).toContain(
        'Eliminated from the conference title race for certain, on record: Auburn.'
      );
    });

    it('names nobody while the second place is open', async () => {
      const season = [...PLAYED, makeGame(7, [AUBURN, null], [GEORGIA, null], later)];
      expect(await describeSeason(season)).toContain(
        'Eliminated from the conference title race for certain, on record: nobody yet.'
      );
    });

    it('ranks the schedules left on conference games alone', async () => {
      expect(await describeSeason([...PLAYED, rematch])).toContain(
        'Easiest conference games left, easiest first: Alabama (opponents a combined 1-1), Georgia (opponents a combined 2-0).\n' +
          'Hardest conference games left, hardest first, which is the hardest path to the title: Georgia (opponents a combined 2-0), Alabama (opponents a combined 1-1).'
      );
    });
  });

  it('says a conference has no divisions, and who is first and last', async () => {
    expect(await describeSeason(PLAYED)).toContain(
      'The conference has no divisions. First in the standings: Alabama. Last in the standings: Auburn.'
    );
  });

  describe('with divisions', () => {
    let text: string;
    let data: Awaited<ReturnType<typeof tryLoadConferenceData>>;

    beforeEach(async () => {
      const [madison, state, troy, arkansas] = [
        { id: 1, school: 'James Madison', division: 'East' },
        { id: 2, school: 'Georgia State', division: 'East' },
        { id: 3, school: 'Troy', division: 'West' },
        { id: 4, school: 'Arkansas State', division: 'West' },
      ].map((team) => createMockTeam({ ...team, abbreviation: `T${team.id}` }));
      jest.mocked(getTeams).mockResolvedValue({ SBC: [madison, state, troy, arkansas] });
      jest
        .mocked(getGames)
        .mockResolvedValue([
          makeGame(1, [madison, 20], [state, 10]),
          makeGame(2, [state, 10], [madison, 20]),
          makeGame(3, [troy, 20], [arkansas, 10]),
          makeGame(4, [arkansas, null], [troy, null]),
        ]);

      data = await tryLoadConferenceData('sunbelt');
      text = formatConferenceContext(data!);
    });

    it('gives a team the question names its place in its division', () => {
      expect(formatConferenceContext(data!, ['2'])).toContain(
        'Asked about Georgia State: place 2 of 2 in the East division standings.'
      );
    });

    it('names a team out of its division, whatever the other division does', () => {
      expect(text).toContain('for certain, on record: Georgia State.');
    });

    it('does not say there are none', () => {
      expect(text).not.toContain('no divisions');
    });

    it('names no team last across divisions', () => {
      expect(text).not.toContain('Last in the standings');
    });
  });

  it('counts the race as over while only the championship game is left', async () => {
    const title = makeGame(15, [GEORGIA, null], [ALABAMA, null], { notes: 'SEC Championship' });
    expect(await describeSeason([...PLAYED, title])).toContain('The championship game is set, so');
  });

  describe('once the championship game is played', () => {
    const title = makeGame(15, [AUBURN, 28], [ALABAMA, 7], { notes: 'SEC Championship' });

    it('names the two teams that played it, not the two of the tiebreakers', async () => {
      const text = await describeSeason([...PLAYED, title]);
      expect([
        text.includes(
          'The championship game has been played, so the title race is over: Auburn beat Alabama 28-7 and won the title. The standings keep their order, with Alabama first. Every team except Auburn is eliminated from the conference title race and has no path to the title: Alabama, Georgia. No conference game is left and the title race is over, so no team, Auburn included, has an easy or a hard path or schedule remaining.'
        ),
        text.includes('The tiebreakers sen'),
      ]).toEqual([true, false]);
    });

    it('says the tiebreakers sent the two teams when they are the ones that played', async () => {
      const asRanked = makeGame(15, [GEORGIA, 28], [ALABAMA, 7], { notes: 'SEC Championship' });
      expect(await describeSeason([...PLAYED, asRanked])).toContain(
        'The tiebreakers sent Alabama and Georgia to the championship game.'
      );
    });

    it.each([
      ['a team other than the first wins it', [GEORGIA, 28], [ALABAMA, 7], true],
      ['the first team wins it', [GEORGIA, 7], [ALABAMA, 28], false],
    ] as const)('keeps the standings order when %s', async (_name, away, home, expected) => {
      const played = makeGame(15, [...away], [...home], { notes: 'SEC Championship' });
      expect(
        (await describeSeason([...PLAYED, played])).includes(
          'The standings keep their order, with Alabama first.'
        )
      ).toBe(expected);
    });

    it('says the title race is over while another conference game is left', async () => {
      const later = makeGame(16, [GEORGIA, null], [AUBURN, null], {
        startDate: '2999-12-12T20:00:00Z',
      });
      expect(await describeSeason([...PLAYED, title, later])).toMatch(
        /the title race is over: Auburn beat Alabama 28-7 and won the title\. The standings keep their order, with Alabama first\. Every team except Auburn is eliminated from the conference title race and has no path to the title: Alabama, Georgia\.\n/
      );
    });
  });

  it('counts the others out once the championship game is set, with a game left', async () => {
    const later = { startDate: '2999-12-12T20:00:00Z' };
    const title = makeGame(15, [AUBURN, null], [ALABAMA, null], {
      ...later,
      notes: 'SEC Championship',
    });
    const last = makeGame(16, [GEORGIA, null], [AUBURN, null], later);
    expect(await describeSeason([...PLAYED, title, last])).toContain(
      'The championship game is set, so these are eliminated from the conference title race: Georgia.\n'
    );
  });

  it('keeps the tiebreakers while a team of the championship game is not known', async () => {
    const winner = createMockTeam({ id: 900, school: 'South winner' });
    const unset = makeGame(15, [ALABAMA, null], [winner, null], {
      notes: 'SEC Championship',
      startDate: '2999-12-06T20:00:00Z',
    });
    expect(await describeSeason([...PLAYED, unset])).toContain(
      'The tiebreakers send Alabama and Georgia to the championship game'
    );
  });

  it('says nothing of the title race before the first conference game', async () => {
    const unplayed = makeGame(5, [ALABAMA, null], [AUBURN, null]);
    expect(await describeSeason([PLAYED[3], unplayed])).not.toContain('title race');
  });

  it('keeps the first place of a team that loses the championship game', async () => {
    const title = makeGame(15, [GEORGIA, 28], [ALABAMA, 7], { notes: 'SEC Championship' });
    const text = await describeSeason([...PLAYED, title]);
    expect([
      text.includes('First in the standings: Alabama.'),
      text.includes('Championship game: Georgia beat Alabama 28-7, final.'),
    ]).toEqual([true, true]);
  });

  it('says a championship game that is set has not been played', async () => {
    const title = makeGame(15, [GEORGIA, null], [ALABAMA, null], {
      notes: 'SEC Championship',
      startDate: '2999-12-06T20:00:00Z',
    });
    expect(await describeSeason([...PLAYED, title])).toContain(
      'Championship game: Georgia at Alabama, not played yet.'
    );
  });

  it('says a championship game that has kicked off is being played', async () => {
    const title = makeGame(15, [GEORGIA, null], [ALABAMA, null], {
      notes: 'SEC Championship',
      startDate: '2025-12-06T20:00:00Z',
    });
    expect(await describeSeason([...PLAYED, title])).toContain(
      'Championship game: Georgia at Alabama, being played now.'
    );
  });

  it('does not call the regular season played while its last game is being played', async () => {
    const text = await describeSeason([
      ...PLAYED,
      makeGame(5, [ALABAMA, null], [AUBURN, null], { startDate: '2025-10-01T20:00:00Z' }),
    ]);
    expect(text).toContain(
      'No regular season game is left to start, and the games being played now are the last.'
    );
  });

  it('lists only the next week that has games left', async () => {
    const later = { startDate: '2999-10-01T20:00:00Z' };
    const text = await describeSeason([
      ...PLAYED,
      makeGame(6, [ALABAMA, null], [AUBURN, null], later),
      makeGame(7, [AUBURN, null], [GEORGIA, null], later),
    ]);
    expect(text).toContain('Next games:\nWeek 6: Alabama at Auburn\n\n');
  });

  it('gives no result for a game that has kicked off', async () => {
    const text = await describeSeason([
      ...PLAYED,
      makeGame(5, [ALABAMA, null], [AUBURN, null], { startDate: '2025-10-01T20:00:00Z' }),
    ]);
    expect(text).toContain(
      'Being played now, not final:\nAlabama and Auburn have kicked off and the score is not in yet (week 5, at Auburn)'
    );
  });

  it('gives the score of a game being played from the live scoreboard', async () => {
    jest
      .mocked(getScoreboard)
      .mockResolvedValueOnce([
        { id: 5, status: 'in_progress', homeTeam: { points: 14 }, awayTeam: { points: 10 } },
      ] as ScoreboardGame[]);
    const text = await describeSeason([
      ...PLAYED,
      makeGame(5, [ALABAMA, null], [AUBURN, null], { startDate: '2025-10-01T20:00:00Z' }),
    ]);
    expect(text).toContain(
      'Being played now, not final:\nAuburn lead Alabama 14-10 and are still playing (week 5, at Auburn)'
    );
  });

  it.each(['Buffalo', 'Ohio', 'Toledo'])(
    'breaks a tie on the ratings when they put %s first',
    async (first) => {
      const teams = ['Buffalo', 'Ohio', 'Toledo'].map((school, i) =>
        createMockTeam({ id: i + 1, school, abbreviation: school.slice(0, 3) })
      );
      const [buffalo, ohio, toledo] = teams;
      jest.mocked(getTeams).mockResolvedValue({ MAC: teams });
      jest
        .mocked(getGames)
        .mockResolvedValue([
          makeGame(1, [buffalo, 20], [ohio, 10]),
          makeGame(2, [ohio, 20], [toledo, 10]),
          makeGame(3, [toledo, 20], [buffalo, 10]),
        ]);
      const rank = ({ school }: Team) => (school === first ? 1 : 90);
      jest
        .mocked(getSp)
        .mockResolvedValueOnce(
          teams.map((team) => ({ team: team.school, ranking: rank(team) })) as TeamSP[]
        );
      jest.mocked(getFpi).mockResolvedValueOnce(
        teams.map((team) => ({
          team: team.school,
          resumeRanks: { strengthOfRecord: rank(team) },
        })) as TeamFPI[]
      );

      const data = await tryLoadConferenceData('mac');

      expect(formatConferenceContext(data!)).toContain(`First in the standings: ${first}.`);
    }
  );

  it('gives a team the question names no place before the first conference game', async () => {
    const text = await describeSeason(
      [PLAYED[3], makeGame(5, [ALABAMA, null], [AUBURN, null])],
      [String(ALABAMA.id)]
    );
    expect(text.startsWith('Asked about Alabama: 0-1 overall, 0-0 in the conference.')).toBe(true);
  });

  it('puts nobody first before the first conference game', async () => {
    const text = await describeSeason([PLAYED[3], makeGame(5, [ALABAMA, null], [AUBURN, null])]);
    expect([
      text.includes('No conference game has been played yet, so nobody leads.'),
      text.includes('First in the standings'),
      text.includes('\nAlabama: 0-1 overall, 0-0 in the conference.'),
    ]).toEqual([true, false, true]);
  });

  it('says so when no conference game is scheduled', async () => {
    expect(await describeSeason([])).toContain(
      'No conference games have been scheduled yet for this season.'
    );
  });
});

describe('resolveConferenceFromMessage', () => {
  it.each([
    ['Who played in the Big 12 championship?', 'big12'],
    ['who won the big ten', 'b1g'],
    ['Is the ACC any good?', 'acc'],
    ['Who has the 1 seed in the NFC?', null],
    ['What a spectacular second half', null],
  ])('reads %s as %s', (message, conf) => {
    expect(resolveConferenceFromMessage(message)).toBe(conf);
  });
});
