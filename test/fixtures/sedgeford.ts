// Test fixture: the Sedgeford example hunt (a frozen copy of hunts/sedgeford.hunt.json,
// kept here so edits to the live example don't move the tests) plus made-up teams, players, events and
// setup progress, so tests have a game in full swing. Not part of the app.
import example from './sedgeford.hunt.json';
import { toLocalInput } from '../../src/shared/engine';
import { blankHunt } from '../../src/shared/games';
import { parseHuntFile } from '../../src/shared/io';
import type { DB, Hunt, HuntEvent, Phase, Player, RehearsalCheck, SetupItem, Team } from '../../src/shared/types';

export const SAMPLE_SLUG = 'sedgeford';

function fromFile() {
  const r = parseHuntFile(JSON.stringify(example), blankHunt('x'));
  if (!r.ok) throw new Error(r.error);
  return r;
}

/** Sample phases, placed around `now` so the demo always shows each state. */
function seedPhases(now: number): Phase[] {
  const r5 = (t: number) => Math.round(t / 300_000) * 300_000;
  const hhmm = (t: number) => { const d = new Date(r5(t)); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const H = 3_600_000;
  return [
    { id: 'house', name: 'The House', beforeMsg: '', betweenMsg: '', afterMsg: '' },
    {
      id: 'grounds', name: 'The Grounds',
      start: toLocalInput(r5(now - 3 * H)), end: toLocalInput(r5(now + 10 * H)),
      // Two windows a day: the bar shuts for speeches in between.
      daily: [{ from: hhmm(now - 3 * H), to: hhmm(now + 0.75 * H) }, { from: hhmm(now + H), to: hhmm(now + 6 * H) }],
      beforeMsg: 'The garden opens when the drinks reception moves outside.',
      betweenMsg: 'The courtyard bar is closed for the speeches. Enjoy them!',
      afterMsg: 'The grounds are closed after dark. Head back inside.',
    },
    {
      id: 'finale', name: 'The Finale',
      start: toLocalInput(r5(now + 0.75 * H)),
      beforeMsg: 'Keep your digits safe and gather in the Dining Room for the toast.',
      betweenMsg: '', afterMsg: '',
    },
  ];
}

/** The example hunt, with its phases placed around `now` so each phase state shows. */
export function seedHunt(now = Date.now()): Hunt {
  const hunt = fromFile().hunt;
  hunt.phases = seedPhases(now);
  return hunt;
}

/** The example's setup plan part-way through (some placed, one with a problem). */
function seedSetup(): SetupItem[] {
  const statuses: SetupItem['status'][] = ['Verified', 'Verified', 'Verified', 'Placed', 'Verified', 'Placed', 'Not placed', 'Verified', 'Not placed', 'Problem', 'Not placed', 'Not placed'];
  return (fromFile().setup ?? []).map((it, i) => {
    const status = statuses[i] ?? 'Not placed';
    return { ...it, status, ...(status === 'Problem' ? { problem: 'NFC tag reads only on iPhone' } : {}) };
  });
}

function seedKit() {
  return fromFile().kit ?? [];
}

/* ---------------- sample teams & events ---------------- */

let n = 0;
const id = (p: string) => `${p}_${(++n).toString(36)}`;
const MIN = 60_000;

interface Plan {
  team: Team;
  players: string[];
  // per solved stop: [minutes, hints, wrongs]
  path: [number, number, number][];
  current?: { hints?: number; pings?: number; gmHint?: boolean };
}

function simulate(hunt: Hunt, plan: Plan, start: number, events: HuntEvent[], players: Player[]) {
  const session = plan.team.session;
  const ps = plan.players.map((name) => ({ id: id('p'), name, teamId: plan.team.id }));
  players.push(...ps);
  let t = start;
  ps.forEach((p, i) => events.push({ id: id('e'), t: start - (ps.length - i) * 30_000, kind: 'join', session, teamId: plan.team.id, playerId: p.id }));
  plan.path.forEach(([mins, hints, wrongs], i) => {
    const stop = hunt.stops[i];
    const who = ps[i % ps.length].id;
    const base = { session, teamId: plan.team.id, stopId: stop.id };
    for (let h = 0; h < hints; h++) events.push({ id: id('e'), t: t + ((h + 1) * mins * MIN) / (hints + 2), kind: 'hint', ...base, playerId: who });
    t += mins * MIN;
    const isFinale = i === hunt.stops.length - 1;
    events.push({ id: id('e'), t: t - 40_000, kind: 'found', ...base, playerId: who });
    for (let w = 0; w < wrongs; w++) events.push({ id: id('e'), t: t - 30_000 + w * 5000, kind: isFinale ? 'finale_wrong' : 'wrong', ...base, playerId: who, data: { input: '?' } });
    events.push({ id: id('e'), t, kind: isFinale ? 'finale_open' : 'solved', ...base, playerId: who });
  });
  const cur = hunt.stops[plan.path.length];
  if (cur && plan.current) {
    const base = { session, teamId: plan.team.id, stopId: cur.id, playerId: ps[0].id };
    if (plan.current.gmHint) events.push({ id: id('e'), t: t + 9 * MIN, kind: 'gm_hint', ...base, playerId: undefined, data: { reason: 'Stuck for a while' } });
    for (let h = 0; h < (plan.current.hints ?? 0); h++) events.push({ id: id('e'), t: t + (h + 2) * MIN, kind: 'hint', ...base });
    for (let p = 0; p < (plan.current.pings ?? 0); p++) events.push({ id: id('e'), t: t + (p + 5) * MIN, kind: 'ping', ...base, data: { band: p ? 'Warm' : 'Cold', acc: 8 } });
  }
}

export function seedDB(now = Date.now()): DB {
  n = 0;
  const hunt = seedHunt(now);
  const events: HuntEvent[] = [];
  const players: Player[] = [];
  const team = (name: string, code: string, wave: number, session: Team['session'] = 'live', bot = true): Team => ({ id: id('t'), name, code, wave, session, bot });

  const w1 = now - 62 * MIN;
  const w2 = now - 47 * MIN;
  events.push({ id: id('e'), t: w1, kind: 'wave', session: 'live', data: { n: 1, teams: 2 } });
  events.push({ id: id('e'), t: w2, kind: 'wave', session: 'live', data: { n: 2, teams: 4 } });

  const live: Plan[] = [
    { team: team('Team Peony', 'PEON-17', 1), players: ['Aunt Sue', 'Raj', 'Molly', 'Tom'], path: [[5, 0, 0], [6, 1, 0], [8, 0, 1], [5, 0, 0], [7, 0, 0], [6, 0, 0], [7, 0, 0], [8, 1, 0]], current: { pings: 1 } },
    { team: team('Team Ivy', 'IVY-08', 1), players: ['Jo', 'Priya', 'Sam'], path: [[6, 0, 0], [7, 0, 0], [9, 0, 2], [6, 0, 0], [8, 0, 0], [9, 0, 0], [7, 0, 0]] },
    { team: team('Team Magnolia', 'MAGN-33', 2), players: ['Grandpa Ken', 'Lily', 'Max', 'Ana'], path: [[7, 1, 0], [6, 0, 0], [12, 1, 1], [8, 0, 0]] },
    { team: team('Team Fern', 'FERN-51', 2), players: ['Uncle Bob', 'Zara', 'Leo', 'Ella', 'Finn'], path: [[9, 1, 0], [10, 1, 0], [12, 0, 1]], current: { hints: 1, gmHint: true } },
    { team: team('Team Willow', 'WILL-26', 2), players: ['Nan', 'Oscar', 'Isla', 'Ben'], path: [[11, 1, 0], [9, 0, 0]], current: {} },
  ];
  const rosewood = team('Team Rosewood', 'ROSE-42', 2, 'live', false);
  const waiting = [team('Team Hazel', 'HAZE-60', 3), team('Team Bramble', 'BRAM-75', 3)];
  for (const p of live) simulate(hunt, p, p.team.wave === 1 ? w1 : w2, events, players);
  players.push({ id: id('p'), name: 'Cousin Dan', teamId: rosewood.id }, { id: id('p'), name: 'Mia', teamId: rosewood.id });
  waiting.forEach((t, i) => players.push({ id: id('p'), name: ['Harriet', 'Brian'][i], teamId: t.id }));

  // Games Master overrides already in the log
  const willow = live[4].team;
  const fern = live[3].team;
  events.push({ id: id('e'), t: now - 18 * MIN, kind: 'gm_unlock', session: 'live', teamId: willow.id, stopId: hunt.stops[2].id, data: { reason: 'Card missing from the mantelpiece' } });
  events.push({ id: id('e'), t: now - 6 * MIN, kind: 'announce', session: 'live', data: { text: 'The courtyard bar closes for speeches at 19:45. Stop 9 reopens at 20:00.' } });
  void fern;

  // Dry-run (test) data: three test teams that completed the whole route
  const tStart = now - 26 * 60 * MIN; // yesterday
  events.push({ id: id('e'), t: tStart, kind: 'wave', session: 'test', data: { n: 1, teams: 3 } });
  const test: Plan[] = [
    { team: team('Test team A', 'TEST-A', 1, 'test'), players: ['Alex', 'Kat'], path: [[4, 0, 0], [6, 0, 0], [9, 1, 3], [5, 0, 0], [8, 1, 0], [6, 0, 0], [5, 0, 0], [6, 0, 0], [15, 1, 0], [6, 0, 0], [11, 1, 0], [7, 0, 1]] },
    { team: team('Test team B', 'TEST-B', 1, 'test'), players: ['Ollie', 'Bea'], path: [[5, 0, 0], [5, 0, 0], [10, 1, 2], [4, 0, 0], [9, 1, 0], [7, 0, 0], [6, 0, 0], [5, 0, 0], [14, 0, 1], [5, 0, 0], [10, 0, 0], [6, 0, 0]] },
    { team: team('Test team C', 'TEST-C', 1, 'test'), players: ['Ash'], path: [[6, 1, 0], [6, 0, 0], [8, 0, 1], [6, 0, 0], [7, 0, 0], [6, 0, 0], [7, 1, 0], [6, 0, 0], [16, 1, 0], [6, 0, 0], [12, 0, 0], [8, 0, 1]] },
  ];
  for (const p of test) simulate(hunt, p, tStart, events, players);

  events.sort((a, b) => a.t - b.t);

  return {
    schema: 2,
    draft: hunt,
    draftSavedAt: now - 40 * MIN,
    versions: [{ version: 1, publishedAt: now - 3 * 60 * MIN, hunt: structuredClone(hunt) }],
    teams: [...live.map((p) => p.team), rosewood, ...waiting, ...test.map((p) => p.team)],
    players,
    events,
    scheduled: [],
    setup: seedSetup(),
    kit: seedKit(),
    rehearsal: seedRehearsal(hunt),
    rehearsalNotes: [
      '“Loved the napkin reveal at the bar. The snooker-pocket clue was easy once we found the room.” · Test team A',
      '“Didn’t know where to tap the tag on my Android at the link door.” · Test team C',
    ],
  };
}

function seedRehearsal(hunt: Hunt): RehearsalCheck[] {
  const out: RehearsalCheck[] = [];
  hunt.stops.forEach((s, i) => {
    const pre = i < 4 ? 'pass' : 'todo';
    out.push({ id: `r_${s.id}_code`, stopId: s.id, label: `${s.code} opens the clue`, how: 'auto', code: s.code, status: pre });
    out.push({ id: `r_${s.id}_signal`, stopId: s.id, label: 'Mobile signal at the spot', how: 'auto', status: s.id === 'lake' ? 'warn' : pre, note: s.id === 'lake' ? 'No signal here: works from the offline copy. Players must have joined first; keep the printed code as backup' : undefined });
    if (s.type === 'NFC' || s.type === 'QR + NFC') out.push({ id: `r_${s.id}_nfc`, stopId: s.id, label: 'NFC tag reads on iPhone and Android', how: 'tick', status: s.id === 'firepit' ? 'fail' : pre, note: s.id === 'firepit' ? 'Android won’t read: use an on-metal tag' : undefined });
    if (s.digit !== undefined) out.push({ id: `r_${s.id}_digit`, stopId: s.id, label: `Digit card readable (${s.digit})`, how: 'tick', status: pre });
    if (s.type === 'Live staff') out.push({ id: `r_${s.id}_staff`, stopId: s.id, label: 'Bartender knows the password', how: 'tick', status: 'todo' }, { id: `r_${s.id}_uv`, stopId: s.id, label: 'UV napkin readable with torch', how: 'tick', status: 'todo' });
    if (s.challenge) out.push({ id: `r_${s.id}_challenge`, stopId: s.id, label: `Link opens the ${s.challenge.title} challenge and it can be solved`, how: 'tick', status: 'todo' });
    if (s.hotCold.enabled) out.push({ id: `r_${s.id}_gps`, stopId: s.id, label: 'GPS reading usable', how: 'auto', status: 'todo' });
  });
  return out;
}

/**
 * The example hunt to start a real game from: its stops, clues, settings, setup
 * plan and kit list, with nothing made up. No teams, players or progress, and
 * the setup, kit and rehearsal not yet done. (seedDB keeps the made-up play for
 * the tests and this device's own trial copy.)
 */
export function sampleHuntDB(now = Date.now()): DB {
  const d = seedDB(now);
  return {
    ...d,
    teams: [],
    players: [],
    events: [],
    scheduled: [],
    setup: d.setup.map(({ id, item, code, stopId, spot, route }) => ({ id, item, code, stopId, spot, route, status: 'Not placed' as const })),
    kit: d.kit.map((k) => ({ ...k, packed: false })),
    rehearsal: d.rehearsal.map(({ note: _n, at: _a, ...c }) => ({ ...c, status: 'todo' as const })),
    rehearsalNotes: [],
  };
}
