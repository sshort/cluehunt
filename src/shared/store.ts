// Local stand-in for the API + Postgres. State lives in localStorage and syncs
// between tabs (the "realtime" channel), so a Games Master tab sees player
// tabs update live. Every mutation goes through the engine's commands.
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Proof } from './challenges';
import * as E from './engine';
import { seedDB } from './seed';
import type { DB, Hunt, HuntEvent, Player, SessionKind, StopGps, Team } from './types';

const KEY = 'cluehunt.db.v1';
const SCHEMA = 2; // bump when the seed changes shape: stored data is replaced with a fresh seed
const ME = 'cluehunt.me.v1';

let db: DB = load();
const listeners = new Set<() => void>();

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      if (parsed.schema === SCHEMA) return parsed;
    }
  } catch {
    /* fall through to seed */
  }
  const fresh = seedDB();
  localStorage.setItem(KEY, JSON.stringify(fresh));
  return fresh;
}

window.addEventListener('storage', (e) => {
  if (e.key === KEY && e.newValue) {
    db = JSON.parse(e.newValue);
    listeners.forEach((l) => l());
  }
  if (e.key === ME) {
    db = { ...db };
    listeners.forEach((l) => l());
  }
});

function commit(next: DB) {
  db = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch (err) {
    console.error('Could not save', err);
  }
  listeners.forEach((l) => l());
}

export function update(fn: (d: DB) => void) {
  const next = structuredClone(db);
  fn(next);
  commit(next);
}

export function getDB() {
  return db;
}

export function useDB(): DB {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => db,
  );
}

export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
      flushScheduled();
    }, ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function resetDemo() {
  localStorage.removeItem(ME);
  commit(seedDB());
}

export const uid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function append(session: SessionKind, evs: E.NewEvent[]) {
  if (!evs.length) return;
  update((d) => {
    let t = Date.now();
    for (const e of evs) d.events.push({ ...e, id: uid('e'), t: t++, session });
  });
}

function flushScheduled() {
  const due = db.scheduled.filter((s) => s.sendAt <= Date.now());
  if (!due.length) return;
  update((d) => {
    d.scheduled = d.scheduled.filter((s) => s.sendAt > Date.now());
    for (const s of due) d.events.push({ id: uid('e'), t: s.sendAt, kind: 'announce', session: 'live', data: { text: s.text } });
    d.events.sort((a, b) => a.t - b.t);
  });
}

/* ---------------- hunt versions ---------------- */

export function liveHunt(d: DB = db): Hunt {
  return d.versions[d.versions.length - 1]?.hunt ?? d.draft;
}

export function saveDraft(h: Hunt) {
  update((d) => {
    d.draft = h;
    d.draftSavedAt = Date.now();
  });
}

/** Set (or clear) a stop's location in the draft. Live play picks it up on the next publish. */
export function setStopGps(stopId: string, gps: StopGps | undefined) {
  update((d) => {
    const s = d.draft.stops.find((x) => x.id === stopId);
    if (!s) return;
    s.gps = gps;
    delete s.hotCold.lat; // legacy target, superseded
    delete s.hotCold.lng;
    d.draftSavedAt = Date.now();
  });
}

export function publish() {
  update((d) => {
    const version = (d.versions[d.versions.length - 1]?.version ?? 0) + 1;
    d.versions.push({ version, publishedAt: Date.now(), hunt: structuredClone(d.draft) });
  });
}

/* ---------------- player identity ---------------- */

export interface Me {
  playerId: string;
  teamId: string;
}

export function getMe(): Me | null {
  try {
    return JSON.parse(localStorage.getItem(ME) ?? 'null');
  } catch {
    return null;
  }
}

function setMe(me: Me | null) {
  if (me) localStorage.setItem(ME, JSON.stringify(me));
  else localStorage.removeItem(ME);
  db = { ...db }; // new snapshot so subscribers re-read identity
  listeners.forEach((l) => l());
}

export function leave() {
  setMe(null);
}

export function useMe() {
  const d = useDB();
  const me = getMe();
  const player = me ? d.players.find((p) => p.id === me.playerId) : undefined;
  const team = player ? d.teams.find((t) => t.id === player.teamId) : undefined;
  return player && team ? { player, team } : null;
}

