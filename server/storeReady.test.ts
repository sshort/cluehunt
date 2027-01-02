// What the app stores ask of a game with names and messages in it: words kept out, problems reported and
// dealt with, a player's own details deleted, and a demo hunt anyone can play.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDB } from '../test/fixtures/sedgeford';
import { solve } from '../src/shared/challenges';
import * as E from '../src/shared/engine';
import { huntIssues } from '../src/shared/issues';
import type { HuntEvent, Team } from '../src/shared/types';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { clearDemo, demoHunt, ensureDemo } from './demo';
import { importDeviceGame } from './games';
import { clearOldReports } from './reports';
import { testDb } from './testdb';

let db: Db;
let app: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
const cookies: Record<string, string> = {};
const mail: { to: string; text: string }[] = [];
const KEY = seedDB().draft.starterKey;
async function call(method: string, path: string, { cookie = '', token = '', body }: { cookie?: string; token?: string; body?: unknown } = {}) {
  const res = await app.request(`/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null), cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}
const join = (name: string, more: object = {}, slug = 'hunt-one') => call('POST', `/play/${slug}/join`, { body: { name, mode: 'solo', starterKey: KEY, ...more } });
const rude = 'fuvg'.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97));
let n = 0;
const event = (p: { player: { id: string; teamId: string } }, kind: string, more: object = {}) => ({ id: `ev_${++n}_x`, t: Date.now(), kind, session: 'live', teamId: p.player.teamId, playerId: p.player.id, ...more });

beforeAll(async () => {
  db = await testDb();
  app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(100, 60_000), sendNotice: async (to, _s, text) => { mail.push({ to, text }); } });
  for (const who of ['site', 'gm', 'other']) {
    const o = await addOrganiser(db, `${who}@example.com`, who, PW);
    cookies[who] = (await call('POST', '/auth/login', { body: { email: `${who}@example.com`, password: PW } })).cookie;
    if (who === 'gm') {
      const d = seedDB();
      Object.assign(d, { teams: [], players: [], events: [] });
      await db.tx((q) => importDeviceGame(q, d, 'hunt-one', o.id));
    }
  }
}, 30_000);
afterAll(() => db.close());

describe('names and messages', () => {
  it('turns down an offensive name, with any way of joining, but lets somebody already playing carry on', async () => {
    expect(await join(rude)).toMatchObject({ status: 400, json: { error: expect.stringMatching(/different name/) } });
    const p = (await join('Robin')).json;
    expect((await join(rude, { mode: 'rejoin', teamCode: p.team.code })).json.player.name).toBe('Robin');
  });

  it('stars out a rude word in a message, which still arrives', async () => {
    const p = (await join('Ash')).json;
    const sent = await call('POST', '/play/hunt-one/events', { token: p.token, body: { events: [event(p, 'help', { data: { text: `Oh ${rude}, we’re lost` } })] } });
    expect(sent.json).toEqual({ stored: 1 });
    expect((await db.query<{ data: object }>("select data from events where kind = 'help' and player_id = $1", [p.player.id])).rows[0].data).toEqual({ text: 'Oh ****, we’re lost' });
  });
});

describe('reporting a problem', () => {
  it('reaches the Games Master and the site administrators, who can deal with it, and nobody else', async () => {
    await call('PUT', '/site/privacy', { cookie: cookies.site, body: { operatorName: 'Us', contactEmail: 'us@example.com', deletionNote: 'We delete things when you ask us to.' } });
    const [a, b] = [(await join('Kit')).json, (await join('Mo')).json];
    expect((await call('POST', '/play/hunt-one/report', { body: { text: 'Hello there' } })).status).toBe(403);
    expect((await call('POST', '/play/hunt-one/report', { token: a.token, body: { text: ' ' } })).status).toBe(400);
    expect((await call('POST', '/play/hunt-one/report', { token: a.token, body: { playerId: b.player.id, text: 'Rude name' } })).status).toBe(201);
    expect(mail).toEqual([{ to: 'us@example.com', text: expect.not.stringMatching(/Kit|Mo|Rude/) }]);

    const list = (await call('GET', '/organiser/games/hunt-one/reports', { cookie: cookies.gm })).json.reports;
    expect(list).toMatchObject([{ by: 'Kit', about: 'Mo', text: 'Rude name', done: null, slug: 'hunt-one' }]);
    expect((await call('GET', '/site/reports', { cookie: cookies.site })).json.reports).toEqual(list);
    expect((await call('GET', '/site/reports', { cookie: cookies.gm })).status).toBe(403);
    expect((await call('GET', '/organiser/games/hunt-one/reports', { cookie: cookies.other })).status).toBe(404);
    expect((await call('POST', `/organiser/games/hunt-one/reports/${list[0].id}/done`, { cookie: cookies.other })).status).toBe(404);

    expect((await call('POST', `/organiser/games/hunt-one/reports/${list[0].id}/done`, { cookie: cookies.gm })).status).toBe(200);
    expect((await call('GET', '/site/reports', { cookie: cookies.site })).json.reports[0].done).toBe('gm');
    expect((await call('POST', `/site/reports/${list[0].id}/done`, { cookie: cookies.site })).status).toBe(404);
  });

  it('is deleted after 90 days', async () => {
    expect(await clearOldReports(db)).toBe(0);
    await db.query("update reports set at = at - interval '91 days'");
    expect(await clearOldReports(db)).toBeGreaterThan(0);
  });
});

describe('deleting your own details', () => {
  it('takes the name, messages and reports away, signs the phone out, and leaves everybody else alone', async () => {
    const [a, b] = [(await join('Wilhelmina')).json, (await join('Bernard')).json];
    await call('POST', '/play/hunt-one/events', { token: a.token, body: { events: [event(a, 'help', { data: { text: 'It’s Wilhelmina' } })] } });
    await call('POST', '/play/hunt-one/report', { token: a.token, body: { playerId: b.player.id, text: 'From Wilhelmina' } });
    await call('POST', '/play/hunt-one/report', { token: b.token, body: { playerId: a.player.id, text: 'Not nice' } });
    expect((await call('POST', '/play/hunt-one/erase')).status).toBe(403);
    expect((await call('POST', '/play/hunt-one/erase', { token: a.token })).json).toEqual({ ok: true });
    const all = JSON.stringify(await Promise.all(['players', 'teams', 'events', 'reports'].map(async (t) => (await db.query(`select * from ${t}`)).rows)));
    expect(all).not.toContain('Wilhelmina');
    expect(all).toContain('Bernard');
    expect(all).toContain('Not nice');
    expect((await call('GET', '/play/hunt-one/events?after=0', { token: a.token })).status).toBe(403);
    expect((await call('GET', '/play/hunt-one/events?after=0', { token: b.token })).status).toBe(200);
  });
});

describe('the demo hunt', () => {
  it('has nothing left for an organiser to finish', () => {
    expect(huntIssues(demoHunt())).toEqual([]);
  });

  it('is made once, found by its key, and can be played to the end from a desk', async () => {
    await ensureDemo(db);
    await ensureDemo(db);
    expect((await db.query("select id from games where org_id = 'org_demo'")).rows).toHaveLength(1);
    expect((await db.query("select version from hunt_versions v join games g on g.id = v.game_id where g.org_id = 'org_demo'")).rows).toHaveLength(1);
    expect((await call('POST', '/lookup', { body: { code: 'demo' } })).json).toEqual({ slug: 'demo', starterKey: 'DEMO' });

    const p = (await join('Pat', { starterKey: 'DEMO' }, 'demo')).json;
    const hunt = demoHunt();
    const events: HuntEvent[] = [];
    const wave = (await db.query<{ t: string }>("select e.t from events e join games g on g.id = e.game_id where g.org_id = 'org_demo' and e.kind = 'wave'")).rows[0];
    const all = (): HuntEvent[] => [{ id: 'w', t: Number(wave.t), kind: 'wave', session: 'live', data: { n: 1 } }, p.event, ...events];
    for (const stop of hunt.stops) {
      const session = E.sessionState(all(), 'live');
      const st = E.deriveTeam(hunt, p.team as Team, all(), session);
      expect(st.stop?.id).toBe(stop.id);
      const made = stop.challenge ? E.submitChallenge(hunt, st, session, solve(stop.challenge, stop.code), p.player.id, null).events
        : stop.answer ? E.submitAnswer(hunt, st, session, 'a clock', p.player.id, null).events : E.submitCode(hunt, st, session, stop.code, p.player.id, null).events;
      expect([stop.id, made.length > 0]).toEqual([stop.id, true]);
      for (const e of made) events.push({ ...e, id: `demo_${++n}`, t: Date.now(), session: 'live' } as HuntEvent);
    }
    const sent = (await call('POST', '/play/demo/events', { token: p.token, body: { events } })).json;
    expect(sent).toEqual({ stored: events.length });
    expect(E.deriveTeam(hunt, p.team as Team, all(), E.sessionState(all(), 'live')).finished).toBe(true);
  });

  it('never shows one player another, even with the same name', async () => {
    const a = (await join('Sam', { starterKey: 'DEMO' }, 'demo')).json;
    const again = await join('Sam', { starterKey: 'DEMO' }, 'demo');
    expect(again.status).toBe(201);
    expect((await join('Sam', { starterKey: 'DEMO', carryOn: true }, 'demo')).json.player.id).not.toBe(a.player.id);
    const seen = (await call('GET', '/play/demo', { token: a.token })).json;
    expect(seen.players.map((p: { id: string }) => p.id)).toEqual([a.player.id]);
    expect(seen.teams).toHaveLength(1);
    expect(seen.events.every((e: HuntEvent) => !e.teamId || e.teamId === a.team.id)).toBe(true);
  });

  it('opens again if it was closed, and forgets players after a day', async () => {
    const id = (await db.query<{ id: string }>("select id from games where org_id = 'org_demo'")).rows[0].id;
    await db.query("insert into events (game_id, id, t, kind, session) values ($1, 'stop_it', $2, 'end', 'live')", [id, Date.now()]);
    await ensureDemo(db);
    expect((await db.query("select 1 from events where game_id = $1 and kind = 'end'", [id])).rows).toEqual([]);
    expect(await clearDemo(db)).toBe(0);
    await db.query("update players set created_at = created_at - interval '25 hours' where game_id = $1", [id]);
    expect(await clearDemo(db)).toBeGreaterThan(0);
    for (const t of ['players', 'teams']) expect((await db.query(`select 1 from ${t} where game_id = $1`, [id])).rows).toEqual([]);
    expect((await db.query<{ kind: string }>('select kind from events where game_id = $1', [id])).rows).toEqual([{ kind: 'wave' }]);
  });
});
