// The native app's player against the real server code: joining, playing with and without signal.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../server/app';
import { addOrganiser } from '../../../server/auth';
import type { Db } from '../../../server/db';
import { importDeviceGame } from '../../../server/games';
import { testDb } from '../../../server/testdb';
import { solve } from '../../../src/shared/challenges';
import * as E from '../../../src/shared/engine';
import type { Stop } from '../../../src/shared/types';
import { sampleHuntDB } from '../../../test/fixtures/sedgeford';
import { playApi } from './api';
import { Play, type Store } from './play';
import { standings, teamMark } from './standings';

const SITE = 'https://hunt.example';
let db: Db;
let app: ReturnType<typeof createApp>;
let owner: string;
let n = 0;

function phone(slug: string, kept = new Map<string, string>()) {
  const net = { up: true, status: 0 };
  const store: Store = { get: (k) => kept.get(k) ?? null, set: (k, v) => void kept.set(k, v), remove: (k) => void kept.delete(k) };
  const fetcher = (async (url: string, init?: RequestInit) => {
    if (!net.up) throw new TypeError('Network request failed');
    if (net.status) return new Response('<html>restarting</html>', { status: net.status });
    return app.request(url, init);
  }) as typeof fetch;
  return { net, kept, play: new Play(slug, store, playApi(SITE, fetcher)) };
}

const hunt = () => {
  const d = sampleHuntDB();
  for (const h of [d.draft, ...d.versions.map((v) => v.hunt)]) delete h.phases;
  return d;
};
const game = async (slug: string) => (await db.query<{ id: string }>('select id from games where slug = $1', [slug])).rows[0].id;
const gmEvent = async (slug: string, kind: string, data: unknown = null, teamId: string | null = null) =>
  db.query(`insert into events (game_id, id, t, kind, session, team_id, data) values ($1, $2, $3, $4, 'live', $5, $6)`, [await game(slug), `gm_${++n}_xx`, Date.now(), kind, teamId, data === null ? null : JSON.stringify(data)]);
const stored = async (slug: string, kind: string) => (await db.query<{ n: number }>('select count(*)::int as n from events where game_id = $1 and kind = $2', [await game(slug), kind])).rows[0].n;

let slug = '';
beforeAll(async () => {
  db = await testDb();
  app = createApp(db, { publicUrl: SITE });
  await addOrganiser(db, 'owner@example.com', 'Owner', 'correct horse battery');
  owner = (await db.query<{ id: string }>('select id from organisers')).rows[0].id;
}, 30_000);
afterAll(() => db.close());
beforeEach(async () => {
  slug = `mobile-${++n}`;
  await db.tx((q) => importDeviceGame(q, hunt(), slug, owner));
});

async function joined(name = 'Pat') {
  const p = phone(slug);
  expect(await p.play.open()).toBe('ok');
  expect(await p.play.join({ name, mode: 'solo', starterKey: 'LOVE' })).toEqual({ ok: true });
  return p;
}

/** Play the current checkpoint as a player would, with the organiser's answers. */
function solveCurrent(play: Play) {
  const s = play.state!;
  const real = hunt().draft.stops.find((x) => x.id === s.st.stop!.id)! as Stop;
  if (s.st.index === E.finaleIndex(s.hunt)) {
    if (!s.st.challengeDone) play.scan(real.code);
    return void expect(play.finale(E.combination(hunt().draft)).ok).toBe(true);
  }
  if (real.type !== 'Clue' && real.type !== 'Mini-game') play.scan(real.code);
  if (real.challenge && !play.state!.st.challengeDone && play.state!.st.stop?.id === real.id) expect(play.challenge(solve(real.challenge, real.code)).kind).not.toBe('wrong');
  if (real.answer && play.state!.st.stop?.id === real.id) expect(play.answer(real.answer.value.split(/[,|]/)[0]).kind).toBe('solved');
}

