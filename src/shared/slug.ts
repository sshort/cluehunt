// Game addressing (BUILD_PLAN 2.0). Every game has a short, unique slug, and the
// slug is in every player URL, so a phone that has never seen the site knows
// which game a link, QR code or NFC tag belongs to:
//   /g/<slug>/join          join (the link behind invitation and team-card QRs)
//   /g/<slug>/play/<screen> player screens
//   /g/<slug>/t/<CODE>      what each printed QR code and NFC tag opens
// Pure functions; store.ts keeps the slugs and checks uniqueness.

/** The Sedgeford sample's slug, also used for links printed during the prototype. */
export const SAMPLE_SLUG = 'sedgeford';

/**
 * An organiser chose this device's practice copy of a game (the sample it made
 * by itself) over the server game with the same link, for this browser tab.
 */
export const practiceChosen = (slug: string) => sessionStorage.getItem(`cluehunt.practice.${slug}`) === '1';
export const choosePractice = (slug: string) => sessionStorage.setItem(`cluehunt.practice.${slug}`, '1');

export const SLUG_MIN = 3;
export const SLUG_MAX = 32;

export type PlayScreen = 'clue' | 'scan' | 'challenge' | 'hot-cold' | 'ranks' | 'finale';

export const gamePath = (slug: string) => `/g/${slug}`;
export const joinPath = (slug: string) => `/g/${slug}/join`;
export const playPath = (slug: string, screen: PlayScreen) => `/g/${slug}/play/${screen}`;
export const tagPath = (slug: string, code: string) => `/g/${slug}/t/${code}`;
/** Organiser pages name their game too: /build/<slug>/<section>, /gm/<slug>/<page>. */
export const buildPath = (slug: string, sub = '') => `/build/${slug}${sub ? `/${sub}` : ''}`;
export const gmPath = (slug: string, sub = '') => `/gm/${slug}${sub ? `/${sub}` : ''}`;

/**
 * Builder and Games Master page names. They follow /build/ and /gm/ in older
 * links (redirected to the open game), so no game may use one as its slug.
 */
export const BUILD_SECTIONS = ['games', 'features', 'minigames', 'phases', 'scoring', 'teams', 'messages', 'map', 'settings', 'playtest', 'setup', 'walk'] as const;
export const GM_PAGES = ['dry-run'] as const;
const RESERVED = new Set<string>([...BUILD_SECTIONS, ...GM_PAGES, 'stops']);

/**
 * A suggested slug from a game's title: lower case, hyphens between words,
 * without a leading "The" or a trailing "Hunt" ("The Sedgeford Hunt" → "sedgeford").
 */
export function slugify(title: string): string {
  const words = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (words.length > 1 && ['the', 'a', 'an'].includes(words[0])) words.shift();
  if (words.length > 1 && words[words.length - 1] === 'hunt') words.pop();
  if (words.length > 1 && words[words.length - 1] === 'treasure') words.pop();
  let s = words.join('-').slice(0, SLUG_MAX).replace(/-+$/, '');
  if (!/^[a-z]/.test(s)) s = `hunt-${s}`.replace(/-+$/, '');
  return s.length >= SLUG_MIN ? s : 'hunt';
}

/** Why a slug can't be used, or null if it can. `taken` holds the other games' slugs. */
export function slugError(slug: string, taken: Iterable<string> = []): string | null {
  if (slug.length < SLUG_MIN) return `Use at least ${SLUG_MIN} characters.`;
  if (slug.length > SLUG_MAX) return `Use at most ${SLUG_MAX} characters.`;
  if (!/^[a-z][a-z0-9-]*$/.test(slug)) return 'Use lower-case letters, numbers and hyphens, starting with a letter.';
  if (/--|-$/.test(slug)) return 'No double hyphens, and don’t end with one.';
  if (RESERVED.has(slug)) return `“${slug}” is the name of a Builder page. Pick another link.`;
  for (const t of taken) if (t === slug) return 'Another game already uses this link.';
  return null;
}

/** `base` if it's free, otherwise `base-2`, `base-3` … */
export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set([...taken, ...RESERVED]);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const s = base.slice(0, SLUG_MAX - suffix.length).replace(/-+$/, '') + suffix;
    if (!used.has(s)) return s;
  }
}

/** Tidy what someone types into a slug field (keeps a trailing hyphen while they type). */
export function cleanSlugInput(s: string): string {
  return s.toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-{2,}/g, '-').slice(0, SLUG_MAX);
}

/**
 * Read a game link a guest typed or scanned: a full URL or a path such as
 * `hunt.example/g/sedgeford/join`, `/g/sedgeford/t/KIT-01`, or just `g/sedgeford`.
 * Returns the slug and, for a tag link, its stop code.
 */
export function parseGameLink(text: string): { slug: string; code?: string } | null {
  const m = text.trim().match(/(?:^|\/)g\/([a-z0-9-]+)(?:\/(?:t\/([A-Za-z0-9-]+)|[^?#]*))?\/?(?:[?#].*)?$/i);
  if (!m) return null;
  return { slug: m[1].toLowerCase(), ...(m[2] ? { code: m[2] } : {}) };
}
