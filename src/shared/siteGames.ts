// Site settings → Games: finding a game among every organisation's. The server filters, sorts and
// pages with these (server/oversight.ts), so the page stays small however many games there are.
import type { SiteGame } from './api';
import { gameStatus, STATUS_NAMES, STATUSES, type GameStatus } from './gameList';

export const SITE_SORTS = { running: 'Running, then newest', newest: 'Newest first', activity: 'Last activity', name: 'Name A–Z', status: 'Status (live first)', size: 'Most storage' } as const;
export type SiteSort = keyof typeof SITE_SORTS;
/** A status, or what else may need doing. */
export const SITE_SHOW = { ...STATUS_NAMES, bin: 'In the bin', ownerless: 'Needs an owner' } as const;
export type SiteShow = keyof typeof SITE_SHOW;

export interface SiteGamesQuery { text: string; org: string; show: SiteShow | ''; sort: SiteSort; page: number }
export const SITE_PAGE = 50;

/** From an address's query: anything unknown is as if it weren't there. */
export function siteQuery(get: (k: string) => string | undefined): SiteGamesQuery {
  const pick = <T extends object>(names: T, v: string | undefined) => (v && Object.hasOwn(names, v) ? (v as keyof T) : null);
  const page = Number(get('page'));
  return { text: (get('text') ?? '').slice(0, 200), org: (get('org') ?? '').slice(0, 100), show: pick(SITE_SHOW, get('show')) ?? '', sort: pick(SITE_SORTS, get('sort')) ?? 'running', page: Number.isSafeInteger(page) && page > 0 ? page : 1 };
}

const fold = (s: string) => s.toLocaleLowerCase('en-GB');
const status = (g: SiteGame): GameStatus => gameStatus({ ...g, role: '', savedAt: null });
export const isRunning = (g: SiteGame) => !g.deletedAt && (g.run.status === 'live' || g.run.status === 'paused');

/** One page of the games that match, and how many run now anywhere, whatever is picked. */
export function pickSiteGames(games: SiteGame[], q: SiteGamesQuery) {
  const words = fold(q.text).split(/\s+/).filter(Boolean);
  const matched = games.filter((g) => {
    const text = fold([g.title, g.slug, g.org, ...g.owners].join('\n'));
    return words.every((w) => text.includes(w)) && (!q.org || g.orgId === q.org)
      && (!q.show || (q.show === 'bin' ? !!g.deletedAt : !g.deletedAt && (q.show === 'ownerless' ? g.ownerless : status(g) === q.show)));
  });
  const time = (d: string) => Date.parse(d);
  const newest = (a: SiteGame, b: SiteGame) => time(b.createdAt) - time(a.createdAt);
  const rank = (g: SiteGame) => (g.deletedAt ? STATUSES.length : STATUSES.indexOf(status(g)));
  const order: Record<SiteSort, (a: SiteGame, b: SiteGame) => number> = {
    running: (a, b) => Number(isRunning(b)) - Number(isRunning(a)) || newest(a, b),
    newest,
    activity: (a, b) => time(b.lastActivityAt) - time(a.lastActivityAt),
    name: (a, b) => a.title.localeCompare(b.title, 'en-GB', { sensitivity: 'base', numeric: true }),
    status: (a, b) => rank(a) - rank(b) || newest(a, b),
    size: (a, b) => b.bytes - a.bytes,
  };
  matched.sort((a, b) => order[q.sort](a, b) || newest(a, b) || (a.id < b.id ? -1 : 1));
  const pages = Math.max(1, Math.ceil(matched.length / SITE_PAGE));
  const page = Math.min(q.page, pages);
  return { games: matched.slice((page - 1) * SITE_PAGE, page * SITE_PAGE), page, pages, matched: matched.length, total: games.length, running: games.filter(isRunning).length };
}
