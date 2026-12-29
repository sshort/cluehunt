// The young people setting (organisations phase 5h): who sets it, what it stops, and that names,
// messages and locations go when they should, and nobody else's do.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDB } from '../test/fixtures/sedgeford';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { importDeviceGame } from './games';
import { testDb } from './testdb';
import { eraseOld } from './young';

let db: Db;
let app: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};
const mail: { to: string; token: string }[] = [];
const S = '/orgs/org_scouts';
let gameId = '';
let n = 0;
async function call(method: string, path: string, cookie = '', body?: unknown, extra: Record<string, string> = {}) {
  const res = await app.request(`/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...extra }, body: body !== undefined ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null), cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}
const young = (y: object, who = 'ann') => call('PATCH', S, cookies[who], { young: y });
const send = (kind: string, more: object = {}, who = 'ann') => call('POST', '/organiser/games/scout-hunt/events', cookies[who], { events: [{ id: `ev_${++n}`, t: Date.now(), kind, session: 'live', ...more }], sentAt: Date.now() });
const start = (who = 'ann', id = `ev_${++n}`) => send('wave', { data: { n: 1 }, id }, who);
const sync = async (slug = 'scout-hunt') => (await call('GET', `/organiser/games/${slug}/sync?after=0&version=0`, cookies[slug === 'scout-hunt' ? 'ann' : 'dee'])).json;
const joinTeam = async (name: string, slug = 'scout-hunt') => {
  const { json } = await call('GET', `/play/${slug}`);
  void json;
  return call('POST', `/play/${slug}/join`, '', { name, mode: 'team', teamCode: 'FOXES-1234-ABCD', starterKey: seedDB().draft.starterKey });
};
const withPhone = (token: string) => ({ authorization: `Bearer ${token}` });
/** A published hunt with one waiting team. */
async function game(slug: string, owner: string, org: string) {
  const d = seedDB();
  Object.assign(d, { teams: [], players: [], events: [] });
  const g = await db.tx((q) => importDeviceGame(q, d, slug, ids[owner], org));
  await db.query("insert into teams (game_id, id, name, code, wave, session) values ($1, 't_fox', 'Foxes', 'FOXES-1234-ABCD', 1, 'live')", [g.id]);
  return g.id;
}
const age = async (id: string, days: number) => {
  for (const [t, c] of [['events', 'received_at'], ['players', 'created_at'], ['past_runs', 'ended_at'], ['run_log', 'at']]) await db.query(`update ${t} set ${c} = ${c} - make_interval(days => $2) where game_id = $1`, [id, days]);
};

beforeAll(async () => {
  db = await testDb();
  app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(100, 60_000), sendInviteEmail: async (to, link) => { mail.push({ to, token: new URL(link).searchParams.get('token')! }); } });
  for (const who of ['site', 'ann', 'mel', 'dee']) {
    ids[who] = (await addOrganiser(db, `${who}@example.com`, who, PW)).id;
    cookies[who] = (await call('POST', '/auth/login', '', { email: `${who}@example.com`, password: PW })).cookie;
  }
}, 30_000);
afterAll(() => db.close());
beforeEach(async () => {
  for (const t of ['games', 'activity', 'invites', "orgs where id <> 'org_default'"]) await db.query(`delete from ${t}`);
  await db.query("insert into orgs (id, name, young) values ('org_scouts', 'Scouts', true)");
  await db.query("insert into org_members (org_id, organiser_id, role) values ('org_scouts', $1, 'admin'), ('org_scouts', $2, 'member')", [ids.ann, ids.mel]);
  gameId = await game('scout-hunt', 'ann', 'org_scouts');
});

describe('the setting', () => {
  it('is off for organisations already here, and defaults to two adults and 30 days', async () => {
    expect((await db.query("select young, young_second, young_days from orgs where id = 'org_default'")).rows[0]).toEqual({ young: false, young_second: 'block', young_days: 30 });
    const { id } = (await call('POST', '/auth/orgs', cookies.site, { name: 'Guides', email: 'site@example.com', young: true })).json;
    expect((await call('GET', `/orgs/${id}`, cookies.site)).json.young).toEqual({ on: true, second: 'block', days: 30 });
  });

  it('is set by the organisation’s admins, but only a site administrator turns it off', async () => {
    expect((await young({ days: 7 }, 'mel')).status).toBe(404);
    expect((await young({ second: 'warn', days: 7 })).status).toBe(200);
    expect((await call('GET', S, cookies.ann)).json.young).toEqual({ on: true, second: 'warn', days: 7 });
    expect((await call('GET', `${S}/activity`, cookies.ann)).json.entries[0].detail).toBe('changed the young people setting: a warning without two adults, names kept 7 days');
    for (const bad of [{ days: 0 }, { days: 366 }, { days: 1.5 }, { days: '7' }, { second: 'no' }, { on: 1 }]) expect([bad, (await young(bad)).status]).toEqual([bad, 400]);
    expect((await young({ on: false })).status).toBe(403);
    expect((await young({ on: false }, 'site')).status).toBe(200);
    expect((await young({ on: true })).status).toBe(200);
  });

  it('asks people to say they’re 18 or over before they get an account there', async () => {
    await call('POST', `${S}/invites`, cookies.ann, { email: 'new@example.com', role: 'member' });
    const { token } = mail.at(-1)!;
    expect((await call('POST', '/invites/look', '', { token })).json.young).toBe(true);
    expect((await call('POST', '/invites/accept', '', { token, name: 'New', password: PW })).status).toBe(400);
    expect((await db.query("select 1 from organisers where email = 'new@example.com'")).rows).toHaveLength(0);
    expect((await call('POST', '/invites/accept', '', { token, name: 'New', password: PW, adult: true })).status).toBe(200);
  });
});

describe('a hunt there', () => {
  it('needs two adults who can run it before it starts, unless it only warns', async () => {
    const id = `ev_${++n}`;
    expect((await start('ann', id)).json).toEqual({ stored: 0, refused: { ids: [id], reason: expect.stringMatching(/^Two adults/) } });
    expect((await sync()).game.young).toEqual({ second: 'block', days: 30, adults: 1, whereOk: null, admin: true });
    await call('PUT', '/organiser/games/scout-hunt/members', cookies.ann, { email: 'mel@example.com', role: 'crew' });
    expect((await start()).json.refused).toBeTruthy(); // Setup can't run it
    await call('PUT', '/organiser/games/scout-hunt/members', cookies.ann, { email: 'mel@example.com', role: 'gm' });
    await db.query('update organisers set suspended_at = now() where id = $1', [ids.mel]);
    expect((await start()).json.refused).toBeTruthy(); // nor a suspended account
    await db.query('update organisers set suspended_at = null where id = $1', [ids.mel]);
    const ok = `ev_${++n}`;
    expect((await start('mel', ok)).json).toEqual({ stored: 1 });
    // Once going, one of them leaving doesn't stop late teams, or a start sent twice.
    await db.query('delete from game_members where organiser_id = $1', [ids.mel]);
    expect((await start('ann', ok)).json.refused).toBeUndefined();
    expect((await send('wave', { data: { n: 2 } })).json).toEqual({ stored: 1 });
  });

  it('starts with one when set to warn', async () => {
    await young({ second: 'warn' });
    expect((await start()).json).toEqual({ stored: 1 });
  });

  it('is for teams: nobody joins or starts alone', async () => {
    await young({ second: 'warn' });
    expect((await call('GET', '/play/scout-hunt')).json.hunt.young).toBe(true);
    const alone = await call('POST', '/play/scout-hunt/join', '', { name: 'Sam', mode: 'solo', starterKey: seedDB().draft.starterKey });
    expect([alone.status, alone.json.error]).toEqual([400, 'Nobody plays this hunt alone. Ask the Games Master for a team code.']);
    expect((await joinTeam('Fox')).status).toBe(201);
    // Someone alone from before the setting was on.
    await db.query("insert into teams (game_id, id, name, code, wave, session) values ($1, 't_s', 'Sam', 'SOLO-AB12CD', 1, 'live')", [gameId]);
    await db.query("insert into players (game_id, id, team_id, name) values ($1, 'p_s', 't_s', 'Sam')", [gameId]);
    expect((await start()).json.refused.reason).toMatch(/^Nobody plays alone/);
    await db.query("delete from teams where id = 't_s'");
    expect((await start()).json).toEqual({ stored: 1 });
  });

  it('shares where teams are only once an organisation admin has said why', async () => {
    await young({ second: 'warn' });
    await db.query("update hunt_versions set hunt = hunt || '{\"trackTeams\": true}' where game_id = $1", [gameId]);
    await call('PUT', '/organiser/games/scout-hunt/members', cookies.ann, { email: 'mel@example.com', role: 'owner' });
    const { player, team, token } = (await joinTeam('Fox')).json;
    await start();
    const where = async () => {
      await call('POST', '/play/scout-hunt/events', '', { events: [{ id: `ev_${++n}`, t: Date.now(), kind: 'where', session: 'live', teamId: team.id, playerId: player.id, data: { lat: 51.3, lng: -0.9, acc: 10 } }] }, withPhone(token));
      return (await db.query("select 1 from events where game_id = $1 and kind = 'where'", [gameId])).rows.length;
    };
    const phone = async () => (await call('GET', '/play/scout-hunt', '', undefined, withPhone(token))).json.hunt.trackTeams;
    expect([await phone(), await where()]).toEqual([undefined, 0]);
    const allow = (who: string, reason: string | null) => call('PUT', '/organiser/games/scout-hunt/location', cookies[who], { reason });
    expect((await allow('mel', 'Big moor, poor signal')).status).toBe(403); // its owner, but not an admin
    expect((await allow('ann', ' ')).status).toBe(400);
    expect((await allow('ann', 'Big moor, poor signal')).status).toBe(200);
    expect([await phone(), await where()]).toEqual([true, 1]);
    expect((await call('GET', `${S}/activity`, cookies.ann)).json.entries[0].detail).toContain('Big moor, poor signal');
    await allow('ann', null);
    expect(await phone()).toBe(undefined);
  });

  it('shows organisers who wrote each message, and never players', async () => {
    await young({ second: 'warn' });
    const { token } = (await joinTeam('Fox')).json;
    await start();
    await send('gm_message', { teamId: 't_fox', data: { text: 'Well done', by: 'someone else' } });
    await send('announce', { data: { text: 'Lunch' } });
    const written = (evs: { kind: string; data?: object }[]) => evs.filter((e) => ['gm_message', 'announce'].includes(e.kind)).map((e) => e.data);
    expect(written((await sync()).events)).toEqual([{ text: 'Well done', by: 'ann' }, { text: 'Lunch', by: 'ann' }]);
    expect(written((await call('GET', '/play/scout-hunt', '', undefined, withPhone(token))).json.events)).toEqual([{ text: 'Well done' }, { text: 'Lunch' }]);
  });
});

/** Everything about one player that must go, in a hunt that has been played. */
async function played(slug: string, id: string, owner: string) {
  const { player, team, token } = (await joinTeam('Wilhelmina', slug)).json;
  const ev = (kind: string, data: object, extra: object = {}) => db.query('insert into events (game_id, id, t, kind, session, team_id, player_id, data) values ($1, $2, 5, $3, $4, $5, $6, $7)', [id, `x_${++n}`, kind, 'live', (extra as { team?: null }).team === null ? null : team.id, kind === 'gm_message' || kind === 'announce' || kind === 'gm_points' ? null : player.id, JSON.stringify(data)]);
  await ev('help', { text: 'Wilhelmina is stuck' });
  await ev('where', { lat: 51.31, lng: -0.91, acc: 9 });
  await ev('ping', { band: 'Warm', acc: 9, dist: 40, bearing: 90 });
  await ev('gm_message', { text: 'Hello Wilhelmina', by: owner });
  await ev('gm_points', { pts: 5, reason: 'Wilhelmina was kind' });
  await ev('announce', { text: 'Well done Wilhelmina' }, { team: null });
  await db.query("insert into run_log (game_id, kind, data) values ($1, 'late', '{\"player\":\"Wilhelmina\",\"team\":\"Foxes\",\"checkpoints\":[\"1\"]}')", [id]);
  await db.query('insert into past_runs (game_id, run, results) values ($1, 1, $2)', [id, JSON.stringify({ title: 'T', stops: 3, startedAt: 1, endedAt: 2, teams: [{ name: 'Wilhelmina', players: ['Wilhelmina'], score: 70, solved: 3, finished: true, finishedAt: 2, hintsUsed: 0, tieBreak: 'Ahead of Bo' }, { name: 'Bo', players: ['Bo'], score: 60, solved: 2, finished: false, finishedAt: null, hintsUsed: 0, tieBreak: 'Behind Wilhelmina' }] })]);
  return { player, token };
}
const everything = async (id: string) => JSON.stringify([
  (await db.query('select * from teams where game_id = $1', [id])).rows, (await db.query('select id, name from players where game_id = $1', [id])).rows, (await db.query('select data from events where game_id = $1', [id])).rows,
  (await db.query('select data from run_log where game_id = $1', [id])).rows, (await db.query('select results from past_runs where game_id = $1', [id])).rows,
]);

describe('names, messages and locations', () => {
  it('go once a team has been quiet for the organisation’s days; scores stay, and other organisations are left alone', async () => {
    const other = await game('dee-hunt', 'dee', 'org_default');
    const { token } = await played('scout-hunt', gameId, 'ann');
    await played('dee-hunt', other, 'dee');
    const cursor = (await sync()).cursor;
    await age(gameId, 29); await age(other, 400);
    expect(await eraseOld(db)).toBe(0);
    await age(gameId, 2);
    expect(await eraseOld(db)).toBe(2); // the team, and the past run
    const left = await everything(gameId);
    expect(left).not.toMatch(/Wilhelmina|Foxes|Bo\b|51\.31|bearing|"dist"/);
    expect(await everything(other)).toContain('Hello Wilhelmina');
    const s = await sync();
    expect([s.teams[0].name, s.players[0].name]).toEqual(['Team 1', 'Player 1']);
    expect(s.events.find((e: { kind: string }) => e.kind === 'gm_points').data).toEqual({ pts: 5, reason: '(erased)' });
    expect((await db.query<{ results: { teams: object[] } }>('select results from past_runs where game_id = $1', [gameId])).rows[0].results.teams[0]).toMatchObject({ name: 'Team 1', players: ['Player 1'], score: 70 });
    // Organisers' devices fetch the changed events again, and the phone is signed out.
    const again = (await call('GET', `/organiser/games/scout-hunt/sync?after=${cursor}&version=9`, cookies.ann)).json.events.map((e: { kind: string }) => e.kind).sort();
    expect(again).toEqual(['announce', 'gm_message', 'gm_points', 'help', 'ping', 'where']);
    expect((await call('GET', '/play/scout-hunt', '', undefined, withPhone(token))).status).toBe(403);
    expect(await eraseOld(db)).toBe(0); // once
  });

  it('wait for a team that’s still playing, and go again if it plays again', async () => {
    await played('scout-hunt', gameId, 'ann');
    await age(gameId, 40);
    await db.query("insert into events (game_id, id, t, kind, session, team_id) values ($1, 'fresh', 9, 'hint', 'live', 't_fox')", [gameId]);
    await db.query('delete from past_runs');
    expect(await eraseOld(db)).toBe(0);
    await age(gameId, 40);
    expect(await eraseOld(db)).toBe(1);
    await db.query("insert into players (game_id, id, team_id, name, created_at) values ($1, 'p_late', 't_fox', 'Latecomer', now() + interval '1 second')", [gameId]);
    await db.query("update teams set erased_at = now() - interval '60 days'"); await age(gameId, 40);
    expect(await eraseOld(db)).toBe(1);
    expect(await everything(gameId)).not.toContain('Latecomer');
  });

  it('of one player can be found and erased by the organisation’s admins, setting on or off', async () => {
    await db.query("update orgs set young = false where id = 'org_scouts'");
    const { player, token } = await played('scout-hunt', gameId, 'ann');
    const find = (name: string, who = 'ann') => call('POST', `${S}/players/find`, cookies[who], { name });
    expect([(await find('wil', 'mel')).status, (await find('wil', 'site')).status, (await find('wil', 'dee')).status, (await find('w')).status]).toEqual([404, 403, 404, 400]);
    expect((await find('%%')).json.players).toEqual([]);
    const found = (await find('wilhel')).json.players;
    expect(found).toMatchObject([{ playerId: player.id, name: 'Wilhelmina', team: 'Foxes' }, { run: 1, name: 'Wilhelmina', team: 'Wilhelmina' }]);
    expect((await call('POST', `${S}/players/erase`, cookies.site, found[0])).status).toBe(403);
    for (const f of found) expect((await call('POST', `${S}/players/erase`, cookies.ann, f)).status).toBe(200);
    expect((await find('wilhel')).json.players).toEqual([]);
    const left = await everything(gameId);
    // Only an announcement to everyone can still name them.
    expect(left.replace('Well done Wilhelmina', '')).not.toMatch(/Wilhelmina|51\.31/);
    expect(left).toContain('"score": 60'.replace(' ', ''));
    expect(left).toContain('Bo');
    expect((await call('GET', '/play/scout-hunt', '', undefined, withPhone(token))).status).toBe(403);
    expect(JSON.stringify((await call('GET', `${S}/activity`, cookies.ann)).json)).not.toContain('Wilhelmina');
    // Another organisation's player can't be reached through this one.
    const other = await game('dee-hunt', 'dee', 'org_default');
    const p = (await joinTeam('Bea', 'dee-hunt')).json.player;
    expect((await call('POST', `${S}/players/erase`, cookies.ann, { gameId: other, playerId: p.id })).status).toBe(404);
  });
});
