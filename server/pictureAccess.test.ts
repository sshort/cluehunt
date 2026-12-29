// Organisations, phase 2b: pictures players' phones load stay open to anyone with the link; the rest
// load only for organisers who can open them. Publishing opens what the new version shows players,
// and the deploy-time sweep keeps every picture in step with what phones are sent.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { refreshPictureAccess } from './pictureAccess';
import { testDb } from './testdb';

const PW = 'correct horse battery';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

let db: Db;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

async function call(method: string, path: string, cookie: string, body?: unknown) {
  const res = await app.request(`/api${path}`, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}
const fetchPic = async (url: string, auth: { cookie?: string; key?: string } = {}) =>
  (await app.request(url, { headers: { ...(auth.cookie ? { cookie: auth.cookie } : {}), ...(auth.key ? { authorization: `Bearer ${auth.key}` } : {}) } })).status;
const upload = async (slug: string, cookie: string) => (await call('POST', `/organiser/games/${slug}/media`, cookie, { type: 'image/png', data: PNG })).json.url as string;
const players = async (url: string) => (await db.query<{ players: boolean }>('select players from media where id = $1', [url.split('/').pop()])).rows[0].players;

beforeAll(async () => {
  db = await testDb();
  app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(20, 60_000) });
  for (const n of ['kim', 'lee', 'max']) {
    await addOrganiser(db, `${n}@example.com`, n, PW);
    const res = await app.request('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `${n}@example.com`, password: PW }) });
    cookies[n] = (res.headers.get('set-cookie') ?? '').split(';')[0];
  }
  expect((await call('POST', '/organiser/games', cookies.kim, { title: 'Pics', slug: 'pics' })).status).toBe(201);
});
afterAll(() => db.close());

describe('pictures', () => {
  let plan = '';
  let spot = '';

  it('publishing opens what phones are shown, and keeps organisers’ pictures closed', async () => {
    plan = await upload('pics', cookies.kim);
    spot = await upload('pics', cookies.kim);
    expect([await fetchPic(plan), await fetchPic(spot)]).toEqual([404, 404]);
    const d = (await call('GET', '/organiser/games/pics', cookies.kim)).json;
    const stops = d.draft.stops.map((s: Record<string, unknown>, i: number) => (i === 0 ? { ...s, spotPhoto: spot } : s));
    // Players may open the site plan; the hiding-spot photo is the organisers' alone.
    const hunt = { ...d.draft, sitePlan: plan, playerPlan: true, stops };
    expect((await call('PUT', '/organiser/games/pics/draft', cookies.kim, { hunt, baseSavedAt: d.savedAt })).status).toBe(200);
    expect((await call('POST', '/organiser/games/pics/publish', cookies.kim)).status).toBe(201);
    expect(await fetchPic(plan)).toBe(200);
    expect(await fetchPic(spot)).toBe(404);
    expect(await fetchPic(spot, { cookie: cookies.kim })).toBe(200);
    expect(await fetchPic(spot, { cookie: cookies.lee })).toBe(404);
  });

  it('a Games Master on the game sees its closed pictures; an API key only in its organisation', async () => {
    expect((await call('PUT', '/organiser/games/pics/members', cookies.kim, { email: 'lee@example.com', role: 'gm' })).status).toBe(200);
    expect(await fetchPic(spot, { cookie: cookies.lee })).toBe(200);
    const kimKey = (await call('POST', '/auth/api-keys', cookies.kim, { name: 'pull' })).json.key as string;
    expect(await fetchPic(spot, { key: kimKey })).toBe(200);
    // Lee runs an organisation of his own: his key works for it, so not for Kim's game, though Lee is on it.
    await db.query("insert into orgs (id, name) values ('org_lee', 'Lee''s club')");
    await db.query("insert into org_members (org_id, organiser_id, role) select 'org_lee', id, 'admin' from organisers where email = 'lee@example.com'");
    expect((await call('POST', '/organiser/games', cookies.lee, { title: 'Lee', slug: 'lee-hunt' })).status).toBe(201);
    const leeKey = (await call('POST', '/auth/api-keys', cookies.lee, { name: 'pull' })).json.key as string;
    expect(await fetchPic(spot, { key: leeKey })).toBe(404);
  });

  it('a Workshop picture shows to its owner, and to anyone on a game whose draft uses it', async () => {
    const lib = (await call('POST', '/organiser/workshop/media', cookies.kim, { type: 'image/png', data: PNG })).json.url as string;
    expect(await fetchPic(lib, { cookie: cookies.kim })).toBe(200);
    // Max isn't in Kim's organisation (he left the default one for Lee's club).
    await db.query("delete from org_members where organiser_id = (select id from organisers where email = 'max@example.com')");
    expect(await fetchPic(lib, { cookie: cookies.max })).toBe(404);
    // Max edits Lee's hunt, which copies in Kim's Workshop jigsaw picture by its link.
    // (As a guest: he's in no organisation, so he'd come by invite.)
    await db.query("insert into game_members (game_id, organiser_id, role) select g.id, o.id, 'editor' from games g, organisers o where g.slug = 'lee-hunt' and o.email = 'max@example.com'");
    const d = (await call('GET', '/organiser/games/lee-hunt', cookies.lee)).json;
    expect((await call('PUT', '/organiser/games/lee-hunt/draft', cookies.lee, { hunt: { ...d.draft, sitePlan: lib }, baseSavedAt: d.savedAt })).status).toBe(200);
    expect(await fetchPic(lib, { cookie: cookies.max })).toBe(200);
    expect(await fetchPic(lib)).toBe(404);
  });

  it('the deploy sweep closes what no published version shows phones, and opens what one does', async () => {
    // As migration 020 leaves things: every picture open, including organisers' ones.
    await db.query('update media set players = true');
    expect(await fetchPic(spot)).toBe(200);
    const out = await refreshPictureAccess(db);
    expect(out.closed).toBeGreaterThanOrEqual(2);
    expect([await players(plan), await players(spot)]).toEqual([true, false]);
    expect([await fetchPic(plan), await fetchPic(spot)]).toEqual([200, 404]);
    // And the other way: a closed picture an older version still shows phones is opened.
    await db.query('update media set players = false where id = $1', [plan.split('/').pop()]);
    expect((await refreshPictureAccess(db)).opened).toBe(1);
    expect(await fetchPic(plan)).toBe(200);
    // Nothing left to change.
    expect(await refreshPictureAccess(db)).toEqual({ opened: 0, closed: 0 });
  });
});