describe('the leaderboard', () => {
  it('ranks teams and players, and masks the top three near the end, but never this player', async () => {
    const pat = await joined('Pat');
    const sam = await joined('Sam');
    await gmEvent(slug, 'wave', { n: 1 });
    await pat.play.sync();
    solveCurrent(pat.play);
    await pat.play.sync();
    await sam.play.sync();
    const noon = new Date(2027, 0, 2, 12).getTime();
    const teams = standings(sam.play, 'teams', noon)!;
    expect(teams.rows.map((r) => [r.rank, r.name, r.mine])).toEqual([[1, 'Pat', false], [2, 'Sam (you)', true]]);
    expect(teams.rows[0].pts).toBeGreaterThan(teams.rows[1].pts!);
    expect(standings(sam.play, 'players', noon)!.rows[0]).toMatchObject({ name: 'Pat', meta: 'Pat · 1 solved · 0 hints' });

    await gmEvent(slug, 'day', { hideTopAfter: '11:00' });
    await sam.play.sync();
    const late = standings(sam.play, 'teams', noon)!;
    expect(late).toMatchObject({ hidden: true, hideAt: '11:00', revealed: false });
    expect(late.rows.map((r) => [r.name, r.meta === '—', r.pts])).toEqual([['Hidden until the toast', true, null], ['Sam (you)', false, teams.rows[1].pts]]);
  });

  it('hides the name of a player this phone has reported, and the Games Master is told', async () => {
    const pat = await joined('Pat');
    const sam = await joined('Sam');
    await gmEvent(slug, 'wave', { n: 1 });
    await sam.play.sync();
    const them = sam.play.view.live.players.find((p) => p.name === 'Pat')!;
    expect(await sam.play.report('Rude', them.id)).toBeNull();
    expect((await db.query('select player, about, text from reports')).rows).toContainEqual({ player: 'Sam', about: 'Pat', text: 'Rude' });
    for (const view of ['teams', 'players'] as const) {
      const rows = standings(sam.play, view, Date.now(), new Set([them.id]))!.rows;
      expect(JSON.stringify(rows)).not.toContain('Pat');
      expect(rows.map((r) => r.name).sort()).toEqual(['Hidden name', 'Sam (you)']);
    }
    pat.net.up = false;
    expect(await pat.play.report('Hello')).toMatch(/No signal/);
  });

  it('lets a player delete their own details', async () => {
    const { play, net } = await joined('Wilhelmina');
    net.up = false;
    expect(await play.erase()).toMatch(/No signal/);
    expect(play.me?.player.name).toBe('Wilhelmina');
    net.up = true;
    expect(await play.erase()).toBeNull();
    expect(play.me).toBeNull();
    expect(JSON.stringify((await db.query('select name from players union all select name from teams')).rows)).not.toContain('Wilhelmina');
  });

  it('shows a team’s own symbol, else its group’s', () => {
    const marks = { teamMarks: { elves: { symbol: '🧝', logo: '/api/media/m_1' } } } as never;
    expect(teamMark(marks, { icon: '🦊', clueSetId: 'elves' } as never)).toEqual({ symbol: '🦊' });
    expect(teamMark(marks, { clueSetId: 'elves' } as never)).toEqual({ symbol: '🧝', logo: '/api/media/m_1' });
    expect(teamMark({} as never, {} as never)).toEqual({});
  });

  it('logs how far and which way from the radar, for the team’s other phones', async () => {
    const { play } = await joined();
    await gmEvent(slug, 'wave', { n: 1 });
    await play.sync();
    play.ping(play.state!.st.stop!.id, 'Cold', 6, { dist: 149.6, bearing: 12.4 });
    await play.sync();
    const sent = (await db.query<{ data: unknown }>(`select data from events where game_id = $1 and kind = 'ping'`, [await game(slug)])).rows;
    expect(sent.map((r) => r.data)).toEqual([{ band: 'Cold', acc: 6, dist: 150, bearing: 12 }]);
  });
});

