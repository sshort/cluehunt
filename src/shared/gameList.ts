// The games lists (Your games in the Builder and the Games Master): each game's tags, and
// searching, filtering and sorting the list. Pure functions; the server cleans tags with them too.
// These tags are organisers' labels for finding games, nothing to do with a checkpoint's NFC tag (tags.ts).

export const MAX_TAGS = 12;
export const MAX_TAG_LENGTH = 30;

/** What the list needs to know about a game (api.ts ServerGame has it all). */
export interface ListedGame {
  slug: string;
  title: string;
  role: string;
  version: number | null;
  savedAt: string | null;
  createdAt?: string | null;
  tags?: string[];
  orgId?: string;
  run?: { status: 'waiting' | 'live' | 'paused' | 'ended' };
}

const fold = (s: string) => s.toLocaleLowerCase('en-GB');
export const sameTag = (a: string, b: string) => fold(a) === fold(b);
const byName = (a: string, b: string) => a.localeCompare(b, 'en-GB', { sensitivity: 'base', numeric: true });

/** One tag as it's kept: no # in front, commas or runs of spaces. Empty if nothing is left. */
export const cleanTag = (s: string) => s.replace(/[\s,]+/g, ' ').trim().replace(/^#+\s*/, '');

/** Tags as they're kept: cleaned, each once whatever its capitals. A string says what's wrong with them. */
export function cleanTags(input: unknown): string[] | string {
  if (!Array.isArray(input) || !input.every((t) => typeof t === 'string')) return 'Send a list of tags.';
  const out: string[] = [];
  for (const raw of input as string[]) {
    const t = cleanTag(raw);
    if (!t || out.some((x) => sameTag(x, t))) continue;
    if (t.length > MAX_TAG_LENGTH) return `A tag can be up to ${MAX_TAG_LENGTH} characters.`;
    out.push(t);
  }
  return out.length > MAX_TAGS ? `A game can have up to ${MAX_TAGS} tags.` : out;
}

/** Every tag these games use, once each, A to Z. */
export function allTags(games: ListedGame[]): string[] {
  const out: string[] = [];
  for (const t of games.flatMap((g) => g.tags ?? [])) if (!out.some((x) => sameTag(x, t))) out.push(t);
  return out.sort(byName);
}

/** `tags` with what was typed added (commas separate several), spelled as in `known` where it's already used. */
export function addTags(tags: string[], typed: string, known: string[]): string[] | string {
  return cleanTags([...tags, ...typed.split(',').map((t) => known.find((k) => sameTag(k, cleanTag(t))) ?? t)]);
}

export const STATUS_NAMES = { live: 'Live', paused: 'Paused', waiting: 'Not started', ended: 'Ended', draft: 'Not published' } as const;
export type GameStatus = keyof typeof STATUS_NAMES;
/** In the order Status sorts them: what needs you now first. */
export const STATUSES = Object.keys(STATUS_NAMES) as GameStatus[];

export const gameStatus = (g: ListedGame): GameStatus => (!g.version ? 'draft' : g.run?.status ?? 'waiting');

export const SORTS = { edited: 'Recently edited', created: 'Newest first', oldest: 'Oldest first', name: 'Name A–Z', status: 'Status (live first)' } as const;
export type GameSort = keyof typeof SORTS;

export interface GameFilters {
  text: string;
  status: GameStatus | '';
  role: string; // '' any
  tags: string[]; // a game must have them all
}
export const NO_FILTERS: GameFilters = { text: '', status: '', role: '', tags: [] };

export const isFiltered = (f: GameFilters) => !!(f.text.trim() || f.status || f.role || f.tags.length);

/**
 * The games to list for the organisation picked in the top bar. Always there too: a live or paused game,
 * so a running hunt is never hidden by the wrong choice, and games of organisations they aren't in (guests).
 */
export function gamesInOrg<T extends ListedGame>(games: T[], picked: string, mine: string[]): T[] {
  return games.filter((g) => !g.orgId || g.orgId === picked || !mine.includes(g.orgId) || g.run?.status === 'live' || g.run?.status === 'paused');
}

/** Filters without a role or tag no game in the list has any more, which couldn't be seen to be cleared. */
export function usableFilters(f: GameFilters, games: ListedGame[]): GameFilters {
  const known = allTags(games);
  return { ...f, role: games.some((g) => g.role === f.role) ? f.role : '', tags: f.tags.filter((t) => known.some((k) => sameTag(k, t))) };
}

/** The games that match every filter. Each word typed must be in the name, link or a tag. */
export function filterGames<T extends ListedGame>(games: T[], f: GameFilters): T[] {
  const words = fold(f.text).split(/\s+/).filter(Boolean);
  return games.filter((g) => {
    const text = fold([g.title, g.slug, ...(g.tags ?? [])].join('\n'));
    return words.every((w) => text.includes(w))
      && (!f.status || gameStatus(g) === f.status)
      && (!f.role || g.role === f.role)
      && f.tags.every((t) => g.tags?.some((x) => sameTag(x, t)));
  });
}

export function sortGames<T extends ListedGame>(games: T[], sort: GameSort): T[] {
  const time = (d?: string | null) => (d ? Date.parse(d) : 0);
  const edited = (a: T, b: T) => time(b.savedAt) - time(a.savedAt);
  const created = (a: T, b: T) => time(b.createdAt) - time(a.createdAt);
  const order: Record<GameSort, (a: T, b: T) => number> = {
    edited,
    created,
    oldest: (a, b) => created(b, a),
    name: (a, b) => byName(a.title, b.title),
    status: (a, b) => STATUSES.indexOf(gameStatus(a)) - STATUSES.indexOf(gameStatus(b)) || edited(a, b),
  };
  return [...games].sort((a, b) => order[sort](a, b) || byName(a.title, b.title) || byName(a.slug, b.slug));
}
