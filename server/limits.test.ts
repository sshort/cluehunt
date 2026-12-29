// Organisations' limits (organisations phase 5f): adding is refused when full, nothing is taken away,
// and a game being played is never held back.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDB } from '../test/fixtures/sedgeford';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { importDeviceGame, moveInlinePictures } from './games';
import { testDb } from './testdb';

let db: Db;
let app: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const SIZE = Buffer.from(PNG, 'base64').length;
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};
const mail: { to: string; token: string }[] = [];
let club = '';
let n = 0;
async function call(method: string, path: string, cookie = '', body?: unknown) {
  const res = await app.request(`/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null), cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}
const NONE = { people: null, games: null, bytes: null };
const limit = (l: object) => call('PUT', `/auth/orgs/${club}/limits`, cookies.site, { ...NONE, ...l });
const make = async (who = 'ann') => { const slug = `club-${++n}`; return { slug, ...(await call('POST', '/organiser/games', cookies[who], { title: slug, slug })) }; };
const upload = (slug: string) => call('POST', `/organiser/games/${slug}/media`, cookies.ann, { type: 'image/png', data: PNG });
const invite = (email: string) => call('POST', `/orgs/${club}/invites`, cookies.ann, { email, role: 'member' });
const accept = (email: string) => call('POST', '/invites/accept', '', { token: mail.filter((m) => m.to === email).at(-1)!.token, name: 'New', password: PW });
const wave = (slug: string) => db.query("insert into events (game_id, id, t, kind, session, data) select id, 'w', 1, 'wave', 'live', '{\"n\":1}' from games where slug = $1", [slug]);

beforeAll(async () => {
  db = await testDb();
  app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(100, 60_000), sendInviteEmail: async (to, link) => { mail.push({ to, token: new URL(link).searchParams.get('token')! }); } });
  for (const who of ['site', 'ann', 'mel', 'dee']) {
    ids[who] = (await addOrganiser(db, `${who}@example.com`, who, PW)).id;
    cookies[who] = (await call('POST', '/auth/login', '', { email: `${who}@example.com`, password: PW })).cookie;
  }
  club = (await call('POST', '/auth/orgs', cookies.site, { name: 'Club', email: 'ann@example.com' })).json.id;
}, 30_000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.query('delete from games'); await db.query('delete from media'); await db.query('delete from invites');
  // Ann runs the Club and Mel is in it, and neither is anywhere else; Dee is in the default one.
  await db.query('delete from org_members where organiser_id = any($1)', [[ids.ann, ids.mel]]);
  await db.query('delete from org_members where org_id = $1', [club]);
  await db.query("insert into org_members (org_id, organiser_id, role) values ($1, $2, 'admin'), ($1, $3, 'member')", [club, ids.ann, ids.mel]);
  await limit({});
});

describe('limits', () => {
  it('start on a new organisation, and not on the one already here', async () => {
    const id = (await call('POST', '/auth/orgs', cookies.site, { name: 'Fresh', email: 'site@example.com' })).json.id;
    const orgs = (await call('GET', '/auth/orgs', cookies.site)).json.orgs as { id: string; limits: object; usage: object }[];
    expect(orgs.find((o) => o.id === id)).toMatchObject({ limits: { people: 30, games: 30, bytes: 500_000_000 }, usage: { people: 1, games: 0, bytes: 0 } });
    expect(orgs.find((o) => o.id === 'org_default')!.limits).toEqual(NONE);
    await db.query('delete from orgs where id = $1', [id]);
  });

  it('are set by site administrators only, as whole numbers or none', async () => {
    for (const c of ['ann', 'dee']) expect((await call('PUT', `/auth/orgs/${club}/limits`, cookies[c], NONE)).status).toBe(403);
    for (const bad of [{ people: 0 }, { games: -1 }, { games: 1.5 }, { bytes: '5' }, { people: 1e9 }]) expect([bad, (await limit(bad)).status]).toEqual([bad, 400]);
    expect((await call('PUT', `/auth/orgs/${club}/limits`, cookies.site, { people: 5 })).status).toBe(400); // the others left unsaid
    expect((await call('PUT', '/auth/orgs/nope/limits', cookies.site, NONE)).status).toBe(404);
    expect((await limit({ people: 5, bytes: 20_000_000 })).status).toBe(200);
    expect((await call('GET', `/orgs/${club}`, cookies.ann)).json).toMatchObject({ limits: { people: 5, games: null, bytes: 20_000_000 }, usage: { people: 2, games: 0 } });
    const said = (await call('GET', `/orgs/${club}/activity`, cookies.ann)).json.entries[0];
    expect([said.by, said.detail]).toEqual(['site', 'set the organisation’s limits to 5 people, any number of games, 20 MB of uploads']);
  });

  it('on games count every game, even ones a member can’t open, and free up when one is deleted', async () => {
    await limit({ games: 2 });
    const a = await make('ann');
    expect([a.status, (await make('ann')).status]).toEqual([201, 201]);
    const full = await make('mel'); // Mel is on neither
    expect([full.status, full.json.error]).toEqual([409, 'Club has reached its limit of 2 games. Delete one you no longer need, or ask the site administrator for a higher limit.']);
    expect((await call('POST', '/organiser/import', cookies.mel, { slug: 'imported', game: { ...seedDB(), teams: [], players: [], events: [] } })).status).toBe(409);
    expect((await call('POST', `/organiser/games/${a.slug}/copy-as-demo`, cookies.ann, { slug: 'a-demo' })).status).toBe(409);
    expect((await db.query('select 1 from games')).rows).toHaveLength(2);
    expect((await call('POST', '/organiser/games', cookies.dee, { title: 'Elsewhere', slug: 'elsewhere' })).status).toBe(201); // another organisation

    await call('DELETE', `/organiser/games/${a.slug}`, cookies.ann, { confirm: a.slug });
    expect((await make('mel')).status).toBe(201);
    const id = (await call('GET', '/organiser/bin', cookies.ann)).json.games[0].id;
    expect((await call('POST', `/organiser/bin/${id}/restore`, cookies.ann, {})).status).toBe(409);
    await wave(a.slug); // deleted by mistake while it was being played
    expect((await call('POST', `/organiser/bin/${id}/restore`, cookies.ann, {})).status).toBe(200);
  });

  it('on storage refuse an upload that doesn’t fit, but never to a game being played', async () => {
    const g = await make();
    expect((await upload(g.slug)).status).toBe(201);
    await limit({ bytes: SIZE * 2 });
    expect((await upload(g.slug)).status).toBe(201); // exactly full
    const over = await upload(g.slug);
    expect([over.status, over.json.error]).toEqual([409, expect.stringContaining('Club has used')]);
    expect((await call('POST', '/organiser/workshop/media', cookies.mel, { type: 'image/png', data: PNG })).status).toBe(409);
    // A new game whose pictures don't fit isn't half made.
    const hunt = seedDB().draft; hunt.stops[0].spotPhoto = `data:image/png;base64,${PNG}`;
    expect((await call('POST', '/organiser/games', cookies.ann, { title: 'Pics', slug: 'pics', hunt })).status).toBe(409);
    expect((await db.query("select 1 from games where slug = 'pics'")).rows).toHaveLength(0);
    await wave(g.slug);
    expect((await upload(g.slug)).status).toBe(201);
  });

  it('don’t stop the server storing pictures already in a hunt', async () => {
    const g = await db.tx((q) => importDeviceGame(q, seedDB(), 'older', ids.ann, club));
    await db.query("update hunt_drafts set hunt = jsonb_set(hunt, '{sitePlan}', $2::jsonb) where game_id = $1", [g.id, JSON.stringify({ image: `data:image/png;base64,${PNG}` })]);
    await limit({ bytes: 1 });
    expect(await moveInlinePictures(db)).toBe(1);
  });

  it('on people count members and invites waiting, not guests', async () => {
    await limit({ people: 3 });
    expect((await invite('one@example.com')).status).toBe(201);
    expect((await invite('one@example.com')).status).toBe(201); // again: the same place
    const full = await invite('two@example.com');
    expect([full.status, full.json.error]).toEqual([409, expect.stringMatching(/^Club has reached its limit of 3 people, counting invites waiting/)]);
    expect((await db.query('select 1 from invites')).rows).toHaveLength(1);
    const g = await make();
    expect((await call('POST', `/organiser/games/${g.slug}/invites`, cookies.ann, { email: 'guest@example.com', role: 'gm' })).status).toBe(201);
    expect((await accept('one@example.com')).status).toBe(200);
    expect((await accept('guest@example.com')).status).toBe(200);
    expect((await call('GET', `/orgs/${club}`, cookies.ann)).json.usage.people).toBe(3);
  });

  it('lowered, take nobody out, but nobody more gets in', async () => {
    await invite('late@example.com');
    await limit({ people: 1 });
    const r = await accept('late@example.com');
    expect([r.status, r.json.error]).toEqual([409, 'Club is full (1 person). Ask its admin to make room, then open this link again.']);
    expect((await db.query("select 1 from organisers where email = 'late@example.com'")).rows).toHaveLength(0); // no half-made account
    expect((await call('GET', `/orgs/${club}`, cookies.mel)).status).toBe(404); // a member, still not its admin
    expect((await call('GET', `/orgs/${club}`, cookies.ann)).json.usage.people).toBe(3); // Ann, Mel, the invite
    await limit({ people: 3 });
    expect((await accept('late@example.com')).status).toBe(200); // the same link
  });

  it('hold when several are added at once', async () => {
    await limit({ games: 3 });
    const made = await Promise.all(Array.from({ length: 6 }, () => make()));
    expect(made.map((r) => r.status).sort()).toEqual([201, 201, 201, 409, 409, 409]);
  });
});
