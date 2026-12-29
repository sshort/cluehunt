// Organisations, phase 1: migration 019 puts existing games, Workshop puzzles, pictures and API keys
// into organisations without changing what anyone can open, and new rows get one by themselves,
// including rows inserted by an API from before the migration (a deploy runs both for a moment).
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { migrate, MIGRATIONS } from './migrations';

const PW = 'correct horse battery';

function pgliteDb(): Db {
  const pg = new PGlite();
  return {
    query: (sql, params) => pg.query(sql, params) as never,
    exec: async (sql) => void (await pg.exec(sql)),
    tx: (fn) => pg.transaction((t) => fn({ query: (sql, params) => t.query(sql, params) as never, exec: async (sql) => void (await t.exec(sql)) })),
    close: () => pg.close(),
  };
}

/** A database as production has it before organisations: every migration up to 018. */
async function before019(db: Db) {
  await db.exec('create table schema_migrations (id text primary key, applied_at timestamptz not null default now())');
  for (const m of MIGRATIONS) {
    if (m.id >= '019') break;
    await db.exec(m.sql);
    await db.query('insert into schema_migrations (id) values ($1)', [m.id]);
  }
}

const one = async <T = Record<string, unknown>>(db: Db, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const orgOf = async (db: Db, table: string, id: string) => (await one<{ org_id: string | null }>(db, `select org_id from ${table} where id = $1`, [id]))?.org_id ?? null;

describe('migration 019 on existing data', () => {
  let db: Db;
  beforeAll(async () => {
    db = pgliteDb();
    await before019(db);
    const org = (id: string, email: string, name: string) => db.query('insert into organisers (id, email, name, password_hash) values ($1, $2, $3, $4)', [id, email, name, 'x']);
    await org('o_ann', 'ann@example.com', 'Ann');
    await org('o_bob', 'bob@example.com', '');
    await org('o_cat', 'cat@example.com', 'Cat'); // a Games Master on Ann's game: owns nothing
    await org('o_dan', 'dan@example.com', 'Dan'); // a Workshop puzzle only
    await org('o_eve', 'eve@example.com', 'Eve'); // an API key only
    await org('o_fay', 'fay@example.com', 'Fay'); // a Workshop picture left after its puzzle went
    const game = (id: string, slug: string, by: string | null) => db.query('insert into games (id, slug, title, created_by) values ($1, $2, $3, $4)', [id, slug, slug, by]);
    const member = (g: string, o: string, role: string) => db.query('insert into game_members (game_id, organiser_id, role) values ($1, $2, $3)', [g, o, role]);
    await game('g_ann', 'ann-hunt', 'o_ann');
    await member('g_ann', 'o_ann', 'owner');
    await member('g_ann', 'o_cat', 'gm');
    // Ann made it, then handed it to Bob and stayed on as an editor: it's Bob's now.
    await game('g_handed', 'handed-hunt', 'o_ann');
    await member('g_handed', 'o_ann', 'editor');
    await member('g_handed', 'o_bob', 'owner');
    await game('g_orphan', 'orphan-hunt', null); // imported with no owner
    await db.query("insert into workshop_puzzles (id, owner_id, puzzle) values ('lib_dan', 'o_dan', '{}')");
    await db.query("insert into api_keys (id, organiser_id, name, prefix, token_hash) values ('k_eve', 'o_eve', 'export', 'chk_x', 'h1')");
    const pic = (id: string, game: string | null, owner: string | null) =>
      db.query("insert into media (id, game_id, owner_id, content_type, bytes, size) values ($1, $2, $3, 'image/png', '\\x00', 1)", [id, game, owner]);
    await pic('m_game', 'g_handed', null);
    await pic('m_dan', null, 'o_dan');
    await pic('m_fay', null, 'o_fay');
    expect(await migrate(db)).toEqual(['019_organisations', '020_player_pictures']);
  });
  afterAll(() => db.close());

  it('gives an organisation to each person with something to put in it, named after them', async () => {
    const orgs = (await db.query<{ id: string; name: string }>('select id, name from orgs order by id')).rows;
    expect(orgs).toEqual([
      { id: 'org_o_ann', name: 'Ann' },
      { id: 'org_o_bob', name: 'bob@example.com' },
      { id: 'org_o_dan', name: 'Dan' },
      { id: 'org_o_eve', name: 'Eve' },
      { id: 'org_o_fay', name: 'Fay' },
    ]);
    const admins = (await db.query<{ org_id: string; organiser_id: string; role: string }>('select org_id, organiser_id, role from org_members order by org_id')).rows;
    expect(admins.every((m) => m.role === 'admin' && m.org_id === `org_${m.organiser_id}`)).toBe(true);
    expect(admins.map((m) => m.organiser_id)).not.toContain('o_cat');
  });

  it('puts each game with its owner, keeps game roles, and leaves an ownerless game alone', async () => {
    expect(await orgOf(db, 'games', 'g_ann')).toBe('org_o_ann');
    expect(await orgOf(db, 'games', 'g_handed')).toBe('org_o_bob');
    expect(await orgOf(db, 'games', 'g_orphan')).toBeNull();
    const roles = (await db.query('select game_id, organiser_id, role from game_members order by game_id, organiser_id')).rows;
    expect(roles).toEqual([
      { game_id: 'g_ann', organiser_id: 'o_ann', role: 'owner' },
      { game_id: 'g_ann', organiser_id: 'o_cat', role: 'gm' },
      { game_id: 'g_handed', organiser_id: 'o_ann', role: 'editor' },
      { game_id: 'g_handed', organiser_id: 'o_bob', role: 'owner' },
    ]);
    expect((await db.query('select slug from games order by slug')).rows.map((r) => r.slug)).toEqual(['ann-hunt', 'handed-hunt', 'orphan-hunt']);
  });

  it('puts Workshop puzzles, pictures and API keys with their owners', async () => {
    expect(await orgOf(db, 'workshop_puzzles', 'lib_dan')).toBe('org_o_dan');
    expect(await orgOf(db, 'api_keys', 'k_eve')).toBe('org_o_eve');
    expect(await orgOf(db, 'media', 'm_game')).toBe('org_o_bob'); // its game's, not whoever uploaded it
    expect(await orgOf(db, 'media', 'm_dan')).toBe('org_o_dan');
    expect(await orgOf(db, 'media', 'm_fay')).toBe('org_o_fay');
  });

  it('fills in what an API from before the migration inserts', async () => {
    await db.query("insert into games (id, slug, title, created_by) values ('g_old', 'old-api', 'Old API', 'o_ann')");
    expect(await orgOf(db, 'games', 'g_old')).toBe('org_o_ann');
    // Cat had nothing, so their first game makes their organisation.
    await db.query("insert into games (id, slug, title, created_by) values ('g_cat', 'cat-hunt', 'Cat', 'o_cat')");
    expect(await orgOf(db, 'games', 'g_cat')).toBe('org_o_cat');
    expect(await one(db, "select role from org_members where organiser_id = 'o_cat'")).toEqual({ role: 'admin' });
    await db.query("insert into media (id, game_id, content_type, bytes, size) values ('m_old', 'g_ann', 'image/png', '\\x00', 1)");
    expect(await orgOf(db, 'media', 'm_old')).toBe('org_o_ann');
    // An organisation given explicitly is kept.
    await db.query("insert into games (id, slug, title, created_by, org_id) values ('g_set', 'set-org', 'Set', 'o_cat', 'org_o_ann')");
    expect(await orgOf(db, 'games', 'g_set')).toBe('org_o_ann');
  });
});

describe('new rows through the app', () => {
  let db: Db;
  let app: ReturnType<typeof createApp>;
  let cookie = '';
  let gwenId = '';
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(`/api${path}`, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const text = await res.text();
    return { status: res.status, json: text ? JSON.parse(text) : null };
  };
  beforeAll(async () => {
    db = pgliteDb();
    await migrate(db);
    app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(10, 60_000) });
    gwenId = (await addOrganiser(db, 'gwen@example.com', 'Gwen', PW)).id;
    const res = await app.request('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'gwen@example.com', password: PW }) });
    cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  });
  afterAll(() => db.close());

  it('a new account has no organisation until it makes something', async () => {
    expect((await db.query('select 1 from org_members where organiser_id = $1', [gwenId])).rows).toEqual([]);
  });

  it('puts a new game, its pictures, Workshop puzzles and API keys in the maker’s one organisation', async () => {
    expect((await call('POST', '/organiser/games', { title: 'First', slug: 'gwen-first' })).status).toBe(201);
    expect((await call('POST', '/organiser/games', { title: 'Second', slug: 'gwen-second' })).status).toBe(201);
    const games = (await db.query<{ org_id: string }>("select org_id from games where slug like 'gwen-%'")).rows;
    expect(games.map((g) => g.org_id)).toEqual([`org_${gwenId}`, `org_${gwenId}`]);
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect((await call('POST', '/organiser/games/gwen-first/media', { type: 'image/png', data: png })).status).toBe(201);
    expect((await call('POST', '/organiser/workshop', { puzzle: { kind: 'scytale', name: 'Wrap', diameterMm: 8, object: 'a pencil', answer: 'stocks', seed: 'abc' } })).status).toBe(201);
    expect((await call('POST', '/auth/api-keys', { name: 'export' })).status).toBe(201);
    const orgIds = async (t: string, col: string) => (await db.query<{ org_id: string }>(`select org_id from ${t} where ${col} = $1`, [gwenId])).rows.map((r) => r.org_id);
    expect(await orgIds('media', 'created_by')).toEqual([`org_${gwenId}`]);
    expect(await orgIds('workshop_puzzles', 'owner_id')).toEqual([`org_${gwenId}`]);
    expect(await orgIds('api_keys', 'organiser_id')).toEqual([`org_${gwenId}`]);
    expect((await db.query('select org_id from org_members where organiser_id = $1', [gwenId])).rows).toEqual([{ org_id: `org_${gwenId}` }]);
  });

  it('keeps a demo copy in the original game’s organisation', async () => {
    await db.query("insert into orgs (id, name) values ('org_club', 'The club')");
    await db.query("update games set org_id = 'org_club' where slug = 'gwen-second'");
    expect((await call('POST', '/organiser/games/gwen-second/copy-as-demo', { slug: 'gwen-second-demo' })).status).toBe(201);
    expect(await orgOf(db, 'games', (await one<{ id: string }>(db, "select id from games where slug = 'gwen-second-demo'"))!.id)).toBe('org_club');
  });
});

