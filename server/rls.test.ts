// Organisations, phase 3: the database lock. With the app's own checks out of the way (queries run
// straight through asOrganiser), row-level security alone keeps an organiser to their own games,
// their organisations' Workshop and pictures, and an API key to its organisation. And the database
// login (players' phones, sign-in, migrations) is never bound by it.
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDB } from '../test/fixtures/sedgeford';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { importDeviceGame } from './games';
import { migrate } from './migrations';
import { asOrganiser, lockSwitch } from './scope';
import { testDb } from './testdb';

let db: Db;
let gameId = '';
const ids: Record<string, string> = {};
const PW = 'correct horse battery';

const locked = <T>(who: string | { id: string; keyOrg?: string | null }, fn: Parameters<typeof asOrganiser<T>>[2]) => asOrganiser(db, who, fn, true);
const count = async (q: { query: Db['query'] }, sql: string, params: unknown[] = []) => Number((await q.query<{ n: string }>(sql, params)).rows[0].n);

beforeAll(async () => {
  db = await testDb();
  for (const n of ['owner', 'outsider', 'clubadmin']) ids[n] = (await addOrganiser(db, `${n}@example.com`, n, PW)).id;
  gameId = (await db.tx((q) => importDeviceGame(q, seedDB(), 'locked-hunt', ids.owner))).id;
  await db.query("insert into workshop_puzzles (id, owner_id, puzzle) values ('lib_owner', $1, '{}')", [ids.owner]);
  // The outsider runs a club of their own, so they're not only in the default organisation.
  await db.query("insert into orgs (id, name) values ('org_club', 'Club')");
  await db.query("delete from org_members where organiser_id = $1", [ids.outsider]);
  await db.query("insert into org_members (org_id, organiser_id, role) values ('org_club', $1, 'admin')", [ids.outsider]);
}, 30_000);
afterAll(() => db.close());

describe('the database lock', () => {
  it('can be used by this login, and organiser routes run as its role', async () => {
    expect(await lockSwitch(db, true, () => {})()).toBe(true);
    expect(await locked(ids.owner, async (q) => (await q.query<{ u: string }>('select current_user as u')).rows[0].u)).toBe('cluehunt_organiser');
    // The app does the same with the lock on (CLUEHUNT_RLS=on, or here asked for directly).
    const app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(10, 60_000), rls: true });
    const res = await app.request('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'outsider@example.com', password: PW }) });
    const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
    const list = await app.request('/api/organiser/games', { headers: { cookie } });
    expect(list.status).toBe(200);
    expect((await list.json()).games).toEqual([]);
    // Proof the route ran as the role: with the role's access to games taken away, it fails.
    await db.query('revoke select on games from cluehunt_organiser');
    try {
      expect((await app.request('/api/organiser/games', { headers: { cookie } })).status).toBe(500);
    } finally {
      await db.query('grant select on games to cluehunt_organiser');
    }
  });

  it('shows an outsider none of a game’s rows, whatever the query asks for', async () => {
    await locked(ids.outsider, async (q) => {
      expect(await count(q, 'select count(*) as n from games where id = $1', [gameId])).toBe(0);
      for (const t of ['hunt_drafts', 'hunt_versions', 'teams', 'players', 'events', 'game_state', 'game_members', 'media']) {
        expect([t, await count(q, `select count(*) as n from ${t} where game_id = $1`, [gameId])]).toEqual([t, 0]);
      }
      expect(await count(q, "select count(*) as n from workshop_puzzles where id = 'lib_owner'")).toBe(0);
    });
    // While the owner sees them all.
    await locked(ids.owner, async (q) => {
      expect(await count(q, 'select count(*) as n from games where id = $1', [gameId])).toBe(1);
      expect(await count(q, 'select count(*) as n from teams where game_id = $1', [gameId])).toBeGreaterThan(0);
      expect(await count(q, "select count(*) as n from workshop_puzzles where id = 'lib_owner'")).toBe(1);
    });
  });

  it('refuses an outsider’s writes to a game: changes touch nothing, new rows are refused', async () => {
    await locked(ids.outsider, async (q) => {
      expect((await q.query("update games set title = 'mine' where id = $1 returning id", [gameId])).rows).toEqual([]);
      expect((await q.query("update hunt_drafts set hunt = '{}' where game_id = $1 returning game_id", [gameId])).rows).toEqual([]);
      expect((await q.query('delete from events where game_id = $1 returning id', [gameId])).rows).toEqual([]);
      expect((await q.query("delete from workshop_puzzles where id = 'lib_owner' returning id")).rows).toEqual([]);
    });
    await expect(locked(ids.outsider, (q) => q.query("insert into teams (game_id, id, name, code, session) values ($1, 't_x', 'X', 'XXXX-XXXX-XXXX', 'live')", [gameId]))).rejects.toThrow(/row-level security/);
    await expect(locked(ids.outsider, (q) => q.query("insert into game_members (game_id, organiser_id, role) values ($1, $2, 'owner')", [gameId, ids.outsider]))).rejects.toThrow(/row-level security/);
    expect(await count(db, "select count(*) as n from games where id = $1 and title = 'mine'", [gameId])).toBe(0);
  });

  it('lets an organisation’s admin in, and keeps an API key to its organisation', async () => {
    await db.query("insert into org_members (org_id, organiser_id, role) values ('org_club', $1, 'admin')", [ids.clubadmin]);
    await db.query("update games set org_id = 'org_club' where id = $1", [gameId]);
    await locked(ids.clubadmin, async (q) => expect(await count(q, 'select count(*) as n from teams where game_id = $1', [gameId])).toBeGreaterThan(0));
    // The owner is still on the game; their key for the default organisation no longer reaches it.
    await locked({ id: ids.owner, keyOrg: 'org_default' }, async (q) => expect(await count(q, 'select count(*) as n from teams where game_id = $1', [gameId])).toBe(0));
    await locked({ id: ids.owner }, async (q) => expect(await count(q, 'select count(*) as n from teams where game_id = $1', [gameId])).toBeGreaterThan(0));
    await db.query("update games set org_id = 'org_default' where id = $1", [gameId]);
  });

  it('never binds the database login', async () => {
    expect(await count(db, 'select count(*) as n from teams where game_id = $1', [gameId])).toBeGreaterThan(0);
    await asOrganiser(db, ids.outsider, async (q) => expect(await count(q, 'select count(*) as n from teams where game_id = $1', [gameId])).toBeGreaterThan(0), false);
  });

  it('stays off, and says why, where the login can’t switch to the role', async () => {
    const said: string[] = [];
    const noRole = { ...db, tx: <T>(fn: Parameters<Db['tx']>[0]) => db.tx((q) => fn({ ...q, query: (sql: string, p?: unknown[]) => (sql.startsWith('set local role') ? q.query('set local role no_such_role_here', p) : q.query(sql, p)) }) as Promise<T>) } as Db;
    expect(await lockSwitch(noRole, true, (m) => said.push(m))()).toBe(false);
    expect(said.join()).toMatch(/can't use the lock/);
  });
});

