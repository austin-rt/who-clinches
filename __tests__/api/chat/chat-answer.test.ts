import { after, NextRequest } from 'next/server';
import { POST } from '@/app/api/chat/route';
import { tryLoadConferenceData } from '@/lib/cfb/chat/context-assembly';
import { createTeamMatcher } from '@/lib/cfb/helpers/fuzzy-team-matcher';
import { getTeamMatcher } from '@/lib/cfb/helpers/team-index';
import { runConferenceSimulation } from '@/lib/cfb/runConferenceSimulation';
import {
  askFreeModel,
  getModelsRestSeconds,
  ModelsRestingError,
  type ModelAnswer,
} from '@/lib/chat/free-models';
import { checkAndDeductUsage, refundUsage } from '@/lib/chat/usage';
import { logError } from '@/lib/errorLogger';
import { loadNflContext } from '@/lib/nfl/chat/nfl-context';
import { simulateNflScenario } from '@/lib/nfl/chat/simulate-nfl';
import { retrieveRelevantChunks } from '@/lib/rag/retrieval';
import { NFL_SEASON } from '../../lib/nfl/chat/nfl-games';

jest.mock('next/server', () => ({
  ...jest.requireActual<typeof import('next/server')>('next/server'),
  after: jest.fn(),
}));

jest.mock('@/lib/db/client', () => ({ db: {} }));

jest.mock('@/lib/redis', () => ({ redis: null, fetch: jest.fn() }));

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

jest.mock('@/lib/rag/retrieval', () => ({
  retrieveRelevantChunks: jest.fn().mockResolvedValue([]),
}));

jest.mock('@/lib/cfb/helpers/team-index', () => ({ getTeamMatcher: jest.fn() }));

jest.mock('@/lib/cfb/helpers/get-default-season-cfbd', () => ({
  getDefaultSeasonFromCfbd: jest.fn().mockResolvedValue(2025),
}));

jest.mock('@/lib/chat/usage', () => ({
  checkAndDeductUsage: jest.fn().mockResolvedValue({
    allowed: true,
    source: 'free',
    freeRemaining: 7,
    creditsRemaining: 0,
  }),
  refundUsage: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/lib/chat/free-models', () => ({
  ...jest.requireActual<typeof import('@/lib/chat/free-models')>('@/lib/chat/free-models'),
  askFreeModel: jest.fn(),
  getModelsRestSeconds: jest.fn().mockResolvedValue(0),
}));

jest.mock('@/lib/cfb/chat/context-assembly', () => ({
  ...jest.requireActual<typeof import('@/lib/cfb/chat/context-assembly')>(
    '@/lib/cfb/chat/context-assembly'
  ),
  tryLoadConferenceData: jest.fn((conf: string) =>
    Promise.resolve({ conf, season: 2025, games: [], teams: [], standings: [], championship: [] })
  ),
}));

jest.mock('@/lib/cfb/runConferenceSimulation', () => ({
  runConferenceSimulation: jest.fn().mockResolvedValue({ standings: [], championship: [] }),
}));

jest.mock('@/lib/nfl/chat/simulate-nfl', () => {
  const actual = jest.requireActual<typeof import('@/lib/nfl/chat/simulate-nfl')>(
    '@/lib/nfl/chat/simulate-nfl'
  );
  return { ...actual, simulateNflScenario: jest.fn(actual.simulateNflScenario) };
});

jest.mock('@/lib/nfl/chat/nfl-context', () => ({
  ...jest.requireActual<typeof import('@/lib/nfl/chat/nfl-context')>('@/lib/nfl/chat/nfl-context'),
  loadNflContext: jest.fn().mockResolvedValue('The NFL text'),
  loadNflSeason: jest.fn(() => Promise.resolve({ games: NFL_SEASON, season: 2026 })),
}));

const mockAsk = jest.mocked(askFreeModel);
let lastAddress = 0;

const reply = (rest: Partial<ModelAnswer>): ModelAnswer => ({
  text: '',
  toolCalls: [],
  inputTokens: 0,
  outputTokens: 0,
  ...rest,
});

const callTool = (name: string, input: string): ModelAnswer =>
  reply({ toolCalls: [{ id: 'call-1', type: 'function', function: { name, arguments: input } }] });

const team = (id: number, school: string, conference: string) => ({
  id,
  school,
  conference,
  mascot: null,
  abbreviation: school.slice(0, 4).toUpperCase(),
  alternateNames: [],
});

