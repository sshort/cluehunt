// Pull hunts from the server into hunt files: each game you can open is exported (like
// Builder → Export whole game) and written over the file with the same hunt title.
//
//   CLUEHUNT_API_KEY=chk_… npm run pull-hunts            update the matching files in hunts/
//   … npm run pull-hunts -- --dir ../cluehunt-hunts       use the hunts repo instead (or set CLUEHUNT_HUNTS_DIR)
//   … npm run pull-hunts -- --dry-run                     say what would change, write nothing
//   … npm run pull-hunts -- --new                         also add games with no file yet
//   … npm run pull-hunts -- --only christmas-table,odiham only these games (server slugs)
//   … npm run pull-hunts -- --map my-slug=odiham          this game goes in odiham.hunt.json
//
// A folder holds hunt files either flat (<name>.hunt.json, like hunts/) or one folder per hunt
// (<name>/<name>.hunt.json, like the cluehunt-hunts repo); --new follows the folder's layout.
//
// Make the key on the app's Account page (API keys). CLUEHUNT_URL picks another server
// (default https://hunt.shortcentral.com). Keys are read-only: this never changes the server.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

interface ServerGame { slug: string; title: string; demo: boolean; savedAt: string | null; role: string }

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const value = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const HUNTS = value('--dir') ?? process.env.CLUEHUNT_HUNTS_DIR ?? 'hunts';
const dryRun = flag('--dry-run');
const addNew = flag('--new');
const only = value('--only')?.split(',').map((s) => s.trim()).filter(Boolean);
const maps = new Map<string, string>();
args.forEach((a, i) => { if (args[i - 1] === '--map') { const [slug, file] = a.split('='); if (slug && file) maps.set(slug, file.replace(/\.hunt\.json$/, '')); } });

const base = (process.env.CLUEHUNT_URL ?? 'https://hunt.shortcentral.com').replace(/\/$/, '');
const key = process.env.CLUEHUNT_API_KEY;
if (!key) {
  console.error('Set CLUEHUNT_API_KEY to an API key from the app’s Account page (API keys).');
  process.exit(1);
}

async function get(path: string): Promise<Response> {
  const r = await fetch(`${base}/api${path}`, { headers: { authorization: `Bearer ${key}` } });
  if (!r.ok) {
    const msg = await r.json().then((b: { error?: string }) => b.error, () => '');
    throw new Error(`${path}: ${r.status} ${msg || r.statusText}`);
  }
  return r;
}

const titleOf = (text: string): string => (JSON.parse(text) as { hunt?: { title?: string } }).hunt?.title?.trim() ?? '';

async function main() {
  // The folder's files (flat or one folder per hunt), by name and by hunt title.
  const paths = new Map<string, string>(); // name → path
  let nested = false;
  for (const e of await readdir(HUNTS, { withFileTypes: true })) {
    if (e.isFile() && e.name.endsWith('.hunt.json')) paths.set(e.name.replace(/\.hunt\.json$/, ''), join(HUNTS, e.name));
    else if (e.isDirectory()) {
      for (const f of (await readdir(join(HUNTS, e.name))).filter((f) => f.endsWith('.hunt.json'))) {
        paths.set(f.replace(/\.hunt\.json$/, ''), join(HUNTS, e.name, f));
        nested = true;
      }
    }
  }
  const pathOf = (name: string) => paths.get(name) ?? (nested ? join(HUNTS, name, `${name}.hunt.json`) : join(HUNTS, `${name}.hunt.json`));
  const byTitle = new Map<string, string>();
  for (const [name, path] of paths) {
    const t = titleOf(await readFile(path, 'utf8'));
    if (t) byTitle.set(t.toLowerCase(), name);
  }

  const { games } = await (await get('/organiser/games')).json() as { games: ServerGame[] };
  const wanted = games.filter((g) => !only || only.includes(g.slug));
  // Several games with one title (a copy, a demo): the most recently saved non-demo one wins.
  const pick = new Map<string, ServerGame>();
  for (const g of [...wanted].sort((a, b) => Number(a.demo) - Number(b.demo) || (b.savedAt ?? '').localeCompare(a.savedAt ?? ''))) {
    const target = maps.get(g.slug) ?? byTitle.get(g.title.trim().toLowerCase()) ?? (addNew ? g.slug : '');
    if (!target) { console.log(`skip   ${g.slug} (“${g.title}”): no repo file with that title (--new adds it, --map ${g.slug}=<file> picks one)`); continue; }
    if (pick.has(target)) { console.log(`skip   ${g.slug}: ${pick.get(target)!.slug} also goes to ${pathOf(target)} and was saved more recently`); continue; }
    pick.set(target, g);
  }

  let changed = 0;
  for (const [target, g] of pick) {
    const text = await (await get(`/organiser/games/${encodeURIComponent(g.slug)}/export`)).text();
    const path = pathOf(target);
    const before = await readFile(path, 'utf8').catch(() => '');
    // exportedAt changes every time: compare without it.
    const strip = (s: string) => s.replace(/"exportedAt": "[^"]*"/, '');
    if (strip(before.trimEnd()) === strip(text.trimEnd())) { console.log(`same   ${path} ← ${g.slug}`); continue; }
    changed++;
    console.log(`${before ? 'update' : 'add   '} ${path} ← ${g.slug} (“${g.title}”${g.demo ? ', demo' : ''})${dryRun ? ' [dry run]' : ''}`);
    if (!dryRun) {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, text.endsWith('\n') ? text : `${text}\n`);
    }
  }
  console.log(`${changed} file(s) ${dryRun ? 'would change' : 'changed'}.`);
}

main().catch((err: Error) => {
  console.error(`pull-hunts: ${err.message}`);
  process.exit(1);
});