export function joinHunt(opts: { name: string; mode: 'solo' | 'team'; teamCode?: string }): { ok: true } | { ok: false; error: string } {
  const name = opts.name.trim();
  if (!name) return { ok: false, error: 'Add your name so the Games Master knows who you are.' };
  let team: Team | undefined;
  const live = E.sessionState(db.events, 'live');
  const latestWave = Math.max(1, ...live.wavesStarted.keys());
  if (opts.mode === 'team') {
    const code = E.normalizeCode(opts.teamCode ?? '');
    team = db.teams.find((t) => E.normalizeCode(t.code) === code);
    if (!team) return { ok: false, error: 'We don’t recognise that team code. It’s on your table card.' };
  }
  const player: Player = { id: uid('p'), name, teamId: '' };
  update((d) => {
    if (!team) {
      team = { id: uid('t'), name, code: `SOLO-${Math.random().toString(36).slice(2, 6).toUpperCase()}`, wave: latestWave, session: 'live' };
      d.teams.push(team);
    }
    player.teamId = team.id;
    d.players.push(player);
    d.events.push({ id: uid('e'), t: Date.now(), kind: 'join', session: team.session, teamId: team.id, playerId: player.id });
  });
  setMe({ playerId: player.id, teamId: player.teamId });
  return { ok: true };
}

/* ---------------- derived views ---------------- */

export function teamState(d: DB, team: Team) {
  const hunt = liveHunt(d);
  const session = E.sessionState(d.events, team.session);
  return { hunt, session, st: E.deriveTeam(hunt, team, d.events, session) };
}

export function allTeamStates(d: DB, session: SessionKind) {
  const hunt = liveHunt(d);
  const ss = E.sessionState(d.events, session);
  return { hunt, session: ss, states: d.teams.filter((t) => t.session === session).map((t) => E.deriveTeam(hunt, t, d.events, ss)) };
}

/* ---------------- player commands ---------------- */

/** Test-session teams (dry runs, usually on another day) ignore phase times. */
export function clock(team: Team): number | null {
  return team.session === 'test' ? null : Date.now();
}

function ctx(teamId: string) {
  const team = db.teams.find((t) => t.id === teamId)!;
  return { team, ...teamState(db, team) };
}

export function scanCode(me: { player: Player; team: Team }, code: string) {
  const { hunt, session, st, team } = ctx(me.team.id);
  const r = E.submitCode(hunt, st, session, code, me.player.id, clock(team));
  append(team.session, r.events);
  return r;
}

export function solveChallenge(me: { player: Player; team: Team }, proof: Proof) {
  const { hunt, session, st, team } = ctx(me.team.id);
  const r = E.submitChallenge(hunt, st, session, proof, me.player.id, clock(team));
  append(team.session, r.events);
  return r;
}

export function answer(me: { player: Player; team: Team }, input: string) {
  const { hunt, session, st, team } = ctx(me.team.id);
  const r = E.submitAnswer(hunt, st, session, input, me.player.id, clock(team));
  append(team.session, r.events);
  return r;
}

export function hint(me: { player: Player; team: Team }) {
  const { hunt, session, st, team } = ctx(me.team.id);
  const r = E.revealHint(hunt, st, session, me.player.id, clock(team));
  append(team.session, r.events);
  return r;
}

export function finale(me: { player: Player; team: Team }, combo: string) {
  const { hunt, session, st, team } = ctx(me.team.id);
  const r = E.tryFinale(hunt, st, session, combo, me.player.id, clock(team));
  append(team.session, r.events);
  return r;
}

export function askForHelp(me: { player: Player; team: Team }, stopId: string | undefined, text: string) {
  append(me.team.session, [{ kind: 'help', teamId: me.team.id, playerId: me.player.id, stopId, data: { text } }]);
}

export function recordPing(me: { player: Player; team: Team }, stopId: string, band: string, acc: number | null) {
  append(me.team.session, [{ kind: 'ping', teamId: me.team.id, playerId: me.player.id, stopId, data: { band, acc } }]);
}

/* ---------------- Games Master commands (all logged) ---------------- */

