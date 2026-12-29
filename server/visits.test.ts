// Support visits (organisations phase 5c): a site administrator reads one hunt for an hour, having said
// why, and it opens nothing else.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDB } from '../test/fixtures/sedgeford';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { importDeviceGame } from './games';
import { testDb } from './testdb';

let db: Db;
let app: ReturnType<typeof createApp>;
let off: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};
let gameId = '';
let otherId = '';
let pic = '';
let otherPic = '';
const WHY = 'Olive says the hunt stopped by itself';
async function call(method: string, path: string, cookie = '', body?: unknown, on = app) {
  const res = await on.request(`/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* a picture */ }
  return { status: res.status, text, json, cache: res.headers.get('cache-control'), cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}
const visit = (id = gameId) => `/auth/games/${id}/visit`;
const start = () => call('POST', visit(), cookies.site, { reason: WHY });

beforeAll(async () => {
  db = await testDb();
  const opts = { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(100, 60_000) };
  app = createApp(db, { ...opts, supportVisits: true });
  off = createApp(db, opts);
  for (const n of ['site', 'site2', 'olive', 'ada']) {
    ids[n] = (await addOrganiser(db, `${n}@example.com`, n, PW)).id;
    cookies[n] = (await call('POST', '/auth/login', '', { email: `${n}@example.com`, password: PW })).cookie;
  }
  await db.query('update organisers set is_site_admin = true where id = $1', [ids.site2]);
  // Both have confirmed their second sign-in step (secondStep.test.ts).
  for (const n of ['site', 'site2']) await db.query("insert into passkeys (id, organiser_id, public_key, name) values ($1, $1, 'x', 'Laptop')", [ids[n]]);
  await db.query('update sessions set second_step_at = now()');
  await db.query("update org_members set role = 'admin' where organiser_id = $1", [ids.ada]);
  gameId = (await db.tx((q) => importDeviceGame(q, seedDB(), 'olive-hunt', ids.olive))).id;
  otherId = (await db.tx((q) => importDeviceGame(q, seedDB(), 'other-hunt', ids.olive))).id;
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const up = async (slug: string) => (await call('POST', `/organiser/games/${slug}/media`, cookies.olive, { type: 'image/png', data: PNG })).json.url.replace(/^\/api/, '');
  pic = await up('olive-hunt');
  otherPic = await up('other-hunt');
  await db.query("insert into run_log (game_id, kind, data) values ($1, 'refused', $2)", [gameId, JSON.stringify({ player: 'Pip Secretname', team: 'Red', checkpoints: ['Barn'], reason: 'Paused.' })]);
}, 30_000);
afterAll(() => db.close());
beforeEach(() => db.query('delete from support_visits'));

describe('support visits', () => {
  it('are off unless the server switches them on', async () => {
    expect((await call('GET', '/auth/games', cookies.site, undefined, off)).json.visits).toBe(false);
    await start(); // even with one open
    for (const [m, b] of [['GET'], ['POST', { reason: WHY }], ['DELETE']] as [string, unknown?][]) expect([m, (await call(m, visit(), cookies.site, b, off)).status]).toEqual([m, 403]);
    expect((await call('GET', pic, cookies.site, undefined, off)).status).toBe(404);
  });

  it('are for site administrators only, with a reason', async () => {
    for (const [m, b] of [['GET'], ['POST', { reason: WHY }], ['DELETE']] as [string, unknown?][]) {
      expect([m, (await call(m, visit(), cookies.ada, b)).status]).toEqual([m, 403]);
      expect([m, (await call(m, visit(), '', b)).status]).toEqual([m, 401]);
    }
    for (const reason of ['', 'help', '   a   b   ', 'x'.repeat(301), undefined]) expect((await call('POST', visit(), cookies.site, { reason })).status).toBe(400);
    expect((await call('GET', visit(), cookies.site)).status).toBe(404);
    expect((await call('POST', visit('nope'), cookies.site, { reason: WHY })).status).toBe(404);
  });

  it('show the hunt, without players’ names, for an hour', async () => {
    const until = new Date((await start()).json.until).getTime();
    expect(Math.abs(until - Date.now() - 3_600_000)).toBeLessThan(60_000);
    const r = await call('GET', visit(), cookies.site);
    expect(r.cache).toBe('no-store');
    expect(r.json).toMatchObject({ slug: 'olive-hunt', org: 'Cluehunt', reason: WHY });
    expect(r.json.draft.stops.length).toBe(seedDB().draft.stops.length);
    expect(r.json.log[0].data).toMatchObject({ player: 'A player', team: 'Red' });
    expect(r.text).not.toContain('Pip Secretname');
    for (const p of seedDB().players) expect(r.text).not.toContain(`"${p.name}"`);

    await db.query("update support_visits set until = now() - interval '1 second'");
    expect((await call('GET', visit(), cookies.site)).status).toBe(404);
    expect((await call('GET', pic, cookies.site)).status).toBe(404);
  });

  it('open only that hunt, only to them, and never to change it', async () => {
    expect((await call('GET', pic, cookies.site)).status).toBe(404);
    await start();
    const p = await call('GET', pic, cookies.site);
    expect([p.status, p.cache]).toEqual([200, 'no-store']);
    expect((await call('GET', otherPic, cookies.site)).status).toBe(404);
    expect((await call('GET', visit(otherId), cookies.site)).status).toBe(404);
    expect((await call('GET', visit(), cookies.site2)).status).toBe(404);
    expect((await call('GET', pic, cookies.site2)).status).toBe(404);
    // No organiser route opens because of it.
    expect((await call('GET', '/organiser/games', cookies.site)).json.games).toEqual([]);
    const hunt = seedDB().draft;
    for (const [m, path, b] of [['GET', ''], ['GET', '/export'], ['GET', '/sync'], ['GET', '/log'], ['PUT', '/draft', { hunt }], ['POST', '/publish', {}], ['POST', '/events', { events: [] }], ['DELETE', '', { confirm: 'olive-hunt' }]] as [string, string, unknown?][]) {
      expect([m, path, (await call(m, `/organiser/games/olive-hunt${path}`, cookies.site, b)).status]).toEqual([m, path, 404]);
    }
  });

  it('stop when ended, when the administrator stops being one, and when the game is deleted', async () => {
    await start();
    expect((await call('DELETE', visit(), cookies.site)).status).toBe(200);
    expect((await call('GET', visit(), cookies.site)).status).toBe(404);
    expect((await call('GET', pic, cookies.site)).status).toBe(404);

    await start();
    await db.query('update organisers set is_site_admin = false where id = $1', [ids.site]);
    expect((await call('GET', visit(), cookies.site)).status).toBe(403);
    expect((await call('GET', pic, cookies.site)).status).toBe(404);
    await db.query('update organisers set is_site_admin = true where id = $1', [ids.site]);

    await db.query('update games set deleted_at = now() where id = $1', [gameId]);
    expect((await call('GET', visit(), cookies.site)).status).toBe(404);
    expect((await start()).status).toBe(404);
    await db.query('update games set deleted_at = null where id = $1', [gameId]);
  });

  it('stay shut to a sign-in that hasn’t confirmed its second step', async () => {
    await start();
    const cookie = (await call('POST', '/auth/login', '', { email: 'site@example.com', password: PW })).cookie;
    expect((await call('GET', visit(), cookie)).status).toBe(403);
    expect((await call('POST', visit(), cookie, { reason: WHY })).status).toBe(403);
    expect((await call('GET', pic, cookie)).status).toBe(404);
    expect((await call('GET', pic, cookies.site)).status).toBe(200);
  });

  it('show in the organisation’s own activity, with the reason', async () => {
    await start();
    await call('DELETE', visit(), cookies.site);
    const e = (await call('GET', '/orgs/org_default/activity', cookies.ada)).json.entries;
    expect(e.slice(0, 2).map((x: { kind: string; by: string; detail: string }) => [x.kind, x.by, x.detail])).toEqual([['visit_end', 'site', ''], ['visit', 'site', WHY]]);
  });
});
