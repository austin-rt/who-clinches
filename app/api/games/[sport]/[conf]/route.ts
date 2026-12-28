import { NextRequest, NextResponse } from 'next/server';
import { GamesResponse, ApiErrorResponse } from '@/app/store/api';
import type { CFBConferenceAbbreviation } from '@/lib/cfb/constants';
import {
  getConferenceMetadata,
  isValidSport,
  isValidConference,
  type SportSlug,
} from '@/lib/constants';
import { loadConferenceGames } from '@/lib/cfb/load-conference-games';
import { getDefaultSeasonFromCfbd } from '@/lib/cfb/helpers/get-default-season-cfbd';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fetchGamesFromCfbd = async (
  sport: SportSlug,
  conf: string,
  season: number,
  week?: number
): Promise<NextResponse<GamesResponse | ApiErrorResponse>> => {
  const conferenceMeta = getConferenceMetadata(conf);

  if (!conferenceMeta) {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: `Unsupported conference: ${conf} for sport: ${sport}`,
        code: 'INVALID_CONFERENCE',
      },
      { status: 400 }
    );
  }

  try {
    const response = await loadConferenceGames(conferenceMeta, season, week);

    const hasLiveGames = response.events.some((game) => game.state === 'in');
    const cacheMaxAge = hasLiveGames ? 10 : 60;

    return NextResponse.json<GamesResponse>(response, {
      headers: {
        'Cache-Control': `public, s-maxage=${cacheMaxAge}`,
      },
    });
  } catch (error) {
    const { logError } = await import('@/lib/errorLogger');
    await logError(error, {
      endpoint: '/api/games/[sport]/[conf]',
      action: 'fetch-games',
    });
    return NextResponse.json<ApiErrorResponse>(
      {
        error: error instanceof Error ? error.message : 'Internal server error',
        code: 'API_ERROR',
      },
      { status: 500 }
    );
  }
};

export const GET = async (
  request: NextRequest,
  { params }: { params: Promise<{ sport: string; conf: string }> }
) => {
  try {
    const { sport: sportParam, conf: confParam } = await params;

    if (!isValidSport(sportParam)) {
      return NextResponse.json<ApiErrorResponse>(
        {
          error: `Unsupported sport: ${sportParam}`,
          code: 'INVALID_SPORT',
        },
        { status: 400 }
      );
    }

    if (!isValidConference(confParam, sportParam)) {
      return NextResponse.json<ApiErrorResponse>(
        {
          error: `Unsupported conference: ${confParam}`,
          code: 'INVALID_CONFERENCE',
        },
        { status: 400 }
      );
    }

    const sport = sportParam as SportSlug;
    const conf = confParam as CFBConferenceAbbreviation;
    const { searchParams } = new URL(request.url);

    const season = searchParams.get('season');
    const week = searchParams.get('week');

    const seasonYear = season ? parseInt(season, 10) : await getDefaultSeasonFromCfbd();

    if (week && !season) {
      return NextResponse.json<ApiErrorResponse>(
        {
          error: 'Season is required when week is provided',
          code: 'MISSING_SEASON',
        },
        { status: 400 }
      );
    }

    return await fetchGamesFromCfbd(sport, conf, seasonYear, week ? parseInt(week, 10) : undefined);
  } catch (error) {
    const { logError } = await import('@/lib/errorLogger');
    await logError(error, {
      endpoint: '/api/games/[sport]/[conf]',
      action: 'get-games',
    });
    return NextResponse.json<ApiErrorResponse>(
      {
        error: error instanceof Error ? error.message : 'Internal server error',
        code: 'API_ERROR',
      },
      { status: 500 }
    );
  }
};
