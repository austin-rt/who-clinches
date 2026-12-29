import { getTeamMatcher } from '@/lib/cfb/helpers/team-index';
import { tryLoadConferenceData, resolveTeamConference } from './context-assembly';
import { identifyTeam } from './identify-team';
import type { CFBConferenceAbbreviation } from '@/lib/cfb/constants';
import type { GameLean } from '@/lib/types';
import { calculateDefaultScores } from '@/lib/utils/getDefaultPick';

interface OverrideInput {
  home_team: string;
  away_team: string;
  winner: string;
}

interface ResolvedOverride {
  gameId: string;
  winnerTeamId: string;
  homeScore: number;
  awayScore: number;
}

interface UnresolvableOverride {
  input: OverrideInput;
  reason: string;
}

interface ResolveResult {
  resolved: Map<CFBConferenceAbbreviation, ResolvedOverride[]>;
  unresolvable: UnresolvableOverride[];
}

export const resolveOverrides = async (
  inputs: OverrideInput[],
  likelyConf: CFBConferenceAbbreviation
): Promise<ResolveResult> => {
  const matcher = await getTeamMatcher();
  const resolved = new Map<CFBConferenceAbbreviation, ResolvedOverride[]>();
  const unresolvable: UnresolvableOverride[] = [];
  const confDataCache = new Map<CFBConferenceAbbreviation, GameLean[]>();
  const identifySide = (query: string) =>
    identifyTeam(matcher, query, (team) => resolveTeamConference(team) === likelyConf);

  for (const input of inputs) {
    const home = identifySide(input.home_team);
    const away = identifySide(input.away_team);

    if (typeof home === 'string') {
      unresolvable.push({ input, reason: home });
      continue;
    }
    if (typeof away === 'string') {
      unresolvable.push({ input, reason: away });
      continue;
    }

    const homeConf = resolveTeamConference(home);
    const awayConf = resolveTeamConference(away);

    if (!homeConf || !awayConf) {
      unresolvable.push({ input, reason: 'Could not determine conference for one or both teams' });
      continue;
    }

    if (homeConf !== awayConf) {
      unresolvable.push({
        input,
        reason: `${home.school} (${homeConf.toUpperCase()}) and ${away.school} (${awayConf.toUpperCase()}) are in different conferences — this matchup doesn't affect conference standings`,
      });
      continue;
    }

    const conf = homeConf;
    if (!confDataCache.has(conf)) {
      const data = await tryLoadConferenceData(conf);
      if (!data) {
        unresolvable.push({
          input,
          reason: `The ${conf.toUpperCase()} games could not be loaded`,
        });
        continue;
      }
      confDataCache.set(conf, data.games);
    }
    const games = confDataCache.get(conf)!;

    const homeId = String(home.id);
    const awayId = String(away.id);

    const game = games.find(
      (g) =>
        (g.home.teamId === homeId && g.away.teamId === awayId) ||
        (g.home.teamId === awayId && g.away.teamId === homeId)
    );

    if (!game) {
      unresolvable.push({
        input,
        reason: `${home.school} and ${away.school} don't play each other in conference this season`,
      });
      continue;
    }

    const winner = identifyTeam(matcher, input.winner, (team) => team === home || team === away);
    if (typeof winner === 'string') {
      unresolvable.push({ input, reason: winner });
      continue;
    }

    const winnerId = String(winner.id);
    if (winnerId !== homeId && winnerId !== awayId) {
      unresolvable.push({
        input,
        reason: `Winner "${winner.school}" is not one of the teams in this matchup`,
      });
      continue;
    }

    const { homeScore, awayScore } = calculateDefaultScores(game, winnerId);

    if (!resolved.has(conf)) resolved.set(conf, []);
    resolved.get(conf)!.push({ gameId: game._id, winnerTeamId: winnerId, homeScore, awayScore });
  }

  return { resolved, unresolvable };
};
