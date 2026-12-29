// Push a hunt file from the repo to the server, as the game's draft: the other half of pull-hunts.
// It never publishes: open the game in the Builder, check it, and Publish there.
//
//   CLUEHUNT_API_KEY=chk_… npm run push-hunt -- hunts/christmas-table.hunt.json   save it as that game's draft
//   … npm run push-hunt -- <file> --dry-run          say what would change, save nothing
//   … npm run push-hunt -- <file> --to my-slug       this game (default: the game with the file's hunt title)
//   … npm run push-hunt -- <file> --new my-slug      make a new game with this link instead
//   … npm run push-hunt -- <file> --force            even if the draft changed on the server after the file was pulled
//
// The key must be made with "Can also save hunts" ticked (Account → API keys). CLUEHUNT_URL picks
// another server (default https://hunt.shortcentral.com). Only the hunt is saved: the crew's setup
// list and kit files in the file are left as they are on the server.
import { readFile } from 'node:fs/promises';

interface ServerGame { slug: string; title: string; demo: boolean; savedAt: string | null; role: string }
interface Stop { id: string; name: string }
interface Hunt { title: string; stops: Stop[]; clueSets?: { id: string; name: string; overrides: Record<string, unknown> }[]; [key: string]: unknown }

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const value = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const file = args.find((a, i) => !a.startsWith('--') && !['--to', '--new'].includes(args[i - 1] ?? ''));
const dryRun = flag('--dry-run');
const force = flag('--force');
const to = value('--to');
const newSlug = value('--new');

