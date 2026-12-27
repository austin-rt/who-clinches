import { NextRequest } from 'next/server';
import type { TeamMetadata } from '@/app/store/api';
import { createGameLean } from './tiebreaker-rules/common/test-helpers';

const mockUpsert = jest.fn();
const mockLoadConferenceGames = jest.fn();

jest.mock('nanoid', () => ({ nanoid: () => 'new-row' }));

jest.mock('@/lib/db/client', () => ({
  db: { simulationSnapshot: { upsert: (args: unknown) => mockUpsert(args) } },
}));

jest.mock('@/lib/cfb/load-conference-games', () => ({
  loadConferenceGames: (...args: unknown[]) => mockLoadConferenceGames(...args),
}));

jest.mock('@/lib/errorLogger', () => ({
  logError: jest.fn(),
}));

const SEASON = 2025;

const team = (id: string): TeamMetadata => ({
  id,
  abbrev: id,
  name: id,
  displayName: id,
  shortDisplayName: id,
  logo: '',
  color: '000000',
  alternateColor: 'ffffff',
  conferenceId: 'SEC',
  conferenceStanding: '',
  conferenceRecord: '0-0',
  record: { overall: '0-0', conference: '0-0', home: '0-0', away: '0-0', stats: {} },
  rank: null,
});

const game = (gameId: string, home: string, away: string, score: [number, number] | null) => ({
  ...createGameLean({
    gameId,
    home: { teamId: home, abbrev: home, score: score?.[0] ?? null },
    away: { teamId: away, abbrev: away, score: score?.[1] ?? null },
  }),
  predictedScore: { home: 28, away: 21 },
});

const conferenceData = (alabamaAtGeorgia: [number, number] | null = null) => ({
  events: [
    game('g1', 'UGA', 'ALA', alabamaAtGeorgia),
    game('g2', 'LSU', 'UGA', [10, 24]),
    game('g3', 'ALA', 'LSU', [31, 13]),
  ],
  teams: [team('UGA'), team('ALA'), team('LSU')],
  season: SEASON,
});

const post = async (body: string, sport = 'cfb', conf = 'sec') => {
  const { POST } = await import('@/app/api/share/[sport]/[conf]/route');
  return POST(
    new NextRequest(`http://localhost:3000/api/share/${sport}/${conf}`, { method: 'POST', body }),
    { params: Promise.resolve({ sport, conf }) }
  );
};

const share = (body: Record<string, unknown>, sport?: string, conf?: string) =>
  post(JSON.stringify({ season: SEASON, ...body }), sport, conf);

const saved = (call = 0) => mockUpsert.mock.calls[call][0].create;

describe('sharing a simulation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUpsert.mockImplementation(({ create }) => Promise.resolve({ id: create.id }));
    mockLoadConferenceGames.mockResolvedValue(conferenceData());
  });

  it('answers with the link to the saved row', async () => {
    mockUpsert.mockResolvedValue({ id: 'saved-row' });

    const response = await share({});

    expect(await response.json()).toEqual({
      id: 'saved-row',
      url: 'http://localhost:3000/results/saved-row',
    });
  });

  it('saves the standings its own simulation gives for the picks', async () => {
    await share({ overrides: { g1: { homeScore: 7, awayScore: 14 } } });

    expect(saved().payload.output.championship).toEqual(['ALA', 'UGA']);
  });

  it('saves no result the request carries', async () => {
    await share({ results: { standings: [], championship: ['LSU', 'ALA'], games: [] } });

    expect(saved().payload.output.championship).toEqual(['UGA', 'ALA']);
  });

  it('saves the picks with both scores as numbers', async () => {
    await share({ overrides: { g1: { homeScore: 7, awayScore: 14, isDefault: true } } });

    expect(saved().payload.input.overrides).toEqual({ g1: { homeScore: 7, awayScore: 14 } });
  });

  it('leaves out a pick for a game the conference does not have', async () => {
    await share({ overrides: { other: { homeScore: 7, awayScore: 14 } } });

    expect(saved().payload.input.overrides).toEqual({});
  });

  it('gives the same picks and result the same row', async () => {
    await share({});
    await share({});

    expect(saved(1).hash).toBe(saved(0).hash);
  });

  it('gives the same picks a new row once their result changes', async () => {
    await share({});
    mockLoadConferenceGames.mockResolvedValue(conferenceData([3, 6]));
    await share({});

    expect(saved(1).hash).not.toBe(saved(0).hash);
  });

  it.each([
    ['text', { homeScore: '7', awayScore: 14 }],
    ['a part score', { homeScore: 7.5, awayScore: 14 }],
    ['a score below zero', { homeScore: -7, awayScore: 14 }],
    ['a level score', { homeScore: 7, awayScore: 7 }],
    ['nothing in it', null],
  ])('refuses a pick with %s', async (_, pick) => {
    const response = await share({ overrides: { g1: pick } });

    expect(response.status).toBe(400);
    expect(mockLoadConferenceGames).not.toHaveBeenCalled();
  });

  it('refuses picks that are null', async () => {
    const response = await share({ overrides: null });

    expect(response.status).toBe(400);
  });

  it.each([
    ['is not JSON', '{'],
    ['is null', 'null'],
  ])('refuses a body that %s', async (_, body) => {
    const response = await post(body);

    expect(response.status).toBe(400);
  });

  it.each([
    ['nfl', 'sec'],
    ['cfb', 'nowhere'],
  ])('refuses %s/%s', async (sport, conf) => {
    const response = await share({}, sport, conf);

    expect(response.status).toBe(400);
    expect(mockLoadConferenceGames).not.toHaveBeenCalled();
  });

  it('refuses a request with no season', async () => {
    const response = await share({ season: undefined });

    expect(response.status).toBe(400);
  });
});