describe('phase 2: who can open what', () => {
  let db: Db;
  let app: ReturnType<typeof createApp>;
  const cookies: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const call = async (method: string, path: string, auth: { cookie?: string; key?: string }, body?: unknown) => {
    const headers: Record<string, string> = { ...(auth.cookie ? { cookie: auth.cookie } : {}), ...(auth.key ? { authorization: `Bearer ${auth.key}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) };
    const res = await app.request(`/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const text = await res.text();
    return { status: res.status, json: text ? JSON.parse(text) : null };
  };
  const slugs = async (auth: { cookie?: string; key?: string }) => ((await call('GET', '/organiser/games', auth)).json.games as { slug: string; role: string }[]).map((g) => `${g.slug}:${g.role}`);
  beforeAll(async () => {
    db = pgliteDb();
    await migrate(db);
    app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(20, 60_000) });
    for (const n of ['hana', 'ivan', 'jade']) {
      ids[n] = (await addOrganiser(db, `${n}@example.com`, n, PW)).id;
      const res = await app.request('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `${n}@example.com`, password: PW }) });
      cookies[n] = (res.headers.get('set-cookie') ?? '').split(';')[0];
    }
    // Hana's hunt is in her own organisation; Ivan's club hunt in his.
    expect((await call('POST', '/organiser/games', { cookie: cookies.hana }, { title: 'Hana', slug: 'hana-hunt' })).status).toBe(201);
    expect((await call('POST', '/organiser/games', { cookie: cookies.ivan }, { title: 'Club', slug: 'club-hunt' })).status).toBe(201);
  });
  afterAll(() => db.close());

  it('an organisation’s admin opens every game in it as owner, without being on the game', async () => {
    await db.query("insert into org_members (org_id, organiser_id, role) values ($1, $2, 'admin')", [`org_${ids.ivan}`, ids.jade]);
    expect(await slugs({ cookie: cookies.jade })).toEqual(['club-hunt:owner']);
    expect((await call('GET', '/organiser/games/club-hunt', { cookie: cookies.jade })).status).toBe(200);
    expect((await call('GET', '/organiser/games/hana-hunt', { cookie: cookies.jade })).status).toBe(404);
  });

  it('a member only opens the games they are on, with their game role', async () => {
    await db.query("insert into org_members (org_id, organiser_id, role) values ($1, $2, 'member')", [`org_${ids.ivan}`, ids.hana]);
    expect(await slugs({ cookie: cookies.hana })).toEqual(['hana-hunt:owner']);
    expect((await call('GET', '/organiser/games/club-hunt', { cookie: cookies.hana })).status).toBe(404);
    expect((await call('PUT', '/organiser/games/club-hunt/members', { cookie: cookies.ivan }, { email: 'hana@example.com', role: 'gm' })).status).toBe(200);
    expect(await slugs({ cookie: cookies.hana })).toEqual(['hana-hunt:owner', 'club-hunt:gm']);
    expect((await call('GET', '/organiser/games/club-hunt', { cookie: cookies.hana })).status).toBe(200);
  });

  it('an API key works for its own organisation only, even where its owner is on a game elsewhere', async () => {
    const made = await call('POST', '/auth/api-keys', { cookie: cookies.hana }, { name: 'export', canEdit: true });
    expect(made.status).toBe(201);
    const key = made.json.key as string;
    expect(await slugs({ key })).toEqual(['hana-hunt:owner']);
    expect((await call('GET', '/organiser/games/club-hunt', { key })).status).toBe(404);
    expect((await call('GET', '/organiser/games/club-hunt/export', { key })).status).toBe(404);
    expect((await call('PUT', '/organiser/games/club-hunt/draft', { key }, { hunt: {} })).status).toBe(404);
    // A game it makes lands in its organisation.
    expect((await call('POST', '/organiser/games', { key }, { title: 'By key', slug: 'by-key' })).status).toBe(201);
    expect(await orgOf(db, 'games', (await one<{ id: string }>(db, "select id from games where slug = 'by-key'"))!.id)).toBe(`org_${ids.hana}`);
    // Signed in, Hana still has both.
    expect(await slugs({ cookie: cookies.hana })).toEqual(['hana-hunt:owner', 'club-hunt:gm', 'by-key:owner']);
  });
});
