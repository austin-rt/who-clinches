import { pickScopedGames, type PresetScope } from '@/lib/chat/preset-scope';
import { findTeamsInCity, NFL_TEAMS, type NflTeamMeta } from '@/lib/nfl/constants';
import { formatProjection } from '@/lib/nfl/chat/nfl-context';
import { runNflSimulation, type NflOverride } from '@/lib/nfl/runNflSimulation';
import { formatRecord } from '@/lib/nfl/tiebreaker-rules/helpers';
import type { NflGame, NflSimulateResponse } from '@/lib/nfl/types';
import { calculateDefaultScores } from '@/lib/utils/getDefaultPick';

export interface NflScenario {
  scenario?: string;
  team?: string;
  overrides?: Array<{ home_team?: string; away_team?: string; winner?: string; week?: number }>;
  scope?: PresetScope;
  week?: number;
}

const identifyTeam = (query = ''): NflTeamMeta | string => {
  const text = query.trim().toLowerCase();
  const named = NFL_TEAMS.find(
    (t) => text.includes(t.name.toLowerCase()) || text === t.abbrev.toLowerCase()
  );
  if (named) return named;
  const fromCity = findTeamsInCity(text);
  if (fromCity.length === 1) return fromCity[0];
  return fromCity.length > 1
    ? `"${query}" could be the ${fromCity.map((t) => t.displayName).join(' or the ')}. Ask the user which one they mean.`
    : `"${query}" is not an NFL team.`;
};

const hasTeam = (game: NflGame, team: NflTeamMeta): boolean =>
  [game.home.teamId, game.away.teamId].includes(team.espnId);

const SIDE_WINS: Record<string, 'home' | 'away'> = { home_wins: 'home', away_wins: 'away' };

const WHOLE_SEASON: Record<string, { label: string; pick: (game: NflGame) => NflOverride | null }> =
  {
    favorites_win: { label: 'the favorites win every game left', pick: () => null },
    flip_results: {
      label: 'every result so far is flipped and the favorites win the games left',
      pick: (game) => {
        const { completed, home, away } = game;
        if (!completed || home.score === away.score) return null;
        return calculateDefaultScores(
          game,
          (home.score ?? 0) < (away.score ?? 0) ? home.teamId : away.teamId
        );
      },
    },
  };

const formatBrackets = (intro: string, { afc, nfc }: NflSimulateResponse['bracket']): string =>
  `${intro}, the AFC seeds are: ${formatProjection(afc)}\n${intro}, the NFC seeds are: ${formatProjection(nfc)}`;

export const simulateNflScenario = (
  { scenario, team: teamName, overrides: picks = [], scope, week }: NflScenario,
  games: NflGame[],
  season: number
): string => {
  const overrides: Record<string, NflOverride> = {};
  const subjects = new Set<NflTeamMeta>();
  const problems: string[] = [];

  if (scenario === 'team_wins_out' || scenario === 'team_loses_out') {
    const team = identifyTeam(teamName);
    if (typeof team === 'string') return `${team} Nothing was simulated.`;
    subjects.add(team);
    for (const game of games.filter((g) => !g.completed && hasTeam(g, team))) {
      const opponent = game.home.teamId === team.espnId ? game.away : game.home;
      overrides[game.id] = calculateDefaultScores(
        game,
        scenario === 'team_wins_out' ? team.espnId : opponent.teamId
      );
    }
    if (Object.keys(overrides).length === 0) problems.push(`The ${team.name} have no games left.`);
  }

  for (const pick of picks) {
    const [home, away, winner] = [pick.home_team, pick.away_team, pick.winner].map((side) =>
      identifyTeam(side)
    );
    if (typeof home === 'string' || typeof away === 'string') {
      problems.push(...[home, away].filter((side) => typeof side === 'string'));
      continue;
    }
    if (typeof winner === 'string' || ![home, away].includes(winner)) {
      problems.push(
        `Could not read ${pick.winner} winning ${pick.away_team} at ${pick.home_team}.`
      );
      continue;
    }
    const closeness = (g: NflGame) =>
      (g.completed ? 0 : 2) + (g.home.teamId === home.espnId ? 1 : 0);
    const [game] = games
      .filter(
        (g) =>
          hasTeam(g, home) && hasTeam(g, away) && (pick.week === undefined || g.week === pick.week)
      )
      .sort((a, b) => closeness(b) - closeness(a));
    if (!game) {
      const when = pick.week === undefined ? 'this season' : `in week ${pick.week}`;
      problems.push(`The ${home.name} and the ${away.name} do not play each other ${when}.`);
      continue;
    }
    overrides[game.id] = calculateDefaultScores(game, winner.espnId);
    subjects.add(home).add(away);
  }

  if (scenario && scenario in SIDE_WINS) {
    const side = SIDE_WINS[scenario];
    const { games: picked, label } = pickScopedGames(games, 'game', scope, week);
    if (picked.length === 0) {
      return [
        ...problems,
        `If the ${side} team wins ${label}, no game changes. Nothing was simulated.`,
      ].join(' ');
    }
    for (const game of picked) overrides[game.id] = calculateDefaultScores(game, game[side].teamId);
    const { bracket } = runNflSimulation(games, season, overrides);
    const reach = picked.some((g) => g.completed)
      ? 'This changes the games already played as well as the games left.\n'
      : '';
    return reach + formatBrackets(`If the ${side} team wins ${label}`, bracket);
  }

  if (scenario && scenario in WHOLE_SEASON) {
    const { label, pick } = WHOLE_SEASON[scenario];
    for (const game of games) {
      const override = pick(game);
      if (override) overrides[game.id] = override;
    }
    const { bracket } = runNflSimulation(games, season, overrides);
    return formatBrackets(`If ${label}`, bracket);
  }

  if (Object.keys(overrides).length === 0) {
    return [...problems, 'Nothing was simulated.'].join(' ');
  }

  const { bracket, divisionStandings } = runNflSimulation(games, season, overrides);
  const entries = Object.values(divisionStandings).flat();
  const seeded = [...bracket.afc, ...bracket.nfc];
  const outcomes = [...subjects].flatMap(({ espnId, displayName, conference }) => {
    const entry = entries.find((e) => e.teamId === espnId);
    const seed = seeded.find((e) => e.teamId === espnId);
    if (!entry) return [];
    const ending = seed
      ? `${seed.isDivisionWinner ? `win the ${seed.division}` : 'get a wild card'} and are the ${seed.seed} seed in the ${conference}`
      : 'miss the playoffs';
    return [
      `If the favorites win the other games left, the ${displayName} finish ${formatRecord(entry.record)}, ${ending}.`,
    ];
  });

  return [...problems, ...outcomes, formatBrackets('In that case', bracket)].join('\n');
};