const post = (
  message: string,
  conferenceHint?: string,
  earlier: string[] = [],
  signal?: AbortSignal
) => {
  lastAddress += 1;
  return POST(
    new NextRequest('https://example.com/api/chat', {
      method: 'POST',
      signal,
      headers: { 'x-forwarded-for': `203.0.113.${lastAddress}` },
      body: JSON.stringify({
        message,
        conferenceHint,
        history: earlier.map((content) => ({ role: 'user', content })),
      }),
    })
  );
};

const ask = async (message: string, conferenceHint?: string, earlier?: string[]) => {
  const response = await post(message, conferenceHint, earlier);
  const body = await response.text();
  return body
    .split('\n\n')
    .filter(Boolean)
    .map((event) => JSON.parse(event.replace('data: ', '')));
};

const loadGame = (game: object) =>
  jest.mocked(tryLoadConferenceData).mockResolvedValueOnce({
    conf: 'sec',
    season: 2025,
    games: [{ _id: 'g1', conferenceGame: true, ...game }],
    teams: [],
    standings: [],
    championship: [],
  } as unknown as Awaited<ReturnType<typeof tryLoadConferenceData>>);

const holdBack = <T>() => {
  let release!: (value: T) => void;
  const held = new Promise<T>((resolve) => (release = resolve));
  return { held, release };
};
const letItRun = () => new Promise((resolve) => setImmediate(resolve));
const watchCleanUp = () => {
  const [cleanUp] = jest.mocked(after).mock.calls[0] as [() => Promise<void>];
  const cleaned = jest.fn();
  void cleanUp().catch(cleaned);
  return cleaned;
};
const countRefunds = () => jest.mocked(refundUsage).mock.calls.length;

const getQuestionSent = () => String(mockAsk.mock.calls[0][0].at(-1)?.content);
const getLoadedConferences = () =>
  jest.mocked(tryLoadConferenceData).mock.calls.map(([conf]) => conf);

