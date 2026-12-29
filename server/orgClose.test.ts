// Exporting and deleting an organisation (organisations phase 5g): who may, what the ZIP holds, that
// deleting can be undone for 30 days, and that nobody else's things go with it.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { parseHuntFile } from '../src/shared/io';
import { blankHunt } from '../src/shared/games';
import { crc32 } from '../src/shared/zip';
import { seedDB } from '../test/fixtures/sedgeford';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import { emptyBin } from './bin';
import type { Db } from './db';
import { importDeviceGame } from './games';
import { removeClosedOrgs } from './orgClose';
import { testDb } from './testdb';

let db: Db;
let app: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};
let club = '';
let gameId = '';
async function call(method: string, path: string, cookie = '', body?: unknown) {
  const res = await app.request(`/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null), cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}
const count = async (sql: string, args: unknown[] = []) => Number((await db.query<{ n: string }>(`select count(*) as n from ${sql}`, args)).rows[0].n);
const upload = async (slug: string) => (await call('POST', `/organiser/games/${slug}/media`, cookies.ann, { type: 'image/png', data: PNG })).json.url as string;
const close = (confirm = 'Club') => call('POST', `/auth/orgs/${club}/close`, cookies.site, { confirm });
const slugs = async (who: string) => (await call('GET', '/organiser/games', cookies[who])).json.games.map((g: { slug: string }) => g.slug).sort();
const quiet = () => { const d = seedDB(); d.events = d.events.filter((e) => !['wave', 'pause', 'end'].includes(e.kind)); return d; };

/** Reads a ZIP the way unzip does: from the directory at the end to each file, checking every size and checksum. */
function unzip(z: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  const end = z.length - 22;
  expect(z.readUInt32LE(end)).toBe(0x06054b50);
  let at = z.readUInt32LE(end + 16);
  expect(at + z.readUInt32LE(end + 12)).toBe(end);
  for (let i = z.readUInt16LE(end + 10); i > 0; i--) {
    expect(z.readUInt32LE(at)).toBe(0x02014b50);
    const [crc, size, nameLength, file] = [z.readUInt32LE(at + 16), z.readUInt32LE(at + 24), z.readUInt16LE(at + 28), z.readUInt32LE(at + 42)];
    const name = z.toString('utf8', at + 46, at + 46 + nameLength);
    expect([z.readUInt32LE(file), z.readUInt32LE(file + 14), z.readUInt32LE(file + 22), z.toString('utf8', file + 30, file + 30 + nameLength)]).toEqual([0x04034b50, crc, size, name]);
    const data = z.subarray(file + 30 + nameLength, file + 30 + nameLength + size);
    expect([name, crc32(data)]).toEqual([name, crc]);
    out.set(name, data);
    at += 46 + nameLength;
  }
  expect(at).toBe(end);
  return out;
}

beforeAll(async () => {
  db = await testDb();
  app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(100, 60_000), sendInviteEmail: async () => {} });
  for (const who of ['site', 'ann', 'mel', 'dee']) {
    ids[who] = (await addOrganiser(db, `${who}@example.com`, who, PW)).id;
    cookies[who] = (await call('POST', '/auth/login', '', { email: `${who}@example.com`, password: PW })).cookie;
  }
}, 30_000);
afterAll(() => db.close());
beforeEach(async () => {
  for (const t of ['games', 'workshop_puzzles', 'media', 'api_keys', 'activity', "orgs where id <> 'org_default'"]) await db.query(`delete from ${t}`);
  await db.query("insert into orgs (id, name) values ('org_club', 'Club')");
  club = 'org_club';
  await db.query("insert into org_members (org_id, organiser_id, role) values ($1, $2, 'admin'), ($1, $3, 'member')", [club, ids.ann, ids.mel]);
  gameId = (await db.tx((q) => importDeviceGame(q, quiet(), 'club-hunt', ids.ann, club))).id;
  await db.tx((q) => importDeviceGame(q, quiet(), 'dee-hunt', ids.dee, 'org_default'));
});

describe('downloading everything', () => {
  it('is for the organisation’s own admins: not members, other people or site administrators', async () => {
    for (const [who, status] of [['mel', 404], ['dee', 404], ['site', 403]] as const) expect([who, (await call('GET', `/orgs/${club}/export`, cookies[who])).status]).toEqual([who, status]);
    expect((await call('GET', `/orgs/${club}/export`)).status).toBe(401);
  });

  it('is a ZIP with hunts that import again, results, puzzles and pictures, and no secrets', async () => {
    const url = await upload('club-hunt');
    const loose = await upload('club-hunt');
    await db.query("update hunt_drafts set hunt = jsonb_set(hunt, '{stops,0,spotPhoto}', $2::jsonb) where game_id = $1", [gameId, JSON.stringify(url)]);
    await db.query("insert into workshop_puzzles (id, owner_id, puzzle, org_id) values ('lib_1', $1, '{\"name\":\"../Té/st\"}', $2)", [ids.mel, club]);
    const key = (await call('POST', '/auth/api-keys', cookies.ann, { name: 'Script' })).json.key as string;
    await call('POST', `/orgs/${club}/invites`, cookies.ann, { email: 'new@example.com', role: 'member' });
    const res = await app.request(`/api/orgs/${club}/export`, { headers: { cookie: cookies.ann } });
    expect([res.status, res.headers.get('content-type'), res.headers.get('cache-control')]).toEqual([200, 'application/zip', 'no-store']);
    expect(res.headers.get('content-disposition')).toMatch(/^attachment; filename="cluehunt-club-\d{4}-\d\d-\d\d\.zip"$/);
    const zip = unzip(Buffer.from(await res.arrayBuffer()));
    const names = [...zip.keys()];
    const read = (f: string) => zip.get(f)!.toString('utf8');
    const looseId = loose.split('/').pop();
    expect(names).toEqual(['README.txt', 'organisation.json', 'games/club-hunt/club-hunt.hunt.json', 'games/club-hunt/published.json', 'games/club-hunt/play.json', `games/club-hunt/pictures/${looseId}.png`, 'workshop/001 Tést.json']);
    const hunt = parseHuntFile(read('games/club-hunt/club-hunt.hunt.json'), blankHunt(''));
    expect(hunt.ok && hunt.hunt.stops.length).toBe(seedDB().draft.stops.length);
    expect(hunt.ok && hunt.hunt.stops[0].spotPhoto).toBe(`data:image/png;base64,${PNG}`);
    expect(zip.get(`games/club-hunt/pictures/${looseId}.png`)!.toString('base64')).toBe(PNG);
    const play = JSON.parse(read('games/club-hunt/play.json'));
    expect([play.teams.length, play.players.length]).toEqual([seedDB().teams.length, seedDB().players.length]);
    const org = JSON.parse(read('organisation.json'));
    expect(org).toMatchObject({ name: 'Club', people: [{ email: 'ann@example.com', role: 'admin' }, { email: 'mel@example.com' }], invites: [{ email: 'new@example.com' }] });
    const all = names.map((n) => read(n)).join('\n');
    expect(all).not.toMatch(/dee@example|dee-hunt/);
    expect(all).not.toContain(key.slice(4));
    expect(all).not.toMatch(/token|scrypt\$/);
    expect((await call('GET', `/orgs/${club}/activity`, cookies.ann)).json.entries[0].detail).toBe('downloaded everything the organisation has');
  });

  it('makes one at a time, and frees its place if the download is dropped', async () => {
    const get = () => app.request(`/api/orgs/${club}/export`, { headers: { cookie: cookies.ann } });
    const first = await get();
    expect((await get()).status).toBe(429);
    await first.body!.cancel();
    const again = await get();
    expect(again.status).toBe(200);
    await again.arrayBuffer();
    const last = await get(); expect(last.status).toBe(200); await last.arrayBuffer();
  });
});

describe('a site administrator who isn’t an organisation’s admin', () => {
  const role = (org: string, who: string, by = who) => call('PUT', `/orgs/${org}/people/${ids[who]}`, cookies[by], { role: 'admin' });
  it('can make themselves one in the site’s own organisation, which its activity shows, but not in another', async () => {
    await db.query("update org_members set role = 'admin' where org_id = 'org_default' and organiser_id = $1", [ids.dee]);
    try {
      expect((await role('org_default', 'mel')).status).toBe(404); // not a site administrator
      expect((await role('org_default', 'site')).status).toBe(200);
      expect((await call('GET', '/orgs/org_default/activity', cookies.dee)).json.entries[0]).toMatchObject({ by: 'site', detail: 'site from member to admin' });
      expect((await call('GET', '/orgs/org_default', cookies.dee)).json.people.filter((p: { role: string }) => p.role === 'admin')).toHaveLength(2); // Dee still is
      const zip = await app.request('/api/orgs/org_default/export', { headers: { cookie: cookies.site } });
      expect(zip.status).toBe(200);
      await zip.arrayBuffer();
      await db.query("insert into org_members (org_id, organiser_id, role) values ($1, $2, 'member')", [club, ids.site]);
      expect((await role(club, 'site')).status).toBe(403);
    } finally { await db.query("update org_members set role = 'member' where org_id = 'org_default'"); }
  });
});

describe('deleting an organisation', () => {
  it('starts with its admin asking, which changes nothing', async () => {
    const ask = (who: string, confirm: string) => call('POST', `/orgs/${club}/delete-request`, cookies[who], { confirm });
    expect([(await ask('mel', 'Club')).status, (await ask('site', 'Club')).status, (await ask('ann', 'club?')).status]).toEqual([404, 403, 400]);
    expect((await ask('ann', 'Club')).status).toBe(200);
    expect(await slugs('ann')).toEqual(['club-hunt']);
    const seen = async () => (await call('GET', '/auth/orgs', cookies.site)).json.orgs.find((o: { id: string }) => o.id === club).closing;
    expect(await seen()).toMatchObject({ askedBy: 'ann', goesAt: null });
    expect((await call('DELETE', `/orgs/${club}/delete-request`, cookies.ann)).status).toBe(200);
    expect(await seen()).toMatchObject({ askedAt: null });
  });

  it('is done by a site administrator who types its name, never the default one or while a hunt runs', async () => {
    expect((await call('POST', `/auth/orgs/${club}/close`, cookies.ann, { confirm: 'Club' })).status).toBe(403);
    expect((await close('Clubb')).status).toBe(400);
    expect((await call('POST', '/auth/orgs/org_default/close', cookies.site, { confirm: 'Cluehunt' })).status).toBe(400);
    await db.query("insert into events (game_id, id, t, kind, session, data) values ($1, 'w', 1, 'wave', 'live', '{\"n\":1}')", [gameId]);
    const r = await close();
    expect([r.status, r.json.error]).toEqual([409, expect.stringContaining('is running. End it first.')]);
    expect(await slugs('ann')).toEqual(['club-hunt']);
  });

  it('hides its games and adds nothing for 30 days, and can be undone exactly', async () => {
    await db.tx((q) => importDeviceGame(q, quiet(), 'binned-before', ids.ann, club));
    await call('DELETE', '/organiser/games/binned-before', cookies.ann, { confirm: 'binned-before' });
    expect((await close()).status).toBe(200);
    expect((await close()).status).toBe(409);
    expect(await slugs('ann')).toEqual([]);
    expect((await call('GET', '/play/club-hunt')).status).toBe(404);
    expect(await slugs('dee')).toEqual(['dee-hunt']);
    const at = { cookie: cookies.ann, 'content-type': 'application/json', 'x-cluehunt-org': club };
    expect((await app.request('/api/organiser/games', { method: 'POST', headers: at, body: JSON.stringify({ title: 'More', slug: 'more' }) })).status).toBe(409);
    expect((await call('POST', `/orgs/${club}/invites`, cookies.ann, { email: 'x@example.com', role: 'member' })).status).toBe(409);
    for (const g of (await call('GET', '/organiser/bin', cookies.ann)).json.games) expect((await call('POST', `/organiser/bin/${g.id}/restore`, cookies.ann, {})).status).toBe(409);
    expect((await call('POST', `/auth/games/${gameId}/restore`, cookies.site, {})).status).toBe(409);
    const still = await app.request(`/api/orgs/${club}/export`, { headers: { cookie: cookies.ann } }); // time to take a copy
    expect(Buffer.from(await still.arrayBuffer()).includes('bin/club-hunt/club-hunt.hunt.json')).toBe(true);

    expect((await call('POST', `/auth/orgs/${club}/keep`, cookies.ann, {})).status).toBe(403);
    expect((await call('POST', `/auth/orgs/${club}/keep`, cookies.site, {})).status).toBe(200);
    expect(await slugs('ann')).toEqual(['club-hunt']); // not the one binned before
    expect(await count('players where game_id = $1', [gameId])).toBe(seedDB().players.length);
  });

  it('goes for good after 30 days, with everything in it and nothing of anyone else’s', async () => {
    const shared = (await upload('club-hunt')).split('/').pop()!;
    const own = (await upload('club-hunt')).split('/').pop()!;
    const copied = (await upload('club-hunt')).split('/').pop()!;
    // Dee's hunt uses one picture, Dee's Workshop another.
    const dee = (await db.query<{ id: string }>("select id from games where slug = 'dee-hunt'")).rows[0].id;
    await db.query("update hunt_drafts set hunt = jsonb_set(hunt, '{stops,0,spotPhoto}', $2::jsonb) where game_id = $1", [dee, JSON.stringify(`/api/media/${shared}`)]);
    await db.query("insert into workshop_puzzles (id, owner_id, puzzle, org_id) values ('lib_dee', $1, $2, 'org_default'), ('lib_mel', $3, '{}', $4)", [ids.dee, JSON.stringify({ picture: `/api/media/${copied}` }), ids.mel, club]);
    await close();
    await db.query("update orgs set closing_at = closing_at - interval '29 days' where id = $1", [club]);
    await db.query("update games set deleted_at = deleted_at - interval '29 days' where org_id = $1", [club]);
    expect(await removeClosedOrgs(db)).toEqual([]);
    await db.query("update orgs set closing_at = closing_at - interval '2 days' where id = $1", [club]);
    await db.query("update games set deleted_at = deleted_at - interval '2 days' where org_id = $1", [club]);
    expect(await emptyBin(db)).toBe(0); // left for the organisation's own removal, which hands pictures over first
    expect(await removeClosedOrgs(db)).toEqual(['Club']);
    for (const t of ['games', 'workshop_puzzles', 'media', 'api_keys', 'org_members', 'invites', 'activity']) expect([t, await count(`${t} where org_id = $1`, [club])]).toEqual([t, 0]);
    expect(await count('orgs where id = $1', [club])).toBe(0);
    for (const t of ['players', 'teams', 'events', 'hunt_drafts']) expect([t, await count(`${t} where game_id = $1`, [gameId])]).toEqual([t, 0]);
    expect((await db.query('select id, game_id, owner_id, org_id from media order by id')).rows).toEqual([
      { id: shared, game_id: dee, owner_id: null, org_id: 'org_default' }, { id: copied, game_id: null, owner_id: ids.dee, org_id: 'org_default' },
    ].sort((a, b) => (a.id < b.id ? -1 : 1)));
    expect(own).not.toBe(shared);
    expect((await call('GET', `/media/${shared}`, cookies.dee)).status).toBe(200);
    expect(await slugs('dee')).toEqual(['dee-hunt']);
    expect((await call('GET', '/auth/me', cookies.ann)).status).toBe(200); // her account is hers
    expect((await call('GET', '/auth/activity', cookies.site)).json.entries[0]).toMatchObject({ by: 'Cluehunt', org: null, detail: 'deleted the organisation “Club” for good' });
  });

  it('stays if it was kept', async () => {
    await close();
    await db.query("update orgs set closing_at = now() - interval '40 days' where id = $1", [club]);
    await db.query("update games set deleted_at = (select closing_at from orgs where id = $1) where org_id = $1", [club]);
    await call('POST', `/auth/orgs/${club}/keep`, cookies.site, {});
    expect(await removeClosedOrgs(db)).toEqual([]);
    expect(await slugs('ann')).toEqual(['club-hunt']);
  });
});
