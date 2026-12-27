import { NextRequest, NextResponse } from 'next/server';
import { nanoid } from 'nanoid';
import { db } from '@/lib/db/client';
import type { Prisma } from '@prisma/client';
import type { CFBConferenceAbbreviation } from '@/lib/cfb/constants';
import { getConferenceMetadata } from '@/lib/constants';
import { hashPayload } from '@/lib/api/payload-hash';
import { loadConferenceGames } from '@/lib/cfb/load-conference-games';
import { runConferenceSimulation } from '@/lib/cfb/runConferenceSimulation';
import { toTeamLean } from '@/lib/cfb/helpers/toTeamLean';

interface PickedScore {
  homeScore: number;
  awayScore: number;
}

const isPickedScore = (pick: unknown): boolean => {
  const { homeScore, awayScore } = (pick ?? {}) as Partial<PickedScore>;
  return (
    [homeScore, awayScore].every((score) => Number.isInteger(score) && Number(score) >= 0) &&
    homeScore !== awayScore
  );
};

const isPicks = (overrides: unknown): overrides is Record<string, PickedScore> =>
  typeof overrides === 'object' &&
  overrides !== null &&
  Object.values(overrides).every(isPickedScore);

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = async (
  request: NextRequest,
  { params }: { params: Promise<{ sport: string; conf: string }> }
) => {
  try {
    const body = await request.json().catch(() => null);
    const { season, overrides = {} } = body ?? {};

    if (!Number.isInteger(season)) {
      return NextResponse.json({ error: 'Season is required' }, { status: 400 });
    }

    if (!isPicks(overrides)) {
      return NextResponse.json(
        { error: 'Picks must be two different whole scores' },
        { status: 400 }
      );
    }

    const { sport, conf } = await params;
    const conferenceMeta = sport === 'cfb' ? getConferenceMetadata(conf) : null;

    if (!conferenceMeta) {
      return NextResponse.json(
        { error: `Unsupported conference: ${conf} for sport: ${sport}` },
        { status: 400 }
      );
    }

    const { events: games, teams } = await loadConferenceGames(conferenceMeta, season);
    const picks = Object.fromEntries(
      games
        .filter(({ id }) => overrides[id])
        .map(({ id }): [string, PickedScore] => {
          const { homeScore, awayScore } = overrides[id];
          return [id, { homeScore, awayScore }];
        })
    );

    const output = await runConferenceSimulation({
      games,
      teams: teams.map(toTeamLean),
      overrides: picks,
      conf: conf as CFBConferenceAbbreviation,
    });

    const hash = hashPayload(sport, conf, { season, picks, output });
    const { id } = await db.simulationSnapshot.upsert({
      where: { hash },
      update: {},
      create: {
        id: nanoid(10),
        hash,
        sport,
        conf,
        season,
        payload: {
          input: { overrides: picks },
          output,
          games,
        } as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });

    const origin = request.headers.get('origin') || request.nextUrl.origin;
    return NextResponse.json({ id, url: `${origin}/results/${id}` });
  } catch (error) {
    const { logError } = await import('@/lib/errorLogger');
    await logError(error, {
      endpoint: '/api/share/[sport]/[conf]',
      action: 'create-snapshot',
    });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
};