describe('POST /api/chat', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...originalEnv,
      VERCEL_ENV: 'production',
      CHAT_IDENTITY_SECRET: 'test-secret',
    };
    jest
      .mocked(getTeamMatcher)
      .mockResolvedValue(
        createTeamMatcher([
          team(1, 'Alabama', 'SEC'),
          team(2, 'Ohio State', 'Big Ten'),
          team(6, 'Connecticut', 'FBS Independents'),
        ])
      );
    mockAsk.mockReset().mockResolvedValue(reply({ text: 'Alabama leads.' }));
    jest.mocked(getModelsRestSeconds).mockResolvedValue(0);
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('sends the answer, then what is left of the free messages', async () => {
    expect(await ask('Who leads?', 'sec')).toEqual([
      { type: 'delta', text: 'Alabama leads.' },
      {
        type: 'done',
        usage: { freeRemaining: 7, creditsRemaining: 0, source: 'free' },
      },
    ]);
  });

  it.each([
    ['the conference of the page', 'Who leads?', 'mac', ['mac']],
    ['the conference it names, over the page', 'Who won the Big 12?', 'sec', ['big12']],
    ['the conference of the team it names', 'How did Ohio State do?', undefined, ['b1g']],
    ['no conference for an NFL question', 'Who are the NFC wild cards?', undefined, []],
  ])('loads %s', async (_name, message, page, conferences) => {
    await ask(message, page);

    expect(getLoadedConferences()).toEqual(conferences);
  });

  it('tells the model about the college team the question names', async () => {
    jest.mocked(tryLoadConferenceData).mockResolvedValueOnce({
      conf: 'b1g',
      season: 2025,
      games: [],
      teams: [{ _id: '2', shortDisplayName: 'Ohio State' }],
      standings: [
        { teamId: '2', displayName: 'Ohio State', rank: 1, confRecord: { wins: 0, losses: 0 } },
      ],
      championship: [],
    } as unknown as Awaited<ReturnType<typeof tryLoadConferenceData>>);

    await ask('How did Ohio State do?');

    expect(getQuestionSent()).toContain('Asked about Ohio State:');
  });

  it('loads the conference of the team an earlier question named', async () => {
    await ask('What if they lose?', 'sec', ['How did Ohio State do?']);

    expect(getLoadedConferences()).toEqual(['b1g']);
  });

  it('reads a team from the last ten questions, with the answers between them', async () => {
    lastAddress += 1;
    const history = [
      { role: 'user', content: 'How did Ohio State do?' },
      { role: 'assistant', content: 'They finished 12-1.' },
      ...Array.from({ length: 5 }, () => [
        { role: 'user', content: 'And then?' },
        { role: 'assistant', content: 'Nothing else.' },
      ]).flat(),
    ];
    const response = await POST(
      new NextRequest('https://example.com/api/chat', {
        method: 'POST',
        headers: { 'x-forwarded-for': `203.0.113.${lastAddress}` },
        body: JSON.stringify({ message: 'What if they lose?', conferenceHint: 'sec', history }),
      })
    );
    await response.text();

    expect(getLoadedConferences()).toEqual(['b1g']);
  });

  it.each([
    ['comes before the last ten', ['How did Ohio State do?', ...Array(10).fill('And then?')]],
    ['names it past its first 500 characters', [`${'a '.repeat(250)}How did Ohio State do?`]],
  ])('reads no team from an earlier question that %s', async (_name, earlier) => {
    await ask('What if they lose?', 'sec', earlier);

    expect(getLoadedConferences()).toEqual(['sec']);
  });

  it.each([
    ['on the NFL page', 'Who has the 1 seed?', 'NFL', true],
    ['for an NFL question on a college page', 'Did the Bills clinch?', 'sec', true],
    ['for no other question', 'Who leads?', 'sec', false],
  ])('gives the model the NFL standings %s', async (_name, message, page, expected) => {
    await ask(message, page);

    expect(getQuestionSent().includes('The NFL text')).toBe(expected);
  });

  it.each([
    ['What if Alabama loses to Auburn?', 'sec', 'simulate_scenario'],
    ['If Alabama wins out, are they in?', 'sec', 'simulate_scenario'],
    ['What if the Bills lose out?', 'sec', 'simulate_nfl_scenario'],
    ['What if Buffalo loses?', 'NFL', 'simulate_nfl_scenario'],
    ['What if Alabama and the Bills lose?', 'sec', 'simulate_scenario'],
    ['Who leads?', 'sec', undefined],
    ['Which teams are in if they win out?', 'sec', undefined],
    ['What if Yale beats Harvard?', undefined, undefined],
  ])('makes the model run the simulator for %s', async (message, page, tool) => {
    await ask(message, page);

    expect(mockAsk.mock.calls[0][2]).toBe(tool);
  });

  it.each([
    ['drops', 'What if there are no upsets all season?', undefined],
    [
      'keeps',
      'What if every home team wins?',
      [{ home_team: 'Bills', away_team: 'Jets', winner: 'Jets' }],
    ],
  ])(
    '%s the picks the model adds to the scenario the question names',
    async (_name, question, kept) => {
      mockAsk.mockResolvedValueOnce(
        callTool(
          'simulate_nfl_scenario',
          JSON.stringify({
            scenario: 'favorites_win',
            overrides: [{ home_team: 'Bills', away_team: 'Jets', winner: 'Jets' }],
          })
        )
      );

      await ask(question, 'NFL');

      expect(jest.mocked(simulateNflScenario).mock.calls[0][0].overrides).toEqual(kept);
    }
  );

  it('gives the model the result of the NFL scenario it asks for', async () => {
    mockAsk.mockResolvedValueOnce(
      callTool('simulate_nfl_scenario', '{"scenario":"team_loses_out","team":"Bills"}')
    );

    const events = await ask('What if the Bills lose out?', 'NFL');

    expect(events.slice(0, 3)).toEqual([
      { type: 'delta', text: 'Running that simulation...' },
      { type: 'break' },
      { type: 'delta', text: 'Alabama leads.' },
    ]);
    expect(mockAsk.mock.calls[1][0].at(-1)).toEqual({
      role: 'tool',
      tool_call_id: 'call-1',
      content: expect.stringContaining('the Buffalo Bills finish 3-1'),
    });
  });

  it.each([
    ['every game has been played', true, 'Every regular season conference game has already'],
    ['the games left are for other teams', false, 'That scenario changes no games'],
  ])('says why a scenario changes nothing when %s', async (_name, completed, expected) => {
    loadGame({ completed, home: {}, away: {} });
    mockAsk.mockResolvedValueOnce(
      callTool('simulate_scenario', '{"scenario":"team_wins_out","team":"Alabama"}')
    );

    await ask('What if Alabama wins out?', 'sec');

    expect(mockAsk.mock.calls[1][0].at(-1)?.content).toContain(expected);
  });

  it.each([
    [
      true,
      'Every regular season conference game has already been played, so the standings stay as they are. Alabama stays first.',
    ],
    [false, 'That scenario changes no games, so the standings stay as they are.'],
  ])(
    'names who stays first when a scenario changes nothing, once a game is played: %s',
    async (played, expected) => {
      jest.mocked(tryLoadConferenceData).mockResolvedValueOnce({
        conf: 'sec',
        season: 2025,
        games: [{ _id: 'g1', conferenceGame: true, completed: played, home: {}, away: {} }],
        teams: [{ _id: '1', shortDisplayName: 'Alabama' }],
        standings: [
          { teamId: '1', displayName: 'Alabama', rank: 1, confRecord: { wins: 7, losses: 1 } },
        ],
        championship: [],
      } as unknown as Awaited<ReturnType<typeof tryLoadConferenceData>>);
      mockAsk.mockResolvedValueOnce(
        callTool('simulate_scenario', '{"scenario":"team_wins_out","team":"Alabama"}')
      );

      await ask('What if Alabama wins out?', 'sec');

      expect(mockAsk.mock.calls[1][0].at(-1)?.content).toBe(expected);
    }
  );

  it.each([
    ['home_wins', { homeScore: 29, awayScore: 28 }],
    ['flip_results', { homeScore: 29, awayScore: 28 }],
    ['away_wins', { homeScore: 7, awayScore: 28 }],
  ])('scores the games of %s the way the page does', async (scenario, score) => {
    const question = 'What if the season went like that?';
    loadGame({
      completed: true,
      home: { teamId: 'a', score: 7 },
      away: { teamId: 'g', score: 28 },
    });
    mockAsk.mockResolvedValueOnce(callTool('simulate_scenario', `{"scenario":"${scenario}"}`));

    await ask(question, 'sec');

    expect(jest.mocked(runConferenceSimulation).mock.calls[0][0].overrides).toEqual({ g1: score });
  });

  it.each([
    ['every team on one record', ['4-4', '4-4'], true],
    ['teams on different records', ['5-3', '3-5'], false],
  ])('says so when the simulation leaves %s', async (_name, records, expected) => {
    loadGame({
      completed: true,
      home: { teamId: 'a', score: 7 },
      away: { teamId: 'g', score: 28 },
    });
    jest.mocked(runConferenceSimulation).mockResolvedValueOnce({
      standings: records.map((record, i) => {
        const [wins, losses] = record.split('-').map(Number);
        return { teamId: `t${i}`, rank: i + 1, displayName: `T${i}`, confRecord: { wins, losses } };
      }),
      championship: [],
    } as unknown as Awaited<ReturnType<typeof runConferenceSimulation>>);
    mockAsk.mockResolvedValueOnce(callTool('simulate_scenario', '{"scenario":"home_wins"}'));

    await ask('What if every home team wins?', 'sec');

    expect(
      String(mockAsk.mock.calls[1][0].at(-1)?.content).includes(
        `All 2 teams finish ${records[0]} in the conference.`
      )
    ).toBe(expected);
  });

  it('runs the scenario the question names, whatever the model asks for', async () => {
    loadGame({
      completed: true,
      home: { teamId: 'a', score: 7 },
      away: { teamId: 'g', score: 28 },
    });
    mockAsk.mockResolvedValueOnce(callTool('simulate_scenario', '{"scenario":"away_wins"}'));

    await ask('What if the home team had won every game this season?', 'sec');

    expect(jest.mocked(runConferenceSimulation).mock.calls[0][0].overrides).toEqual({
      g1: { homeScore: 29, awayScore: 28 },
    });
  });

  it('sets every game of the season when the question names no games, whatever the model asks for', async () => {
    jest.mocked(tryLoadConferenceData).mockResolvedValueOnce({
      conf: 'sec',
      season: 2025,
      games: [
        {
          _id: 'played',
          conferenceGame: true,
          completed: true,
          week: 1,
          home: { teamId: 'a', score: 7 },
          away: { teamId: 'g', score: 28 },
        },
        {
          _id: 'left',
          conferenceGame: true,
          completed: false,
          week: 2,
          home: { teamId: 'g' },
          away: { teamId: 'a' },
          predictedScore: { home: 20, away: 24 },
        },
      ],
      teams: [],
      standings: [],
      championship: [],
    } as unknown as Awaited<ReturnType<typeof tryLoadConferenceData>>);
    mockAsk.mockResolvedValueOnce(
      callTool('simulate_scenario', '{"scenario":"away_wins","scope":"games_left"}')
    );

    await ask('What if every home team wins?', 'sec');

    expect(jest.mocked(runConferenceSimulation).mock.calls[0][0].overrides).toEqual({
      played: { homeScore: 29, awayScore: 28 },
      left: { homeScore: 25, awayScore: 24 },
    });
  });

  it('sets the games the question names over a week the model asks for', async () => {
    jest.mocked(tryLoadConferenceData).mockResolvedValueOnce({
      conf: 'sec',
      season: 2025,
      games: [
        {
          _id: 'played',
          conferenceGame: true,
          completed: true,
          week: 1,
          home: { teamId: 'a', score: 7 },
          away: { teamId: 'g', score: 28 },
        },
        {
          _id: 'left',
          conferenceGame: true,
          completed: false,
          week: 2,
          home: { teamId: 'g' },
          away: { teamId: 'a' },
          predictedScore: { home: 20, away: 24 },
        },
      ],
      teams: [],
      standings: [],
      championship: [],
    } as unknown as Awaited<ReturnType<typeof tryLoadConferenceData>>);
    mockAsk.mockResolvedValueOnce(
      callTool('simulate_scenario', '{"scenario":"home_wins","week":1}')
    );

    await ask('What if every home team wins every game left?', 'sec');

    expect(Object.keys(jest.mocked(runConferenceSimulation).mock.calls[0][0].overrides)).toEqual([
      'left',
    ]);
  });

  it('sets only the games left when the question asks for them', async () => {
    jest.mocked(tryLoadConferenceData).mockResolvedValueOnce({
      conf: 'sec',
      season: 2025,
      games: [
        {
          _id: 'played',
          conferenceGame: true,
          completed: true,
          week: 1,
          home: { teamId: 'a', score: 7 },
          away: { teamId: 'g', score: 28 },
        },
        {
          _id: 'left',
          conferenceGame: true,
          completed: false,
          week: 2,
          home: { teamId: 'g' },
          away: { teamId: 'a' },
          predictedScore: { home: 20, away: 24 },
        },
      ],
      teams: [],
      standings: [],
      championship: [],
    } as unknown as Awaited<ReturnType<typeof tryLoadConferenceData>>);
    mockAsk.mockResolvedValueOnce(callTool('simulate_scenario', '{"scenario":"home_wins"}'));

    await ask('What if the home team wins every game left?', 'sec');

    expect(Object.keys(jest.mocked(runConferenceSimulation).mock.calls[0][0].overrides)).toEqual([
      'left',
    ]);
  });

  it('tells the model the simulation does not decide the championship game', async () => {
    loadGame({
      completed: true,
      home: { teamId: 'a', score: 7 },
      away: { teamId: 'g', score: 28 },
    });
    mockAsk.mockResolvedValueOnce(callTool('simulate_scenario', '{"scenario":"home_wins"}'));

    await ask('What if every home team wins?', 'sec');

    expect(mockAsk.mock.calls[1][0].at(-1)?.content).toContain(
      'The simulation sets who plays in the championship game, not who wins it.'
    );
  });

  it('scores a game left for a team that wins out the way the page does', async () => {
    loadGame({
      completed: false,
      home: { teamId: '1' },
      away: { teamId: '7' },
      predictedScore: { home: 20, away: 24 },
    });
    mockAsk.mockResolvedValueOnce(
      callTool('simulate_scenario', '{"scenario":"team_wins_out","team":"Alabama"}')
    );

    await ask('What if Alabama wins out?', 'sec');

    expect(jest.mocked(runConferenceSimulation).mock.calls[0][0].overrides).toEqual({
      g1: { homeScore: 25, awayScore: 24 },
    });
  });

  it('gives the model the standings of the league it asks for', async () => {
    mockAsk.mockResolvedValueOnce(callTool('get_standings', '{"league":"acc"}'));

    await ask('Who leads?', 'sec');

    expect(getLoadedConferences()).toEqual(['sec', 'acc']);
  });

  it('asks again when the arguments of a lookup cannot be read', async () => {
    mockAsk.mockResolvedValueOnce(callTool('get_standings', '{"league"'));

    await ask('Who leads?', 'sec');

    expect(mockAsk.mock.calls[1][0].at(-1)?.content).toBe(
      'The arguments were not valid JSON. Call the tool again with valid JSON.'
    );
  });

  it('stops offering lookups after four rounds', async () => {
    mockAsk.mockImplementation((_messages, tools) =>
      Promise.resolve(
        tools.length > 0
          ? callTool('get_standings', '{"league":"none"}')
          : reply({ text: 'All I have.' })
      )
    );

    const events = await ask('Who leads?', 'sec');

    expect([mockAsk.mock.calls.length, events.at(-2)]).toEqual([
      5,
      { type: 'delta', text: 'All I have.' },
    ]);
  });

  it.each([
    ['is resting', new ModelsRestingError(60), 'resting'],
    ['failed', new Error('secret provider words'), 'error'],
  ])('says only that the chat %s and gives the message back', async (_name, error, type) => {
    mockAsk.mockRejectedValue(error);

    expect(await ask('Who leads?', 'sec')).toEqual([{ type }]);
    expect(refundUsage).toHaveBeenCalledWith(
      expect.any(String),
      'free',
      `203.0.113.${lastAddress}`
    );
  });

  it('gives the message back and logs nothing when the visitor stops the answer', async () => {
    const { held, release } = holdBack<ModelAnswer>();
    mockAsk.mockReturnValue(held);
    const response = await post('Who leads?', 'sec');

    await response.body?.cancel();
    release(reply({ text: 'Alabama leads.' }));
    await letItRun();

    expect(countRefunds()).toBe(1);
    expect(logError).not.toHaveBeenCalled();
  });

  it('stops the model call when the visitor stops the answer', async () => {
    const { held, release } = holdBack<ModelAnswer>();
    mockAsk.mockReturnValue(held);
    const response = await post('Who leads?', 'sec');
    await letItRun();

    await response.body?.cancel();
    const [, , , signal] = mockAsk.mock.calls[0];
    release(reply({ text: 'Alabama leads.' }));

    expect(signal?.aborted).toBe(true);
  });

  it('gives one message back when both providers rest as the visitor stops', async () => {
    const { held, release } = holdBack<void>();
    jest.mocked(refundUsage).mockReturnValueOnce(held);
    mockAsk.mockRejectedValue(new ModelsRestingError(60));
    const response = await post('Who leads?', 'sec');
    await letItRun();

    const cancelled = response.body?.cancel();
    release();
    await cancelled;

    expect(countRefunds()).toBe(1);
  });

  it('keeps the message counted when the visitor leaves after the answer', async () => {
    const response = await post('Who leads?', 'sec');
    const reader = response.body?.getReader();
    await reader?.read();

    await reader?.cancel();

    expect(countRefunds()).toBe(0);
  });

  describe('when the visitor stops while the standings load', () => {
    const stopWhileLoading = async () => {
      const visitor = new AbortController();
      const { held, release } = holdBack<null>();
      jest.mocked(tryLoadConferenceData).mockReturnValueOnce(held);
      const answering = post('Who leads?', 'sec', [], visitor.signal);
      await letItRun();
      visitor.abort();
      return { release, answering };
    };

    it('gives the message back at once', async () => {
      await stopWhileLoading();

      expect(countRefunds()).toBe(1);
    });

    it('asks no model', async () => {
      const { release, answering } = await stopWhileLoading();
      release(null);

      expect([(await answering).status, mockAsk.mock.calls.length]).toEqual([499, 0]);
    });

    it('stays up until the message is back', async () => {
      const refund = holdBack<void>();
      jest.mocked(refundUsage).mockReturnValueOnce(refund.held);
      const { release } = await stopWhileLoading();
      const cleaned = watchCleanUp();
      release(null);
      await letItRun();
      const before = cleaned.mock.calls.length;
      refund.release();
      await letItRun();

      expect([before, cleaned.mock.calls.length]).toEqual([0, 1]);
    });
  });

  it('ends its clean-up when nothing could be loaded', async () => {
    jest.mocked(loadNflContext).mockRejectedValueOnce(new Error('The NFL games are away'));
    await post('Who leads the AFC?', 'NFL');
    const cleaned = watchCleanUp();
    await letItRun();

    expect(cleaned).toHaveBeenCalledTimes(1);
  });

  it('logs a message that could not be given back', async () => {
    const failure = new Error('The database is away');
    mockAsk.mockRejectedValue(new ModelsRestingError(60));
    jest.mocked(refundUsage).mockRejectedValueOnce(failure);

    await ask('Who leads?', 'sec');

    expect(logError).toHaveBeenCalledWith(failure, { action: 'chat-refund' });
  });

  it('gives the message back while the model is still answering, and waits for its end', async () => {
    const { held, release } = holdBack<ModelAnswer>();
    mockAsk.mockReturnValue(held);
    const response = await post('Who leads?', 'sec');
    const cleaned = watchCleanUp();

    await response.body?.cancel();
    await letItRun();
    const before = [countRefunds(), cleaned.mock.calls.length];
    release(reply({ text: 'Alabama leads.' }));
    await letItRun();

    expect([before, cleaned.mock.calls.length]).toEqual([[1, 0], 1]);
  });

  it('waits for the message to be back when the model ends first', async () => {
    const refund = holdBack<void>();
    const model = holdBack<ModelAnswer>();
    jest.mocked(refundUsage).mockReturnValueOnce(refund.held);
    mockAsk.mockReturnValue(model.held);
    const response = await post('Who leads?', 'sec');
    const cleaned = watchCleanUp();

    void response.body?.cancel();
    model.release(reply({ text: 'Alabama leads.' }));
    await letItRun();
    const before = cleaned.mock.calls.length;
    refund.release();
    await letItRun();

    expect([before, cleaned.mock.calls.length]).toEqual([0, 1]);
  });

  describe('with a nickname that several teams share', () => {
    beforeEach(() => {
      const tigers = [
        team(3, 'LSU', 'SEC'),
        team(4, 'Clemson', 'ACC'),
        team(5, 'Auburn', 'SEC'),
      ].map((t) => ({ ...t, mascot: 'Tigers' }));
      jest.mocked(getTeamMatcher).mockResolvedValue(createTeamMatcher(tigers));
    });

    it.each([
      [
        'Did the Tigers win?',
        'mac',
        'Which team do you mean: LSU (SEC), Clemson (ACC) or Auburn (SEC)?',
      ],
      ['What if the Tigers win out?', 'sec', 'Which team do you mean: LSU (SEC) or Auburn (SEC)?'],
      [
        'What if New York loses?',
        'NFL',
        'Which team do you mean: New York Giants or New York Jets?',
      ],
    ])('asks which team is meant for %s, with no model asked', async (message, page, question) => {
      const events = await ask(message, page);

      expect([events[0], mockAsk.mock.calls.length]).toEqual([
        { type: 'delta', text: question },
        0,
      ]);
    });

    it('asks which team with no free message counted and nothing loaded, while both models rest', async () => {
      jest.mocked(getModelsRestSeconds).mockResolvedValue(600);

      const events = await ask('Did the Tigers win?', 'mac');

      expect([
        events,
        jest.mocked(checkAndDeductUsage).mock.calls.length,
        getLoadedConferences(),
        jest.mocked(retrieveRelevantChunks).mock.calls.length,
      ]).toEqual([
        [
          {
            type: 'delta',
            text: 'Which team do you mean: LSU (SEC), Clemson (ACC) or Auburn (SEC)?',
          },
          { type: 'done' },
        ],
        0,
        [],
        0,
      ]);
    });

    it.each([
      [
        'runs',
        'Which team do you mean: New York Giants or New York Jets?',
        'simulate_nfl_scenario',
      ],
      ['does not run', 'The Giants are 8-5-1.', undefined],
    ])('%s the simulator for a team named after the reply "%s"', async (_name, reply, required) => {
      lastAddress += 1;
      const response = await POST(
        new NextRequest('https://example.com/api/chat', {
          method: 'POST',
          headers: { 'x-forwarded-for': `203.0.113.${lastAddress}` },
          body: JSON.stringify({
            message: 'the Jets',
            conferenceHint: 'NFL',
            history: [
              { role: 'user', content: 'What if New York loses?' },
              { role: 'assistant', content: reply },
            ],
          }),
        })
      );
      await response.text();

      expect(mockAsk.mock.calls[0][2]).toBe(required);
    });

    const askAfter = async (message: string, page: string, history: object[]) => {
      lastAddress += 1;
      const response = await POST(
        new NextRequest('https://example.com/api/chat', {
          method: 'POST',
          headers: { 'x-forwarded-for': `203.0.113.${lastAddress}` },
          body: JSON.stringify({ message, conferenceHint: page, history }),
        })
      );
      return response.text();
    };

    it('keeps the what-if through two which-team questions', async () => {
      await askAfter('LSU', 'mac', [
        { role: 'user', content: 'What if the Tigers lose?' },
        {
          role: 'assistant',
          content: 'Which team do you mean: LSU (SEC), Clemson (ACC) or Auburn (SEC)?',
        },
        { role: 'user', content: 'SEC' },
        { role: 'assistant', content: 'Which team do you mean: LSU (SEC) or Auburn (SEC)?' },
      ]);

      expect(mockAsk.mock.calls[0][2]).toBe('simulate_scenario');
    });

    it.each(['LSU Tigers', 'the Tigers of LSU'])(
      'keeps the what-if when the team is named as %s',
      async (reply) => {
        await askAfter(reply, 'sec', [
          { role: 'user', content: 'What if the Tigers lose?' },
          { role: 'assistant', content: 'Which team do you mean: LSU (SEC) or Auburn (SEC)?' },
        ]);

        expect(mockAsk.mock.calls[0][2]).toBe('simulate_scenario');
      }
    );

    it('reads a short question that names an offered team on its own', async () => {
      await askAfter('Did LSU win?', 'sec', [
        { role: 'user', content: 'What if the Tigers lose?' },
        { role: 'assistant', content: 'Which team do you mean: LSU (SEC) or Auburn (SEC)?' },
      ]);

      expect(mockAsk.mock.calls[0][2]).toBeUndefined();
    });

    it('reads only the last ten messages back through which-team questions', async () => {
      const pair = [
        { role: 'user', content: 'LSU' },
        { role: 'assistant', content: 'Which team do you mean: LSU (SEC) or Auburn (SEC)?' },
      ];
      await askAfter('LSU', 'sec', Array.from({ length: 50 }, () => pair).flat());

      const [question] = getQuestionSent().split('[Question]\n').slice(-1);
      expect(question.match(/LSU/g)?.length).toBe(6);
    });

    it('reads a longer question that names an offered team on its own', async () => {
      await askAfter('How did LSU do in its last game of the season?', 'sec', [
        { role: 'user', content: 'What if the Tigers lose?' },
        { role: 'assistant', content: 'Which team do you mean: LSU (SEC) or Auburn (SEC)?' },
      ]);

      expect(mockAsk.mock.calls[0][2]).toBeUndefined();
    });

    it('answers a new question asked in place of naming the team', async () => {
      const body = await askAfter('How did Alabama do?', 'sec', [
        { role: 'user', content: 'What if the Tigers lose?' },
        { role: 'assistant', content: 'Which team do you mean: LSU (SEC) or Auburn (SEC)?' },
      ]);

      expect([body.includes('Which team do you mean'), mockAsk.mock.calls.length]).toEqual([
        false,
        1,
      ]);
    });

    it('offers the simulator once it knows which', async () => {
      await ask('What if Clemson wins out?', 'acc');

      const offered = mockAsk.mock.calls[0][1].map(({ name }) => name);
      expect(offered.filter((name) => name.startsWith('simulate'))).toEqual(['simulate_scenario']);
    });

    it('tells the model which one the page has', async () => {
      await ask('What if the Tigers win out?', 'acc');

      expect(getQuestionSent()).toContain('College teams the user means: Clemson.');
    });

    it('reads a single game by the teams of the conference', async () => {
      mockAsk.mockResolvedValueOnce(
        callTool(
          'simulate_scenario',
          '{"scenario":"custom","overrides":[{"home_team":"Tigers","away_team":"Clemson","winner":"Clemson"}]}'
        )
      );

      await ask('How would that game go?', 'sec');

      expect(mockAsk.mock.calls[1][0].at(-1)?.content).toContain(
        '"Tigers" could be LSU or Auburn. Ask the user'
      );
    });

    it.each([
      ['simulates the one in the conference', 'acc', '(Clemson wins out):'],
      ['simulates none when two are', 'sec', '"Tigers" could be LSU or Auburn. Ask the user'],
    ])('%s', async (_name, page, result) => {
      loadGame({ completed: false, home: { teamId: '4' }, away: { teamId: '9' } });
      mockAsk.mockResolvedValueOnce(
        callTool('simulate_scenario', '{"scenario":"team_wins_out","team":"Tigers"}')
      );

      await ask('How would that game go?', page);

      expect(mockAsk.mock.calls[1][0].at(-1)?.content).toContain(result);
    });
  });

  it.each([
    ['no league is known', 'What if all home teams win?', undefined, true],
    ['the page has one', 'What if all home teams win?', 'sec', false],
    ['the question names the NFL', 'What if all NFL home teams win?', undefined, false],
    ['the team has no conference', 'Did Connecticut win?', undefined, false],
  ])('asks for the league only when %s', async (_name, message, page, expected) => {
    await ask(message, page);

    expect(getQuestionSent().includes('the question names no league')).toBe(expected);
  });

  it('logs an answer that fails partway once, with none of the question', async () => {
    const failure = new Error('The connection dropped');
    mockAsk.mockRejectedValue(failure);

    await ask('Who leads?', 'sec');

    expect(jest.mocked(logError).mock.calls).toEqual([
      [failure, { endpoint: '/api/chat', action: 'chat-answer' }],
    ]);
  });
});