export const gm = {
  unlock(team: Team, reason = '') {
    const { st } = ctx(team.id);
    if (!st.stop) return;
    append(team.session, [{ kind: 'gm_unlock', teamId: team.id, stopId: st.stop.id, data: { reason } }]);
  },
  grantHint(team: Team) {
    const { st } = ctx(team.id);
    if (!st.stop || st.hintsShown >= 3) return false;
    append(team.session, [{ kind: 'gm_hint', teamId: team.id, stopId: st.stop.id, data: { tier: st.hintsShown + 1 } }]);
    return true;
  },
  unlockHotCold(team: Team) {
    const { st } = ctx(team.id);
    if (!st.stop) return;
    append(team.session, [{ kind: 'gm_hotcold', teamId: team.id, stopId: st.stop.id }]);
  },
  message(team: Team, text: string) {
    append(team.session, [{ kind: 'gm_message', teamId: team.id, data: { text } }]);
  },
  announce(text: string, session: SessionKind = 'live') {
    append(session, [{ kind: 'announce', data: { text } }]);
  },
  schedule(text: string, sendAt: number) {
    update((d) => d.scheduled.push({ id: uid('s'), text, sendAt }));
  },
  startWave(n: number, session: SessionKind = 'live') {
    const teams = db.teams.filter((t) => t.session === session && t.wave === n).length;
    append(session, [{ kind: 'wave', data: { n, teams } }]);
  },
  pause(session: SessionKind = 'live') {
    append(session, [{ kind: 'pause' }]);
  },
  resume(session: SessionKind = 'live') {
    append(session, [{ kind: 'resume' }]);
  },
  end(session: SessionKind = 'live') {
    append(session, [{ kind: 'end' }]);
  },
  reveal(session: SessionKind = 'live') {
    append(session, [{ kind: 'reveal' }]);
  },
  clearTestData() {
    update((d) => {
      const testTeams = new Set(d.teams.filter((t) => t.session === 'test').map((t) => t.id));
      d.teams = d.teams.filter((t) => !testTeams.has(t.id));
      d.players = d.players.filter((p) => !testTeams.has(p.teamId));
      d.events = d.events.filter((e) => e.session !== 'test');
    });
  },
};

/** One step of a sample team, so the console has something moving. */
export function simulateBotStep() {
  const { hunt, session, states } = allTeamStates(db, 'live');
  const bots = states.filter((s) => s.team.bot && s.started && !s.finished);
  if (!bots.length || session.paused || session.ended) return;
  const st = bots[Math.floor(Math.random() * bots.length)];
  const stop = st.stop!;
  const roll = Math.random();
  const base = { teamId: st.team.id, stopId: stop.id };
  const evs: E.NewEvent[] = [];
  if (roll < 0.2 && st.hintsShown < 3) evs.push({ ...base, kind: 'hint' });
  else if (roll < 0.3 && stop.answer) evs.push({ ...base, kind: 'wrong', data: { input: '?' } });
  else if (roll < 0.4 && stop.hotCold.enabled) evs.push({ ...base, kind: 'ping', data: { band: 'Warm', acc: 9 } });
  else {
    const isFinale = st.index === E.finaleIndex(hunt);
    evs.push({ ...base, kind: 'found' }, { ...base, kind: isFinale ? 'finale_open' : 'solved' });
  }
  append('live', evs);
}

/* ---------------- helpers for pages ---------------- */

export function eventText(d: DB, e: HuntEvent): string {
  const team = d.teams.find((t) => t.id === e.teamId)?.name ?? '';
  const hunt = liveHunt(d);
  const idx = hunt.stops.findIndex((s) => s.id === e.stopId);
  const stop = idx >= 0 ? `Stop ${E.stopLabel(hunt, idx)}` : '';
  const reason = e.data?.reason ? ` (${e.data.reason})` : '';
  switch (e.kind) {
    case 'help':
      return `${team} asked for help at ${stop}${e.data?.text ? `: “${e.data.text}”` : ''}`;
    case 'gm_unlock':
      return `${stop} unlocked for ${team}${reason}`;
    case 'gm_hint':
      return `Hint ${e.data?.tier ?? ''} granted free to ${team}`;
    case 'gm_hotcold':
      return `Hot or cold unlocked early for ${team} at ${stop}`;
    case 'gm_message':
      return `Message to ${team}: “${e.data?.text}”`;
    case 'announce':
      return `Announcement: “${e.data?.text}”`;
    case 'wave':
      return `Wave ${e.data?.n} started · ${e.data?.teams ?? '?'} teams`;
    case 'pause':
      return 'Hunt paused';
    case 'resume':
      return 'Hunt resumed';
    case 'end':
      return 'Hunt ended';
    case 'reveal':
      return 'Results revealed at the toast';
    default:
      return e.kind;
  }
}

export const AUDIT_KINDS = new Set(['help', 'gm_unlock', 'gm_hint', 'gm_hotcold', 'gm_message', 'announce', 'wave', 'pause', 'resume', 'end', 'reveal']);
