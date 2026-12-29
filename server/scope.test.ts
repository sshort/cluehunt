// Organisers only reach their own games. Every route under /organiser/games/:slug is tried by an
// organiser who isn't on the game: the list comes from the app's own route table, so a route
// added later is tried too, without anyone remembering to add it here. These become the
// cross-organisation tests once games belong to organisations (docs/BUILD_PLAN.md → Organisations).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDB } from '../test/fixtures/sedgeford';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { importDeviceGame } from './games';
import { asOrganiser, ORGANISER_SETTING } from './scope';
import { testDb } from './testdb';

let db: Db;
let app: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
let ownerCookie = '';
let outsiderCookie = '';

async function call(method: string, path: string, opts: { body?: unknown; cookie?: string } = {}) {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(opts.cookie ? { cookie: opts.cookie } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, text };
}

async function login(email: string): Promise<string> {
  const res = await app.request('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW }) });
  expect(res.status).toBe(200);
  return (res.headers.get('set-cookie') ?? '').split(';')[0];
}

/** What an outsider could change: compared before and after the sweep. */
async function snapshot(gameId: string) {
  const one = async (sql: string) => JSON.stringify((await db.query(sql, [gameId])).rows);
  return {
    game: await one('select slug, title, tags, live_epoch from games where id = $1'),
    members: await one('select organiser_id, role from game_members where game_id = $1 order by organiser_id'),
    invites: await one('select email, role from invites where game_id = $1'),
    draft: await one('select saved_at from hunt_drafts where game_id = $1'),
    versions: await one('select version from hunt_versions where game_id = $1 order by version'),
    teams: await one('select id, name from teams where game_id = $1 order by id'),
    players: await one('select id, token_hash from players where game_id = $1 order by id'),
    events: await one('select count(*) from events where game_id = $1'),
    state: await one('select updated_at from game_state where game_id = $1'),
    runs: await one('select run from past_runs where game_id = $1'),
  };
}

beforeAll(async () => {
  db = await testDb();
  app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(100, 60_000) });
  const owner = await addOrganiser(db, 'owner@example.com', 'Olive Owner', PW);
  await addOrganiser(db, 'outsider@example.com', 'Otto Outsider', PW);
  await db.tx((q) => importDeviceGame(q, seedDB(), 'private-hunt', owner.id));
  ownerCookie = await login('owner@example.com');
  outsiderCookie = await login('outsider@example.com');
});
afterAll(() => db.close());

describe('asOrganiser', () => {
  it('names the organiser inside its transaction only', async () => {
    const inside = await asOrganiser(db, 'o_123', async (q) => (await q.query<{ v: string }>('select current_setting($1, true) as v', [ORGANISER_SETTING])).rows[0].v);
    expect(inside).toBe('o_123');
    const after = (await db.query<{ v: string | null }>('select current_setting($1, true) as v', [ORGANISER_SETTING])).rows[0].v;
    expect(after || null).toBeNull();
  });
  it('rolls back with the route when it fails', async () => {
    await expect(asOrganiser(db, 'o_123', async (q) => {
      await q.query("update games set title = 'changed' where slug = 'private-hunt'");
      throw new Error('boom');
    })).rejects.toThrow('boom');
    expect((await db.query<{ title: string }>("select title from games where slug = 'private-hunt'")).rows[0].title).not.toBe('changed');
  });
});

describe('an organiser who isn’t on a game', () => {
  const gameRoutes = () => {
    const seen = new Set<string>();
    return app.routes
      .filter((r) => r.method !== 'ALL' && r.path.startsWith('/api/organiser/games/:slug'))
      .filter((r) => !seen.has(`${r.method} ${r.path}`) && !!seen.add(`${r.method} ${r.path}`));
  };

  it('finds the routes to try', () => {
    // A floor, not the exact count: a new route is tried automatically.
    expect(gameRoutes().length).toBeGreaterThanOrEqual(25);
  });

  it('is refused on every route under /organiser/games/:slug, and changes nothing', async () => {
    const gameId = (await db.query<{ id: string }>("select id from games where slug = 'private-hunt'")).rows[0].id;
    const before = await snapshot(gameId);
    const teamId = (await db.query<{ id: string }>('select id from teams where game_id = $1 limit 1', [gameId])).rows[0]?.id ?? 't1';
    const playerId = (await db.query<{ id: string }>('select id from players where game_id = $1 limit 1', [gameId])).rows[0]?.id ?? 'p1';
    const outsiderId = (await db.query<{ id: string }>("select id from organisers where email = 'outsider@example.com'")).rows[0].id;
    // Bodies that would pass each route's own checks, so the refusal comes from the game check.
    const bodies: Record<string, unknown> = {
      'PUT /api/organiser/games/:slug/members': { email: 'outsider@example.com', role: 'owner' },
      'POST /api/organiser/games/:slug/invites': { email: 'outsider@example.com', role: 'owner' },
      'PATCH /api/organiser/games/:slug': { slug: 'taken-over' },
      'DELETE /api/organiser/games/:slug': { confirm: 'private-hunt' },
      'PUT /api/organiser/games/:slug/tags': { tags: ['mine'] },
      'POST /api/organiser/games/:slug/copy-as-demo': { slug: 'stolen-copy' },
      'POST /api/organiser/games/:slug/reset-live': {},
      'POST /api/organiser/games/:slug/web-picture': { url: 'https://example.com/a.png' },
    };
    const refused: string[] = [];
    const wrong: string[] = [];
    for (const r of gameRoutes()) {
      const path = r.path
        .replace(/^\/api/, '')
        .replace(':slug', 'private-hunt')
        .replace(':teamId', teamId)
        .replace(':playerId', playerId)
        .replace(':stopId', 's1')
        .replace(':organiserId', outsiderId);
      const key = `${r.method} ${r.path}`;
      const body = r.method === 'GET' ? undefined : (bodies[key] ?? {});
      const res = await call(r.method, path, { body, cookie: outsiderCookie });
      if (res.status === 404 && /No such game/.test(res.text)) refused.push(key);
      else wrong.push(`${key} → ${res.status} ${res.text.slice(0, 120)}`);
    }
    expect(wrong).toEqual([]);
    expect(refused.length).toBe(gameRoutes().length);
    expect(await snapshot(gameId)).toEqual(before);
    // And the copy-as-demo or slug change didn't make a game somewhere else.
    expect((await db.query("select 1 from games where slug in ('taken-over', 'stolen-copy')")).rows).toEqual([]);
  });

  it('doesn’t see the game in their list, and its owner still does', async () => {
    const theirs = JSON.parse((await call('GET', '/organiser/games', { cookie: outsiderCookie })).text);
    expect(theirs.games.map((g: { slug: string }) => g.slug)).not.toContain('private-hunt');
    const owners = JSON.parse((await call('GET', '/organiser/games', { cookie: ownerCookie })).text);
    expect(owners.games.map((g: { slug: string }) => g.slug)).toContain('private-hunt');
  });

});
