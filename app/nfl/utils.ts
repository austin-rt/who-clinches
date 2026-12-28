import {
  NFL_CONFERENCE_SLUGS,
  NFL_DIVISIONS,
  NFL_TEAM_BY_ESPN_ID,
  NFL_TEAM_SLUGS,
  type NflDivisionId,
} from '@/lib/nfl/constants';
import type { FilterScope } from './types';

export const parseFilter = (filter?: string[]): FilterScope | null => {
  if (!filter || filter.length === 0) return { level: 'league' };

  const confSlug = filter[0];
  if (!Object.hasOwn(NFL_CONFERENCE_SLUGS, confSlug)) return null;
  const conference = NFL_CONFERENCE_SLUGS[confSlug as keyof typeof NFL_CONFERENCE_SLUGS];

  if (filter.length === 1) return { level: 'conference', conference };

  const divName = filter[1];
  const divisionId =
    `${conference} ${divName.charAt(0).toUpperCase() + divName.slice(1)}` as NflDivisionId;
  if (!NFL_DIVISIONS.includes(divisionId)) return null;

  if (filter.length === 2) return { level: 'division', conference, division: divName, divisionId };

  const teamSlug = filter[2];
  const teamId = NFL_TEAM_SLUGS[teamSlug];
  if (!teamId) return null;
  const team = NFL_TEAM_BY_ESPN_ID.get(teamId);
  if (!team || team.divisionId !== divisionId) return null;

  return { level: 'team', conference, division: divName, divisionId, team };
};

export const nflTeamLogo = (abbrev: string) =>
  `https://a.espncdn.com/i/teamlogos/nfl/500/${abbrev.toLowerCase()}.png`;

export const nflConfLogo = (conf: string) =>
  `https://a.espncdn.com/i/teamlogos/nfl/500/${conf.toLowerCase()}.png`;
