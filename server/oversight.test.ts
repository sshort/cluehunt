// Site administrators' lists (organisations phase 5b): what they show, what they never show, and
// that seeing a game's name doesn't become a way into its answers.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDB } from '../test/fixtures/sedgeford';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { importDeviceGame } from './games';
import { testDb } from './testdb';

let db: Db;
let app: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};
const mail: { to: string; token: string; place: string }[] = [];
let gameId = '';
async function call(method: string, path: string, cookie = '', body?: unknown) {
  const res = await app.request(`/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, text, json: text ? JSON.parse(text) : null, cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}
const game = async () => (await call('GET', '/auth/games', cookies.site)).json.games.find((g: { id: string }) => g.id === gameId);

beforeAll(async () => {
  db = await testDb();
  app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(100, 60_000), sendInviteEmail: async (to, link, _by, place) => { mail.push({ to, token: new URL(link).searchParams.get('token')!, place }); } });
  for (const n of ['site', 'olive', 'ed']) {
    ids[n] = (await addOrganiser(db, `${n}@example.com`, n, PW)).id;
    if (n !== 'ed') cookies[n] = (await call('POST', '/auth/login', '', { email: `${n}@example.com`, password: PW })).cookie;
  }
  gameId = (await db.tx((q) => importDeviceGame(q, seedDB(), 'olive-hunt', ids.olive))).id;
}, 30_000);
afterAll(() => db.close());

describe('the site administrator’s lists', () => {
  it('are for site administrators only', async () => {
    for (const [m, p, b] of [['GET', '/auth/orgs'], ['POST', '/auth/orgs', { name: 'X', email: 'x@example.com' }], ['GET', '/auth/games'], ['POST', `/auth/games/${gameId}/restore`, {}], ['PUT', `/auth/games/${gameId}/owner`, { email: 'ed@example.com' }]] as [string, string, unknown?][]) {
      expect([p, (await call(m, p, cookies.olive, b)).status]).toEqual([p, 403]);
      expect([p, (await call(m, p, '', b)).status]).toEqual([p, 401]);
    }
  });

  it('show a game’s name, status and people, never its contents or players', async () => {
    const r = await call('GET', '/auth/games', cookies.site);
    const g = await game();
    expect(g).toMatchObject({ slug: 'olive-hunt', org: 'Cluehunt', owners: ['olive'], ownerless: false, deletedAt: null });
    expect(Object.keys(g).sort()).toEqual(['bytes', 'createdAt', 'deletedAt', 'demo', 'id', 'lastActivityAt', 'org', 'orgId', 'ownerless', 'owners', 'run', 'slug', 'title', 'version']);
    const hunt = seedDB().draft;
    for (const s of hunt.stops) if (s.code && s.code.length > 3) expect(r.text).not.toContain(s.code);
    for (const p of seedDB().players) expect(r.text).not.toContain(`"${p.name}"`);
    // And knowing it's there doesn't open it.
    expect((await call('GET', '/organiser/games/olive-hunt', cookies.site)).status).toBe(404);
  });

  it('find, filter and page the games, and always count every running one', async () => {
    const made: string[] = [];
    const list = async (query: string) => (await call('GET', `/auth/games?${query}`, cookies.site)).json;
    const base = (await list('')).running;
    await db.query("insert into orgs (id, name) values ('org_other', 'Other Club')");
    await db.query("insert into games (id, slug, title, org_id, created_at) select 'many' || n, 'many-' || n, 'Many ' || n, 'org_other', now() - n * interval '1 day' from generate_series(1, 60) n");
    // The oldest is live, so by newest it's on the second page.
    await db.query("insert into hunt_versions (game_id, version, hunt) values ('many60', 1, '{}')");
    await db.query("insert into events (game_id, id, t, kind, session, data) values ('many60', 'w', 1, 'wave', 'live', '{}')");
    const first = await list('');
    expect(first).toMatchObject({ page: 1, pages: 2, matched: 61, total: 61, running: base + 1 });
    expect(first.games).toHaveLength(50);
    expect(first.games.slice(0, base + 1).map((g: { slug: string }) => g.slug)).toContain('many-60');
    const newest = await list('sort=newest');
    expect(newest.games.map((g: { slug: string }) => g.slug)).not.toContain('many-60');
    expect(newest.running).toBe(base + 1);
    for (const g of [...newest.games, ...(await list('sort=newest&page=2')).games]) made.push(g.slug);
    expect(new Set(made).size).toBe(61);
    expect(await list('org=org_other&text=many%201&sort=name')).toMatchObject({ matched: 15, pages: 1, running: base + 1 });
    expect(await list('org=org_other&show=live')).toMatchObject({ matched: 1, games: [{ slug: 'many-60', orgId: 'org_other' }] });
    expect(await list('show=ownerless')).toMatchObject({ matched: 60 });
    expect(await list('org=org_other&page=99')).toMatchObject({ page: 2 });
    expect(await list('sort=drop&show=constructor&page=-1')).toMatchObject({ page: 1, matched: 61 });
    await db.query("delete from games where org_id = 'org_other'");
    await db.query("delete from orgs where id = 'org_other'");
  });

  it('say when each account last signed in', async () => {
    const a = (await call('GET', '/auth/accounts', cookies.site)).json.accounts as { email: string; lastSignInAt: string | null }[];
    expect(a.map((x) => [x.email, !!x.lastSignInAt])).toEqual([['site@example.com', true], ['olive@example.com', true], ['ed@example.com', false]]);
  });
});

describe('a new organisation', () => {
  it('invites its first admin, who starts with nothing from anyone else’s', async () => {
    const r = await call('POST', '/auth/orgs', cookies.site, { name: 'River Scouts', email: 'akela@example.com' });
    expect([r.status, r.json]).toEqual([201, { id: expect.stringMatching(/^org_/), invited: 'akela@example.com', emailed: true }]);
    expect(mail[0]).toMatchObject({ to: 'akela@example.com', place: 'River Scouts' });
    const akela = (await call('POST', '/invites/accept', '', { token: mail[0].token, name: 'Akela', password: PW })).cookie;
    expect((await call('GET', '/auth/me', akela)).json.organiser.orgs).toEqual([{ id: r.json.id, name: 'River Scouts', role: 'admin' }]);
    expect((await call('GET', '/organiser/games', akela)).json.games).toEqual([]);
    expect((await call('GET', `/orgs/org_default`, akela)).status).toBe(404);
    expect((await call('POST', '/auth/orgs', cookies.site, { name: 'river scouts', email: 'b@example.com' })).status).toBe(409);
    const list = (await call('GET', '/auth/orgs', cookies.site)).json;
    expect(list.lock).toBe(true);
    expect(list.orgs.map((o: { name: string; members: number; games: number; admins: string[] }) => [o.name, o.members, o.games, o.admins])).toEqual([['Cluehunt', 3, 1, []], ['River Scouts', 1, 0, ['Akela']]]);
  });

  it('is the administrator’s own when they give their own email', async () => {
    const r = await call('POST', '/auth/orgs', cookies.site, { name: 'Mine', email: 'Site@example.com' });
    expect(r.json).toEqual({ id: expect.any(String) });
    expect((await call('GET', '/auth/me', cookies.site)).json.organiser.orgs).toContainEqual({ id: r.json.id, name: 'Mine', role: 'admin' });
  });
});

describe('rescuing a game', () => {
  const give = (email: string) => call('PUT', `/auth/games/${gameId}/owner`, cookies.site, { email });
  it('gives one nobody can run a new owner, from its organisation, not the administrator', async () => {
    expect((await give('ed@example.com')).status).toBe(409); // Olive is there
    await call('PUT', `/auth/accounts/${ids.olive}`, cookies.site, { suspended: true });
    expect((await game()).ownerless).toBe(true);
    expect((await give('site@example.com')).status).toBe(403);
    expect((await give('akela@example.com')).status).toBe(404); // another organisation's
    expect((await give('ed@example.com')).status).toBe(200);
    expect(await game()).toMatchObject({ ownerless: false, owners: ['olive', 'ed'] });
  });

  it('puts a deleted one back', async () => {
    const ed = (await call('POST', '/auth/login', '', { email: 'ed@example.com', password: PW })).cookie;
    expect((await call('POST', `/auth/games/${gameId}/restore`, cookies.site, {})).status).toBe(404);
    await call('DELETE', '/organiser/games/olive-hunt', ed, { confirm: 'olive-hunt' });
    expect((await game()).deletedAt).not.toBeNull();
    expect((await call('POST', `/auth/games/${gameId}/restore`, cookies.site, {})).status).toBe(200);
    expect((await call('GET', '/organiser/games/olive-hunt', ed)).status).toBe(200);
  });
});