describe('the native player', () => {
  it('shows a hunt before joining, without its checkpoints, and turns down a wrong key', async () => {
    const { play } = phone(slug);
    expect(await play.open()).toBe('ok');
    expect(play.hunt!.title).toBe('The Sedgeford Hunt');
    expect(play.hunt!.stops).toEqual([]);
    expect(await play.join({ name: 'Pat', mode: 'solo', starterKey: 'NOPE' })).toMatchObject({ ok: false, error: expect.stringMatching(/starter key/) });
    expect(await phone('no-such-hunt').play.open()).toBe('missing');
    const off = phone(slug);
    off.net.up = false;
    expect(await off.play.open()).toBe('offline');
  });

  it('plays the whole hunt, and the server agrees on every checkpoint', async () => {
    const { play } = await joined();
    await gmEvent(slug, 'wave', { n: 1 });
    await play.sync();
    const total = play.state!.hunt.stops.length;
    for (let i = 0; i < total; i++) {
      solveCurrent(play);
      expect(play.state!.st.index).toBe(i + 1);
    }
    expect(play.state!.st.finished).toBe(true);
    await play.sync();
    expect(play.waiting).toBe(0);
    expect(play.refusedSolves).toEqual([]);
    expect((await stored(slug, 'solved')) + (await stored(slug, 'finale_open'))).toBe(total);
  });

  it('keeps playing without signal, survives being closed, and sends it all later, once', async () => {
    const a = await joined();
    await gmEvent(slug, 'wave', { n: 1 });
    await a.play.sync();
    a.net.up = false;
    solveCurrent(a.play);
    solveCurrent(a.play);
    await a.play.sync();
    expect(a.play.state!.st.index).toBe(2);
    expect(a.play.waiting).toBeGreaterThan(0);
    expect(await stored(slug, 'solved')).toBe(0);
    expect(await a.play.leave()).toMatch(/hasn’t received yet/);

    // The app is closed and opened again, still with no signal.
    const b = phone(slug, a.kept);
    b.net.up = false;
    expect(await b.play.open()).toBe('ok');
    expect(b.play.state!.st.index).toBe(2);
    // The site restarting isn't a "no".
    b.net.up = true;
    b.net.status = 502;
    const held = b.play.waiting;
    await b.play.sync();
    expect(b.play.waiting).toBe(held);
    b.net.status = 0;
    await Promise.all([b.play.sync(), b.play.sync()]);
    expect(b.play.waiting).toBe(0);
    expect(await stored(slug, 'solved')).toBe(2);
    expect(b.play.state!.st.index).toBe(2);
    expect(await b.play.leave()).toBeNull();
    expect(b.play.me).toBeNull();
    expect(b.play.hunt!.stops).toEqual([]);
  });

  it('something recorded while a sync is running goes too', async () => {
    const { play } = await joined();
    await gmEvent(slug, 'wave', { n: 1 });
    await play.sync();
    const running = play.sync();
    play.help('Where do we start?');
    await running;
    expect(play.waiting).toBe(0);
    expect(await stored(slug, 'help')).toBe(1);
  });

  it('says so when a solve is refused: the hunt had been paused', async () => {
    const { play, net } = await joined();
    await gmEvent(slug, 'wave', { n: 1 });
    await play.sync();
    net.up = false;
    await gmEvent(slug, 'pause');
    await new Promise((r) => setTimeout(r, 5));
    solveCurrent(play);
    net.up = true;
    await play.sync();
    expect(play.state!.st.index).toBe(0);
    expect(play.refusedSolves).toHaveLength(1);
    play.dismissRefused();
    expect(play.refusedSolves).toEqual([]);
  });

  it('carrying on from another phone signs this one out, with its name and code kept', async () => {
    const a = await joined('Sam');
    const b = phone(slug);
    await b.play.open();
    expect(await b.play.join({ name: 'sam', mode: 'solo', starterKey: 'LOVE' })).toMatchObject({ ok: false, sameName: true });
    expect(await b.play.join({ name: 'sam', mode: 'solo', starterKey: 'LOVE', carryOn: true })).toEqual({ ok: true });
    await a.play.sync();
    expect(a.play.me).toBeNull();
    expect(a.play.view.live.signedOut).toMatchObject({ name: 'Sam', code: expect.stringMatching(/^SOLO-/) });
    expect(b.play.state!.player.name).toBe('Sam');
  });

  it('shares where the team is only if the hunt does, and about once a minute', async () => {
    const { play } = await joined();
    await gmEvent(slug, 'wave', { n: 1 });
    await play.sync();
    play.where({ lat: 51.3, lng: -0.9, acc: 8 });
    expect(play.waiting).toBe(0);
    await db.query(`update hunt_versions set hunt = jsonb_set(hunt::jsonb, '{trackTeams}', 'true') where game_id = $1`, [await game(slug)]);
    const again = phone(slug);
    await again.play.open();
    await again.play.join({ name: 'Kim', mode: 'solo', starterKey: 'LOVE' });
    again.play.where({ lat: 51.3, lng: -0.9, acc: 8 });
    again.play.where({ lat: 51.4, lng: -0.9, acc: 8 });
    await again.play.sync();
    expect(await stored(slug, 'where')).toBe(1);
  });
});

