import type { Game, GameTeam } from '@/lib/types';

type GetName = (side: GameTeam) => string;

export const formatWeeks = <G extends Game>(
  games: G[],
  formatGame: (game: G) => string
): string => {
  const weeks = new Map<number | null, string[]>();
  for (const game of games) {
    weeks.set(game.week, [...(weeks.get(game.week) ?? []), formatGame(game)]);
  }
  return [...weeks].map(([week, lines]) => `Week ${week}: ${lines.join(', ')}`).join('\n');
};

export const isChampionship = (game: Game): boolean =>
  !!game.notes?.toLowerCase().includes('championship');

const isPlaying = (game: Game, teamId: string): boolean =>
  game.home.teamId === teamId || game.away.teamId === teamId;

const describeOpponent = (game: Game, teamId: string, getName: GetName): string => {
  const isHome = game.home.teamId === teamId;
  const opponent = getName(isHome ? game.away : game.home);
  if (game.neutralSite) return `against ${opponent} at a neutral site (week ${game.week})`;
  return `${isHome ? 'at home against' : 'away at'} ${opponent} (week ${game.week})`;
};

const describePlace = (game: Game, getName: GetName): string => {
  if (isChampionship(game)) return 'championship game';
  return `week ${game.week}, ${game.neutralSite ? 'neutral site' : `at ${getName(game.home)}`}`;
};

const describeGame = (game: Game, teamId: string, getName: GetName): string => {
  const [own, other] =
    game.home.teamId === teamId ? [game.home, game.away] : [game.away, game.home];
  const [scored, allowed] = [own.score ?? 0, other.score ?? 0];
  const score = `${Math.max(scored, allowed)}-${Math.min(scored, allowed)}`;
  let result = 'tied';
  if (scored !== allowed) result = scored > allowed ? 'beat' : 'lost to';
  return `${result} ${getName(other)} ${score} (${describePlace(game, getName)})`;
};

const getPlayed = (games: Game[], teamId: string): Game[] =>
  games.filter((g) => g.completed && isPlaying(g, teamId));

export const formatLastGame = (games: Game[], teamId: string, getName: GetName): string => {
  const last = getPlayed(games, teamId).at(-1);
  return last ? `${describeGame(last, teamId, getName)} on ${getGameDay(last)}` : 'none played yet';
};

export const formatResults = (games: Game[], teamId: string, getName: GetName): string =>
  getPlayed(games, teamId)
    .map((game) => describeGame(game, teamId, getName))
    .join(', ');

export const formatLiveGame = (game: Game, getName: GetName): string => {
  if (game.home.score === null || game.away.score === null) {
    return `${getName(game.away)} and ${getName(game.home)} have kicked off and the score is not in yet (${describePlace(game, getName)})`;
  }
  const [ahead, behind] =
    game.home.score >= game.away.score ? [game.home, game.away] : [game.away, game.home];
  const score = `${ahead.score}-${behind.score}`;
  const state =
    ahead.score === behind.score
      ? `${getName(ahead)} and ${getName(behind)} are level at ${score}`
      : `${getName(ahead)} lead ${getName(behind)} ${score}`;
  return `${state} and are still playing (${describePlace(game, getName)})`;
};

export const formatGamesLeft = (games: Game[], teamId: string, getName: GetName): string => {
  const open = games.filter((g) => !g.completed && isPlaying(g, teamId));
  const live = open.find((g) => g.state === 'in');
  const left = open.filter((g) => g !== live);
  const list = left.map((g) => describeOpponent(g, teamId, getName));
  const after = live ? ' after that' : '';
  return (
    (live ? `Right now ${formatLiveGame(live, getName)}. ` : '') +
    (left.length > 0 ? `${left.length} left${after}: ${list.join(', ')}` : `No games left${after}`)
  );
};

const getMargin = (game: Game, teamId: string): number => {
  const homeMargin = (game.home.score ?? 0) - (game.away.score ?? 0);
  return game.home.teamId === teamId ? homeMargin : -homeMargin;
};

const RANKED_SCHEDULES = 3;

export const formatSchedulesLeft = (
  games: Game[],
  teams: Array<{ teamId: string; name: string }>
): { hardest: string; easiest: string } | null => {
  const ranked = teams
    .map(({ teamId, name }) => {
      const margins = games
        .filter((g) => !g.completed && isPlaying(g, teamId))
        .map((g) => (g.home.teamId === teamId ? g.away.teamId : g.home.teamId))
        .flatMap((rival) => getPlayed(games, rival).map((g) => getMargin(g, rival)));
      const [wins, losses, ties] = [1, -1, 0].map(
        (sign) => margins.filter((margin) => Math.sign(margin) === sign).length
      );
      return {
        text: `${name} (opponents a combined ${wins}-${losses}${ties > 0 ? `-${ties}` : ''})`,
        strength: (wins + ties / 2) / margins.length,
      };
    })
    .filter(({ strength }) => !Number.isNaN(strength))
    .sort((a, b) => b.strength - a.strength)
    .map(({ text }) => text);
  if (ranked.length === 0) return null;
  return {
    hardest: ranked.slice(0, RANKED_SCHEDULES).join(', '),
    easiest: ranked.reverse().slice(0, RANKED_SCHEDULES).join(', '),
  };
};

const SITE_TIME_ZONE = 'America/New_York';

const getGameDay = ({ date }: Pick<Game, 'date'>): string =>
  new Date(date).toLocaleDateString('en-US', {
    timeZone: SITE_TIME_ZONE,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

const getKickoffTime = (game: Game): string =>
  new Date(game.date).toLocaleTimeString('en-US', {
    timeZone: SITE_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  });

const DAY_MS = 24 * 60 * 60 * 1000;

export const formatLatestGames = (games: Game[], getName: GetName, now = new Date()): string => {
  const played = games
    .filter((g) => g.completed)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  if (played.length === 0) return '';
  const day = getGameDay(played[0]);
  const daysAgo = [0, 1].find(
    (back) => getGameDay({ date: new Date(now.getTime() - back * DAY_MS).toISOString() }) === day
  );
  const lines = played
    .filter((g) => getGameDay(g) === day)
    .map((g) => `${formatResult(g, getName)} (kicked off ${getKickoffTime(g)} Eastern)`);
  const relative = daysAgo === undefined ? '' : ` (${['today', 'yesterday'][daysAgo]})`;
  return `The latest day of games, ${day}${relative}, latest kickoff first:\n${lines.join('\n')}`;
};

export const formatToday = (now: Date): string =>
  now.toLocaleDateString('en-US', {
    timeZone: SITE_TIME_ZONE,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

export const formatResult = (game: Game, getName: GetName): string => {
  if ((game.home.score ?? 0) === (game.away.score ?? 0)) {
    return `${getName(game.away)} and ${getName(game.home)} tied ${game.home.score ?? 0}-${game.away.score ?? 0}`;
  }
  const [winner, loser] =
    (game.home.score ?? 0) >= (game.away.score ?? 0)
      ? [game.home, game.away]
      : [game.away, game.home];
  return `${getName(winner)} beat ${getName(loser)} ${winner.score ?? 0}-${loser.score ?? 0}`;
};
