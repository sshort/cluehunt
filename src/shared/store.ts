// Local stand-in for the API + Postgres. State lives in localStorage and syncs
// between tabs (the "realtime" channel), so a Games Master tab sees player
// tabs update live. Every mutation goes through the engine's commands.
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Proof } from './challenges';
import * as E from './engine';
import { seedDB } from './seed';
import { effectiveHunt, featuresOf } from './features';
import { blankDB, copyDB, type NewGameFrom } from './games';
import type { DB, Features, GameMeta, Hunt, HuntEvent, Player, SessionKind, StopGps, Team } from './types';

// Several games per device. An index lists them and says which one is open; each
// game's DB is stored under its own key. Players and the Games Master use the
// open game. (The old single-game key is migrated into the first game.)
const LEGACY_KEY = 'cluehunt.db.v1';
const LEGACY_ME = 'cluehunt.me.v1';
const INDEX = 'cluehunt.games.v1';
const SCHEMA = 2; // bump when the seed changes shape: stored data is replaced with a fresh seed
const gameKey = (id: string) => `cluehunt.game.${id}`;
const meKey = (id: string) => `cluehunt.me.${id}`;

interface GameIndex {
  active: string;
  games: GameMeta[];
}

const newGameId = () => `g_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch (err) {
    console.error('Could not save', err);
  }
}

function loadIndex(): GameIndex {
  const idx = readJson<GameIndex>(INDEX);
  if (idx?.games?.length && idx.games.some((g) => g.id === idx.active)) return idx;
  // First run, or upgrading from the single-game store
  const legacy = readJson<DB>(LEGACY_KEY);
  const first = legacy?.schema === SCHEMA ? legacy : seedDB();
  const id = newGameId();
  writeJson(gameKey(id), first);
  const legacyMe = localStorage.getItem(LEGACY_ME);
  if (legacyMe) localStorage.setItem(meKey(id), legacyMe);
  localStorage.removeItem(LEGACY_KEY);
  localStorage.removeItem(LEGACY_ME);
  const fresh: GameIndex = { active: id, games: [{ id, title: first.draft.title, createdAt: Date.now() }] };
  writeJson(INDEX, fresh);
  return fresh;
}

function loadGame(id: string): DB {
  const g = readJson<DB>(gameKey(id));
  if (g?.schema === SCHEMA) return g;
  const fresh = seedDB();
  writeJson(gameKey(id), fresh);
  return fresh;
}

let index: GameIndex = loadIndex();
let db: DB = loadGame(index.active);
const listeners = new Set<() => void>();
const ME = () => meKey(index.active);
const notify = () => listeners.forEach((l) => l());

window.addEventListener('storage', (e) => {
  if (e.key === INDEX && e.newValue) {
    const next = JSON.parse(e.newValue) as GameIndex;
    const switched = next.active !== index.active;
    index = next;
    if (switched) db = loadGame(index.active);
    else db = { ...db };
    notify();
  } else if (e.key === gameKey(index.active) && e.newValue) {
    db = JSON.parse(e.newValue);
    notify();
  } else if (e.key === ME()) {
    db = { ...db };
    notify();
  }
});

function saveIndex(next: GameIndex) {
  index = next;
  writeJson(INDEX, index);
}

function commit(next: DB) {
  db = next;
  writeJson(gameKey(index.active), db);
  const meta = index.games.find((g) => g.id === index.active);
  if (meta && meta.title !== db.draft.title) saveIndex({ ...index, games: index.games.map((g) => (g.id === meta.id ? { ...g, title: db.draft.title } : g)) });
  notify();
}

/** The open game's features, as players see them (published version). */
export function useFeatures(): Features {
  return featuresOf(liveHunt(useDB()));
}

/* ---------------- games on this device ---------------- */

export function useGames(): GameIndex {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => index,
  );
}

export function switchGame(id: string) {
  if (id === index.active || !index.games.some((g) => g.id === id)) return;
  saveIndex({ ...index, active: id });
  db = loadGame(id);
  notify();
}

/** Create a game (blank, a copy of the open one, or the Sedgeford sample) and open it. */
export function newGame(opts: { title: string; from: NewGameFrom; features?: Features }): string {
  const now = Date.now();
  const g = opts.from === 'sample' ? seedDB(now) : opts.from === 'copy' ? copyDB(db, opts.title, opts.features, now) : blankDB(opts.title, opts.features, now);
  if (opts.from === 'sample' && opts.title.trim()) {
    g.draft.title = opts.title.trim();
    g.versions.forEach((v) => { v.hunt.title = g.draft.title; });
  }
  if (opts.from === 'sample' && opts.features) {
    g.draft.features = structuredClone(opts.features);
    g.versions.forEach((v) => { v.hunt.features = structuredClone(opts.features); });
  }
  const id = newGameId();
  writeJson(gameKey(id), g);
  saveIndex({ active: id, games: [...index.games, { id, title: g.draft.title, createdAt: now }] });
  db = g;
  notify();
  return id;
}

/** Delete a game and its data from this device. The last game can't be deleted. */
export function deleteGame(id: string): boolean {
  if (index.games.length <= 1 || !index.games.some((g) => g.id === id)) return false;
  const games = index.games.filter((g) => g.id !== id);
  localStorage.removeItem(gameKey(id));
  localStorage.removeItem(meKey(id));
  const wasOpen = index.active === id;
  const active = wasOpen ? games[0].id : index.active;
  saveIndex({ active, games });
  if (wasOpen) db = loadGame(active);
  notify();
  return true;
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

/** Reset the open game to the Sedgeford sample. */
export function resetDemo() {
  localStorage.removeItem(ME());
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

/** The published hunt (or the draft before the first publish), with switched-off features removed. */
export function liveHunt(d: DB = db): Hunt {
  return effectiveHunt(d.versions[d.versions.length - 1]?.hunt ?? d.draft);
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
    return JSON.parse(localStorage.getItem(ME()) ?? 'null');
  } catch {
    return null;
  }
}

function setMe(me: Me | null) {
  if (me) localStorage.setItem(ME(), JSON.stringify(me));
  else localStorage.removeItem(ME());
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
  if (opts.mode === 'team' && !featuresOf(liveHunt()).teams) return { ok: false, error: 'Everyone plays solo in this hunt.' };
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

export function photoDecoy(me: { player: Player; team: Team }, decoy: number) {
  const { hunt, session, st, team } = ctx(me.team.id);
  const r = E.submitPhotoDecoy(hunt, st, session, decoy, me.player.id, clock(team));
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