describe('a finale with a second lock on the box', () => {
  const boxed = (finish: 'code' | 'host') => {
    const d = hunt();
    for (const h of [d.draft, ...d.versions.map((v) => v.hunt)]) h.stops[E.finaleIndex(h)].lock = { kind: 'cryptex', finish, second: { code: '347' } };
    return d;
  };
  const toFinale = (play: Play) => {
    while (play.state!.st.index < E.finaleIndex(play.state!.hunt)) solveCurrent(play);
  };
  const twoTeams = async (finish: 'code' | 'host') => {
    slug = `mobile-${++n}`;
    await db.tx((q) => importDeviceGame(q, boxed(finish), slug, owner));
    const a = await joined('Ann'), b = await joined('Bob');
    await gmEvent(slug, 'wave', { n: 1 });
    await a.play.sync();
    await b.play.sync();
    return { a, b };
  };

  it('gives the first team the lock, and the next the other lock’s code for its combination', async () => {
    const { a, b } = await twoTeams('code');
    expect(a.play.race).toBeNull();
    toFinale(a.play);
    await a.play.sync();
    expect(a.play.race).toMatchObject({ lock: 'first', checking: false });
    toFinale(b.play);
    await b.play.sync();
    expect(b.play.race).toMatchObject({ lock: 'second', first: a.play.me!.team.name, chosen: false, checking: false });
    const combo = E.combination(hunt().draft);
    expect(b.play.secondLockCode(combo.replace(/./g, '0'))).toBeNull();
    expect(b.play.race!.checking).toBe(false); // a wrong try doesn't send the screen back to checking
    expect(b.play.secondLockCode(combo)).toBe('347');
    expect(b.play.finale(combo).ok).toBe(true);
    await b.play.sync();
    expect(await stored(slug, 'finale_wrong')).toBe(1);
    expect(await stored(slug, 'finale_open')).toBe(1);
  });

  it('never says first until the server has answered, even after a restart without signal', async () => {
    const { a, b } = await twoTeams('host');
    toFinale(a.play);
    await a.play.sync();
    b.net.up = false;
    toFinale(b.play);
    await b.play.sync();
    expect(b.play.race!.checking).toBe(true);
    const again = phone(slug, b.kept);
    expect(again.play.race!.checking).toBe(true);
    const seen: string[] = [];
    again.play.subscribe(() => { const r = again.play.race; if (r && !r.checking) seen.push(r.lock); });
    await again.play.sync();
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set(['second']));
  });

  it('follows the Games Master’s choice', async () => {
    const { a, b } = await twoTeams('host');
    for (const p of [a, b]) { toFinale(p.play); await p.play.sync(); }
    await gmEvent(slug, 'gm_lock', { lock: 'first' }, b.play.me!.team.id);
    await a.play.sync();
    await b.play.sync();
    expect(b.play.race).toMatchObject({ lock: 'first', chosen: true });
    expect(a.play.race).toMatchObject({ lock: 'second', first: b.play.me!.team.name });
  });
});
