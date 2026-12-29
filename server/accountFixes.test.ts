// Putting things right as a site administrator: another email for an account, word of a request to
// delete an organisation, and pictures nothing uses clearing themselves.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { testDb } from './testdb';
import { clearUnusedPictures } from './unusedPictures';

let db: Db;
let app: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};
let notices: { to: string; subject: string; text: string }[] = [];
let links: { to: string; token: string }[] = [];
let mailDown = false;
async function call(method: string, path: string, cookie = '', body?: unknown) {
  const res = await app.request(`/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null), cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}
const login = (email: string, password = PW) => call('POST', '/auth/login', '', { email, password });

beforeAll(async () => {
  db = await testDb();
  app = createApp(db, {
    publicUrl: 'https://hunt.example', limiter: new LoginLimiter(200, 60_000),
    sendNotice: async (to, subject, text) => { if (mailDown) throw new Error('no mail'); notices.push({ to, subject, text }); },
    sendPasswordResetEmail: async (to, link) => { if (mailDown) throw new Error('no mail'); links.push({ to, token: new URL(link).searchParams.get('token')! }); },
  });
}, 30_000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.query('delete from games'); await db.query('delete from media'); await db.query('delete from organisers'); await db.query("delete from orgs where id <> 'org_default'");
  notices = []; links = []; mailDown = false;
  for (const who of ['site', 'ann', 'mel', 'zoe']) {
    ids[who] = (await addOrganiser(db, `${who}@example.com`, who, PW, who === 'zoe')).id;
    cookies[who] = (await login(`${who}@example.com`)).cookie;
  }
});

describe('changing an account’s email', () => {
  const change = (who: string, email: string, by = 'site') => call('PUT', `/auth/accounts/${ids[who]}/email`, cookies[by], { email });

  it('keeps its games, signs it out, and gives its owner a way in at the new address', async () => {
    await call('POST', '/organiser/games', cookies.ann, { title: 'Ann Hunt', slug: 'ann-hunt' });
    await call('POST', '/auth/forgot-password', '', { email: 'ann@example.com' });
    const old = links.at(-1);
    links = [];
    const r = await change('ann', ' Ann.New@example.com ');
    expect([r.status, r.json.emailed, r.json.setupLink]).toEqual([200, true, undefined]);
    expect((await call('GET', '/organiser/games', cookies.ann)).status).toBe(401);
    expect((await login('ann@example.com')).status).toBe(401);
    if (old) expect((await call('POST', '/auth/reset-password', '', { token: old.token, password: 'another good password' })).status).toBe(400);
    expect(links.map((l) => l.to)).toEqual(['Ann.New@example.com']);
    expect((await call('POST', '/auth/reset-password', '', { token: links[0].token, password: 'another good password' })).status).toBe(200);
    const back = await login('ann.new@example.com', 'another good password');
    expect((await call('GET', '/organiser/games', back.cookie)).json.games.map((g: { slug: string }) => g.slug)).toEqual(['ann-hunt']);
    expect(notices).toMatchObject([{ to: 'ann@example.com', subject: 'Your Cluehunt email address was changed' }]);
    expect(notices[0].text).not.toContain('Ann.New');
    expect((await call('GET', '/auth/activity', cookies.site)).json.entries[0]).toMatchObject({ by: 'site', kind: 'account_email', detail: 'ann@example.com to Ann.New@example.com' });
  });

  it('is for site administrators, with an address nobody else has', async () => {
    expect((await change('mel', 'x@example.com', 'ann')).status).toBe(403);
    for (const bad of ['', 'nope', 'MEL@example.com', 'ann@example.com']) expect([bad, (await change('ann', bad)).status]).toEqual([bad, 400]);
    expect((await call('PUT', '/auth/accounts/nobody/email', cookies.site, { email: 'x@example.com' })).status).toBe(400);
    expect((await login('ann@example.com')).status).toBe(200);
    expect(notices).toEqual([]);
  });

  it('gives the administrator the link when email isn’t working, and leaves you signed in when it’s yours', async () => {
    mailDown = true;
    expect((await change('ann', 'ann2@example.com')).json).toMatchObject({ emailed: false, setupLink: expect.stringContaining('https://hunt.example/account/reset?token=') });
    mailDown = false;
    const mine = await change('site', 'boss@example.com');
    expect([mine.status, mine.json.setupLink, links]).toEqual([200, undefined, []]);
    expect((await call('GET', '/auth/accounts', cookies.site)).status).toBe(200);
  });
});

describe('a request to delete an organisation', () => {
  it('is emailed to the site administrators, once', async () => {
    await db.query("insert into orgs (id, name) values ('org_club', 'Club')");
    await db.query("insert into org_members (org_id, organiser_id, role) values ('org_club', $1, 'admin')", [ids.ann]);
    const ask = () => call('POST', '/orgs/org_club/delete-request', cookies.ann, { confirm: 'Club' });
    expect((await ask()).status).toBe(200);
    expect(notices.map((x) => x.to).sort()).toEqual(['site@example.com', 'zoe@example.com']);
    expect(notices[0].text).toContain('https://hunt.example/account/admin/organisations');
    await ask();
    expect(notices).toHaveLength(2);
    await call('DELETE', '/orgs/org_club/delete-request', cookies.ann);
    mailDown = true;
    expect((await ask()).status).toBe(200); // asked all the same
  });
});

describe('pictures nothing uses', () => {
  const upload = async (path = '/organiser/games/pics/media') => ((await call('POST', path, cookies.ann, { type: 'image/png', data: PNG })).json.url as string).split('/').pop()!;
  const left = async () => (await db.query<{ id: string }>('select id from media')).rows.map((r) => r.id).sort();
  const later = (days: number) => db.query('update media set unused_since = unused_since - make_interval(days => $1)', [days]);

  it('go after 30 days unused; anything in a draft, a published version, the Workshop or anywhere else stays', async () => {
    await call('POST', '/organiser/games', cookies.ann, { title: 'Pics', slug: 'pics' });
    const g = (await db.query<{ id: string }>("select id from games where slug = 'pics'")).rows[0].id;
    const [draft, published, puzzle, setup, loose] = [await upload(), await upload(), await upload('/organiser/workshop/media'), await upload(), await upload()];
    await db.query("update hunt_drafts set hunt = jsonb_set(hunt, '{sitePlan}', to_jsonb($2::text)) where game_id = $1", [g, `https://hunt.example/api/media/${draft}`]);
    await db.query("insert into hunt_versions (game_id, version, hunt) values ($1, 1, $2)", [g, JSON.stringify({ sitePlan: `/api/media/${published}`, stops: [] })]);
    await db.query("insert into workshop_puzzles (id, owner_id, puzzle) values ('lib_p', $1, $2)", [ids.ann, JSON.stringify({ picture: `/api/media/${puzzle}` })]);
    await db.query("insert into game_state (game_id, setup) values ($1, $2) on conflict (game_id) do update set setup = excluded.setup", [g, JSON.stringify([{ id: 's', photo: `/api/media/${setup}` }])]);
    expect(await clearUnusedPictures(db)).toBe(0); // only noticed
    await later(29);
    expect(await clearUnusedPictures(db)).toBe(0);
    await later(2);
    expect(await clearUnusedPictures(db)).toBe(1);
    expect(await left()).toEqual([draft, published, puzzle, setup].sort());
    expect(await left()).not.toContain(loose);
    // In the bin, a game still keeps its pictures.
    await call('DELETE', '/organiser/games/pics', cookies.ann, { confirm: 'pics' });
    await clearUnusedPictures(db); await later(60);
    expect(await clearUnusedPictures(db)).toBe(0);
  });

  it('start again from nothing when used in between', async () => {
    await call('POST', '/organiser/games', cookies.ann, { title: 'Pics', slug: 'pics' });
    const id = await upload();
    await clearUnusedPictures(db); await later(29);
    const use = (v: string) => db.query("update hunt_drafts set hunt = jsonb_set(hunt, '{sitePlan}', to_jsonb($1::text))", [v]);
    await use(`/api/media/${id}`);
    await clearUnusedPictures(db);
    await use('');
    await clearUnusedPictures(db); await later(5);
    expect(await clearUnusedPictures(db)).toBe(0);
    expect(await left()).toEqual([id]);
  });
});