const base = (process.env.CLUEHUNT_URL ?? 'https://hunt.shortcentral.com').replace(/\/$/, '');
const key = process.env.CLUEHUNT_API_KEY;
if (!key) {
  console.error('Set CLUEHUNT_API_KEY to an API key from the app’s Account page (API keys), made with “Can also save hunts”.');
  process.exit(1);
}
if (!file) {
  console.error('Name the hunt file: npm run push-hunt -- hunts/<name>.hunt.json');
  process.exit(1);
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${base}/api${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await r.json().catch(() => ({})) as T & { error?: string };
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${json.error ?? r.statusText}`);
  return json;
}

/** The file's pictures the server doesn't have (another server's, or deleted) go inline, so they're stored again. */
async function withMissingPictures(hunt: unknown, media: Record<string, string>): Promise<{ hunt: unknown; inlined: number }> {
  let inlined = 0;
  const missing = new Set<string>();
  for (const url of Object.keys(media)) {
    // With the key: pictures only organisers see answer only to them.
    const r = await fetch(`${base}${url}`, { method: 'HEAD', headers: { authorization: `Bearer ${key}` } }).catch(() => null);
    if (!r?.ok) missing.add(url);
  }
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string' && missing.has(v)) { inlined++; return media[v]; }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return { hunt: walk(hunt), inlined };
}

const sortKeys = (v: unknown): unknown => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sortKeys(x)])) : v;

/** What changes: checkpoints by name, Builder teams' versions, and any other part of the hunt. */
function changes(from: Hunt, next: Hunt): string[] {
  const out: string[] = [];
  if (from.title !== next.title) out.push(`title: “${from.title}” → “${next.title}”`);
  const was = new Map(from.stops.map((s) => [s.id, s]));
  const now = new Map(next.stops.map((s) => [s.id, s]));
  next.stops.forEach((s, i) => {
    const old = was.get(s.id);
    if (!old) out.push(`+ checkpoint ${i + 1}: ${s.name}`);
    else if (old.name !== s.name) out.push(`~ checkpoint ${i + 1}: ${old.name} → ${s.name}`);
    else if (JSON.stringify(sortKeys(old)) !== JSON.stringify(sortKeys(s))) out.push(`~ checkpoint ${i + 1}: ${s.name} (edited)`);
  });
  for (const s of from.stops) if (!now.has(s.id)) out.push(`- ${s.name}`);
  const order = (h: Hunt, keep: Map<string, Stop>) => h.stops.filter((s) => keep.has(s.id)).map((s) => s.id).join();
  if (order(from, now) !== order(next, was)) out.push('checkpoints reordered');
  // Builder teams' own versions, by team and checkpoint.
  const sets = new Map((from.clueSets ?? []).map((c) => [c.id, c]));
  for (const c of next.clueSets ?? []) {
    const old = sets.get(c.id);
    if (!old) { out.push(`+ Builder team ${c.name}`); continue; }
    for (const id of new Set([...Object.keys(old.overrides), ...Object.keys(c.overrides)])) {
      if (JSON.stringify(sortKeys(old.overrides[id])) !== JSON.stringify(sortKeys(c.overrides[id]))) out.push(`~ ${c.name}${c.name.endsWith('s') ? '’' : '’s'} version of ${now.get(id)?.name ?? was.get(id)?.name ?? id}`);
    }
    if (old.name !== c.name) out.push(`~ Builder team ${old.name} → ${c.name}`);
  }
  for (const c of from.clueSets ?? []) if (!(next.clueSets ?? []).some((x) => x.id === c.id)) out.push(`- Builder team ${c.name}`);
  // Everything else (puzzles, kit files, scoring, messages…), by name.
    for (const key of new Set([...Object.keys(from), ...Object.keys(next)])) {
    if (['title', 'stops', 'clueSets'].includes(key)) continue;
    if (JSON.stringify(sortKeys(from[key])) !== JSON.stringify(sortKeys(next[key]))) out.push(`~ ${key}`);
  }
  return out;
}

async function main() {
  const pkg = JSON.parse(await readFile(file!, 'utf8')) as { hunt?: Hunt; exportedAt?: string; media?: Record<string, string> };
  if (!pkg.hunt?.stops) throw new Error(`${file} isn’t a hunt file (no hunt in it).`);
  const { hunt, inlined } = await withMissingPictures(pkg.hunt, pkg.media ?? {});

  if (newSlug) {
    console.log(`new    ${newSlug} (“${pkg.hunt.title}”, ${pkg.hunt.stops.length} checkpoints) ← ${file}${inlined ? `, ${inlined} picture(s) sent inline` : ''}${dryRun ? ' [dry run]' : ''}`);
    if (!dryRun) await call('POST', '/organiser/games', { title: pkg.hunt.title, slug: newSlug, hunt });
    return;
  }

  // The game: --to, else the one with the file's hunt title (the most recently saved non-demo one).
  const { games } = await call<{ games: ServerGame[] }>('GET', '/organiser/games');
  const title = pkg.hunt.title.trim().toLowerCase();
  const game = to
    ? games.find((g) => g.slug === to)
    : [...games].filter((g) => g.title.trim().toLowerCase() === title)
      .sort((a, b) => Number(a.demo) - Number(b.demo) || (b.savedAt ?? '').localeCompare(a.savedAt ?? ''))[0];
  if (!game) throw new Error(to ? `No game “${to}” that this key can open.` : `No game titled “${pkg.hunt.title}”: name one with --to <slug>, or make one with --new <slug>.`);
  if (!['owner', 'editor'].includes(game.role)) throw new Error(`You can only view ${game.slug}, not edit it.`);

  const detail = await call<{ draft: Hunt; savedAt: string | null }>('GET', `/organiser/games/${encodeURIComponent(game.slug)}`);
  // Don't overwrite Builder edits made after the file was pulled.
  if (!force && detail.savedAt && pkg.exportedAt && new Date(detail.savedAt) > new Date(pkg.exportedAt)) {
    throw new Error(`${game.slug}’s draft was saved on the server at ${detail.savedAt}, after this file was pulled (${pkg.exportedAt}). Pull it again and redo your changes, or --force to overwrite.`);
  }
  const diff = changes(detail.draft, pkg.hunt);
  console.log(`${diff.length ? 'push  ' : 'same  '} ${file} → ${game.slug} (“${game.title}”)${inlined ? `, ${inlined} picture(s) sent inline` : ''}${dryRun ? ' [dry run]' : ''}`);
  for (const d of diff) console.log(`         ${d}`);
  if (dryRun) return;
  if (!diff.length && !inlined) { console.log('Nothing to change.'); return; }
  const out = await call<{ savedAt: string; warnings?: string[] }>('PUT', `/organiser/games/${encodeURIComponent(game.slug)}/draft`, { hunt, baseSavedAt: detail.savedAt ?? undefined });
  for (const w of out.warnings ?? []) console.log(`warning  ${w}`);
  console.log(`Saved as the draft at ${out.savedAt}. Open it in the Builder to check it, then Publish there.`);
}

main().catch((err: Error) => {
  console.error(`push-hunt: ${err.message}`);
  process.exit(1);
});