describe('on a database laid out like production’s', () => {
  // Tables in schema cluehunt, owned by a login that is no superuser and may not make roles.
  it('migrates without the role (lock off), then locks once a superuser has made it', async () => {
    const pg = new PGlite();
    const prod: Db = {
      query: (sql, params) => pg.query(sql, params) as never,
      exec: async (sql) => void (await pg.exec(sql)),
      tx: (fn) => pg.transaction((t) => fn({ query: (sql, params) => t.query(sql, params) as never, exec: async (sql) => void (await t.exec(sql)) })),
      close: () => pg.close(),
    };
    try {
      await pg.exec(`create role cluehunt login nosuperuser nocreaterole; create schema cluehunt authorization cluehunt;
        revoke all on schema public from public; set session authorization cluehunt; set search_path = cluehunt;`);
      expect(await migrate(prod)).toContain('022_row_level_security');
      expect(await lockSwitch(prod, true, () => {})()).toBe(false);

      await pg.exec('set session authorization postgres; create role cluehunt_organiser nologin; grant cluehunt_organiser to cluehunt; set session authorization cluehunt; set search_path = cluehunt;');
      expect(await migrate(prod)).toEqual([]); // nothing new to apply, but the role gets its grants
      expect(await lockSwitch(prod, true, () => {})()).toBe(true);

      const owner = (await addOrganiser(prod, 'owner@example.com', 'owner', PW)).id;
      const outsider = (await addOrganiser(prod, 'outsider@example.com', 'outsider', PW)).id;
      const id = (await asOrganiser(prod, owner, (q) => importDeviceGame(q, seedDB(), 'prod-hunt', owner), true)).id;
      const teams = (who: string) => asOrganiser(prod, who, (q) => count(q, 'select count(*) as n from teams where game_id = $1', [id]), true);
      expect(await teams(owner)).toBeGreaterThan(0);
      expect(await teams(outsider)).toBe(0);
    } finally {
      await pg.close();
    }
  }, 30_000);
});
