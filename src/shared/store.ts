// Games on this device. State lives in localStorage and syncs between tabs
// (the "realtime" channel), so a Games Master tab sees player tabs update live.
// Every mutation goes through the engine's commands. A game loaded from the
// hunt server to play (meta.server) also sends this phone's events to the API
// and fetches everyone else's (see "syncing a server game").
import { liftPuzzleTeams } from './puzzles';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { api, ApiFailure, orgStreamUrl, type OrgSync, type PlaySnapshot, type PlaySync, type RunResults, type StatePatch } from './api';
import type { Proof } from './challenges';
import * as E from './engine';
import { liveStandings, rankTieSummary } from './standings';
import { effectiveHunt, featuresOf } from './features';
import { blankDB, copyDB, dbFromPackage, refreshRehearsal, refreshSetup, type NewGameFrom } from './games';
import type { HuntPackage } from './io';
import { parseGameLink, slugError, slugify, uniqueSlug } from './slug';
import { assignRoutes, huntForTeam } from './routes';
import { clueSetPublishProblem, huntForClueSet, printedJoinCode, unassignedTeams } from './clueSets';
import type { DB, Features, GameMeta, Hunt, HuntEvent, Player, SessionKind, Stop, StopGps, Team } from './types';

// Several games per device. An index lists them (each with its URL slug) and
// says which one the Builder and Games Master have open; each game's DB is
// stored under its own key. A player page (/g/<slug>/…) opens the game its URL
// names in that tab only, so a phone can play one game while the Builder edits
// another. (The old single-game key is migrated into the first game.)
const LEGACY_KEY = 'cluehunt.db.v1';
const LEGACY_ME = 'cluehunt.me.v1';
const INDEX = 'cluehunt.games.v1';
const LAST_PLAYED = 'cluehunt.lastGame.v1'; // id of the game this phone last joined
const SCHEMA = 2; // bump when the seed changes shape: stored data is replaced with a fresh seed
const gameKey = (id: string) => `cluehunt.game.${id}`;
const meKey = (id: string) => `cluehunt.me.${id}`;
const syncKey = (id: string) => `cluehunt.sync.${id}`;
const refusedKey = (id: string) => `cluehunt.refused.${id}`;
const cloudKey = (id: string) => `cluehunt.cloud.${id}`;

export interface GameIndex {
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
  const text = JSON.stringify(v);
  try {
    localStorage.setItem(key, text);
    if (storageFull && key.startsWith('cluehunt.game.')) setStorageFull(false);
    return;
  } catch (err) {
    if (!isQuotaError(err)) return console.error('Could not save', err);
  }
  // Full: drop this browser's copies of other server games (they come back from the server when
  // opened), largest first, until it fits.
  for (const victim of spareCopies(key)) {
    localStorage.removeItem(gameKey(victim));
    localStorage.removeItem(cloudKey(victim));
    try {
      localStorage.setItem(key, text);
      if (storageFull) setStorageFull(false);
      return;
    } catch { /* still full: drop another */ }
  }
  console.error(`Could not save ${key}: this browser’s storage for the hunt app is full`);
  if (key.startsWith('cluehunt.game.')) setStorageFull(true);
}

const isQuotaError = (err: unknown) => err instanceof DOMException && (err.name === 'QuotaExceededError' || err.code === 22);

/**
 * Server games whose copy here can go: not the one being saved or open in this tab, and nothing of
 * theirs waiting to be sent. Largest first.
 */
function spareCopies(saving: string): string[] {
  try {
    return spareCopiesOf(saving);
  } catch {
    return []; // the store is still loading (no game index yet)
  }
}
function spareCopiesOf(saving: string): string[] {
  const idle = (p: Record<string, unknown>) => Object.values(p).every((v) => !v || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && Object.values(v as object).every((x) => !x || (Array.isArray(x) && !x.length))));
  return index.games
    .filter((g) => g.cloud && gameKey(g.id) !== saving && g.id !== tab.openId && idle(readJson<{ pending?: Record<string, unknown> }>(cloudKey(g.id))?.pending ?? {}))
    .map((g) => ({ id: g.id, size: localStorage.getItem(gameKey(g.id))?.length ?? 0 }))
    .filter((g) => g.size > 0)
    .sort((a, b) => b.size - a.size)
    .map((g) => g.id);
}

/** This browser's storage for the app is full, so the open game's copy isn't being kept here. */
let storageFull = false;
const storageListeners = new Set<() => void>();
function setStorageFull(v: boolean) {
  storageFull = v;
  storageListeners.forEach((l) => l());
}
export function useStorageFull(): boolean {
  return useSyncExternalStore((cb) => { storageListeners.add(cb); return () => { storageListeners.delete(cb); }; }, () => storageFull);
}

/** Give every game a slug (indexes saved before slugs existed have none). */
function withSlugs(idx: GameIndex): GameIndex {
  if (idx.games.every((g) => g.slug)) return idx;
  const taken: string[] = idx.games.filter((g) => g.slug).map((g) => g.slug);
  const games = idx.games.map((g) => {
    if (g.slug) return g;
    const slug = uniqueSlug(slugify(g.title), taken);
    taken.push(slug);
    return { ...g, slug };
  });
  return { ...idx, games };
}

function loadIndex(): GameIndex {
  const idx = readJson<GameIndex>(INDEX);
  if (idx?.games?.length && idx.games.some((g) => g.id === idx.active)) {
    const slugged = withSlugs(idx);
    if (slugged !== idx) writeJson(INDEX, slugged);
    return slugged;
  }
  // First run, or upgrading from the single-game store
  const legacy = readJson<DB>(LEGACY_KEY);
  const first = legacy?.schema === SCHEMA ? legacy : blankDB('New hunt');
  const id = newGameId();
  writeJson(gameKey(id), first);
  const legacyMe = localStorage.getItem(LEGACY_ME);
  if (legacyMe) localStorage.setItem(meKey(id), legacyMe);
  localStorage.removeItem(LEGACY_KEY);
  localStorage.removeItem(LEGACY_ME);
  const fresh: GameIndex = { active: id, games: [{ id, title: first.draft.title, slug: slugify(first.draft.title), createdAt: Date.now() }] };
  writeJson(INDEX, fresh);
  return fresh;
}

function loadGame(id: string): DB {
  const g = readJson<DB>(gameKey(id));
  if (g?.schema === SCHEMA) return g;
  const fresh = blankDB('New hunt');
  writeJson(gameKey(id), fresh);
  return fresh;
}

let index: GameIndex = loadIndex();
/** This tab's game: the index's open game, or the one a player URL named (pinned). */
let tab = { openId: index.active, pinned: false };
let db: DB = loadGame(tab.openId);
const listeners = new Set<() => void>();
const ME = () => meKey(tab.openId);
const notify = () => listeners.forEach((l) => l());
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

window.addEventListener('storage', (e) => {
  if (e.key === INDEX && e.newValue) {
    index = withSlugs(JSON.parse(e.newValue) as GameIndex);
    // Follow the Builder's choice of game, unless this tab's URL names one.
    if (!tab.pinned && index.active !== tab.openId) open(index.active, false);
    else db = { ...db };
    notify();
  } else if (e.key === gameKey(tab.openId) && e.newValue) {
    db = JSON.parse(e.newValue);
    notify();
  } else if (e.key === ME() || e.key === LAST_PLAYED) {
    db = { ...db };
    notify();
  }
});

function open(id: string, pinned: boolean) {
  if (id !== tab.openId) db = loadGame(id);
  tab = { openId: id, pinned };
}

function saveIndex(next: GameIndex) {
  index = next;
  writeJson(INDEX, index);
}

function commit(next: DB) {
  const prev = db;
  db = next;
  if (!applyingRemote && index.games.find((g) => g.id === tab.openId)?.cloud) noteCloudChanges(tab.openId, prev, next);
  writeJson(gameKey(tab.openId), db);
  const meta = index.games.find((g) => g.id === tab.openId);
  if (meta && meta.title !== db.draft.title) saveIndex({ ...index, games: index.games.map((g) => (g.id === meta.id ? { ...g, title: db.draft.title } : g)) });
  notify();
}

/** The open game's features, as players see them (published version). */
export function useFeatures(): Features {
  return featuresOf(liveHunt(useDB()));
}

/* ---------------- games on this device ---------------- */

export function useGames(): GameIndex {
  return useSyncExternalStore(subscribe, () => index);
}

/** The game this tab has open (its slug is in the URLs the Builder prints). */
export function openGame(): GameMeta {
  return index.games.find((g) => g.id === tab.openId) ?? { id: tab.openId, title: db.draft.title, slug: slugify(db.draft.title), createdAt: 0 };
}

export function useOpenGame(): GameMeta {
  useSyncExternalStore(subscribe, () => tab);
  useGames();
  return openGame();
}

/** This tab's game id, and whether a player URL chose it. */
export function useTab(): { openId: string; pinned: boolean } {
  return useSyncExternalStore(subscribe, () => tab);
}

/** Open a game in this tab and for the Builder and Games Master on this device. */
export function switchGame(id: string) {
  if (!index.games.some((g) => g.id === id)) return;
  if (index.active !== id) saveIndex({ ...index, active: id });
  if (id === tab.openId && !tab.pinned) return;
  open(id, false);
  notify();
}

/** Back to the device's open game, for pages whose URL doesn't name one (Builder, Games Master). */
export function followDeviceGame() {
  if (!tab.pinned && tab.openId === index.active) return;
  open(index.active, false);
  notify();
}

export const gameBySlug = (slug: string) => index.games.find((g) => g.slug === slug);
/**
 * A phone's playing copy of the server game with this link. Player pages use
 * only these: a game made on this device (an old sample, a draft) is never
 * played in place of the server's, which is the one the Games Master sees.
 */
export const playCopy = (slug: string) => index.games.find((g) => g.slug === slug && g.server);

/** Open the game a player URL names, in this tab only. False if this device doesn't have it. */
export function openGameBySlug(slug: string): boolean {
  const meta = playCopy(slug);
  if (!meta) return false;
  if (meta.id === tab.openId && tab.pinned) return true;
  open(meta.id, true);
  notify();
  return true;
}

/**
 * Whether a player link should ask the server for this game first: it isn't
 * on this device, or all this device has is a game it made by
 * itself and hasn't played (the server's copy is the one other phones share).
 */
export function wantsServerCopy(slug: string): boolean {
  const meta = playCopy(slug);
  return !meta || (!peekGame(meta.id)?.draft.stops.length && !!readJson<Me>(meKey(meta.id))?.token);
}

export type LoadResult = 'ok' | 'missing' | 'offline';

/**
 * Load a published game from the hunt server onto this phone, to play it. A
 * game this phone made by itself with the same link moves aside to a new link.
 * Without the server there's nothing to play yet.
 */
export async function loadServerGame(slug: string): Promise<LoadResult> {
  const existing = playCopy(slug);
  const token = existing ? readJson<Me>(meKey(existing.id))?.token : undefined;
  let snap: PlaySnapshot;
  try {
    snap = await api.snapshot(slug, token);
  } catch (err) {
    if (token && err instanceof ApiFailure && err.status === 403 && existing) {
      const run = readJson<Me>(meKey(existing.id))?.run;
      rememberSignedOut(existing.id, slug);
      localStorage.removeItem(meKey(existing.id));
      try {
        snap = await api.snapshot(slug);
      } catch {
        return 'offline';
      }
      forgetOldRun(slug, run, snap.hunt.liveRun);
    } else {
      // No made-up stand-in: without the server there's no game to play yet.
      return err instanceof ApiFailure && err.status === 404 ? 'missing' : 'offline';
    }
  }
  const local = playCopy(slug);
  if (local) {
    writeJson(gameKey(local.id), dbFromSnapshot(snap));
    if (tab.openId === local.id) db = dbFromSnapshot(snap);
    writeJson(syncKey(local.id), { cursor: snap.cursor, outbox: [] } satisfies SyncState);
    notify();
    return 'ok';
  }
  if (playCopy(slug)) return 'ok'; // another tab got here first
  // Player copies have links of their own: nothing else on this device moves aside.
  const meta = addGame(dbFromSnapshot(snap), snap.slug, false, { server: true });
  writeJson(syncKey(meta.id), { cursor: snap.cursor, outbox: [] } satisfies SyncState);
  notify();
  return 'ok';
}

function dbFromSnapshot(snap: PlaySnapshot): DB {
  const publishedAt = Date.parse(snap.publishedAt) || Date.now();
  return {
    schema: SCHEMA,
    draft: snap.hunt,
    draftSavedAt: publishedAt,
    versions: [{ version: snap.version, publishedAt, hunt: snap.hunt }],
    teams: snap.teams,
    players: snap.players,
    events: [...snap.events].sort((a, b) => a.t - b.t),
    scheduled: [],
    setup: [],
    kit: [],
    rehearsal: [],
    rehearsalNotes: [],
  };
}

/* ---------------- syncing a server game ---------------- */

/** Where this phone is up to with the server, and its events the server hasn't confirmed. */
interface SyncState {
  cursor: number;
  outbox: string[];
}

const SYNC_MS = 4000;
const syncState = (id: string): SyncState => readJson<SyncState>(syncKey(id)) ?? { cursor: 0, outbox: [] };
const pendingSync = new Map<string, number>();

/** Solved checkpoints from this phone that the server didn't accept: kept to tell the player, never dropped in silence. */
export function useRefusedSolves(): HuntEvent[] {
  const d = useDB();
  const me = useMe();
  if (!me || !openGame().server) return [];
  const refused = readJson<HuntEvent[]>(refusedKey(tab.openId)) ?? [];
  if (!refused.length) return refused;
  // A teammate got there first, or the Games Master unlocked it since: nothing was lost.
  const solved = new Set(teamState(d, me.team).st.solved.map((s) => s.stopId));
  return refused.filter((e) => e.teamId === me.team.id && !solved.has(e.stopId!));
}

export function dismissRefusedSolves() {
  localStorage.removeItem(refusedKey(tab.openId));
  notify();
}

/** Events from this phone still waiting to reach the server ("saved on this phone"). */
export function usePendingSync(): number {
  useDB();
  const meta = openGame();
  return meta.server ? syncState(meta.id).outbox.length : 0;
}

function queue(id: string, eventIds: string[]) {
  const st = syncState(id);
  writeJson(syncKey(id), { ...st, outbox: [...st.outbox, ...eventIds] });
  notify();
}

/** Send this phone's waiting events, then fetch what's new. */
async function syncOnce(id: string): Promise<void> {
  if (pendingSync.has(id)) return;
  pendingSync.set(id, Date.now());
  try {
    await sendOutbox(id);
    await pull(id);
  } catch (err) {
    if (!(err instanceof ApiFailure && err.status === 0)) console.warn('Sync failed', err);
  } finally {
    pendingSync.delete(id);
  }
}

async function sendOutbox(id: string) {
  const meta = index.games.find((g) => g.id === id);
  const st = syncState(id);
  if (!meta || !st.outbox.length || id !== tab.openId) return;
  const me = getMe();
  const waiting = new Set(st.outbox);
  const events = db.events.filter((e) => waiting.has(e.id));
  let refused: string[] = [];
  for (let i = 0; i < events.length; i += 200) {
    const batch = events.slice(i, i + 200);
    try {
      if (!me?.token) throw new ApiFailure(403, 'not joined on the server');
      const result = await api.send(meta.slug, me.token, batch);
      if (result.rejected?.length) {
        const bad = new Set(result.rejected);
        const solves = batch.filter((e) => bad.has(e.id) && (e.kind === 'solved' || e.kind === 'finale_open'));
        if (solves.length) writeJson(refusedKey(id), [...(readJson<HuntEvent[]>(refusedKey(id)) ?? []), ...solves]);
        update((d) => { d.events = d.events.filter((e) => !bad.has(e.id)); });
        console.warn('The hunt server rejected unverified progress', result.rejected);
      }
    } catch (err) {
      // Refused (not ours, or from before this phone joined again): drop them, or they'd block the rest.
      if (err instanceof ApiFailure && err.status >= 400 && err.status < 500) {
        console.warn('The hunt server refused these events', err.message, batch);
        refused = [...refused, ...batch.map((e) => e.id)];
        continue;
      }
      throw err;
    }
    const sent = new Set(batch.map((e) => e.id));
    const now = syncState(id);
    writeJson(syncKey(id), { ...now, outbox: now.outbox.filter((x) => !sent.has(x)) });
  }
  if (refused.length) {
    const now = syncState(id);
    writeJson(syncKey(id), { ...now, outbox: now.outbox.filter((x) => !refused.includes(x)) });
  }
  // Events that are no longer in the game (a reset) can't be sent.
  const have = new Set(db.events.map((e) => e.id));
  const now = syncState(id);
  if (now.outbox.some((x) => !have.has(x))) writeJson(syncKey(id), { ...now, outbox: now.outbox.filter((x) => have.has(x)) });
  notify();
}

async function pull(id: string) {
  const meta = index.games.find((g) => g.id === id);
  if (!meta) return;
  const token = getMe()?.token;
  if (!token) return;
  let after = syncState(id).cursor;
  for (let page = 0; page < 20; page++) {
    let r: PlaySync;
    try {
      r = await api.events(meta.slug, after, token);
    } catch (err) {
      // The Games Master removed this player (or their token was revoked): back to joining.
      if (err instanceof ApiFailure && err.status === 403 && id === tab.openId && getMe()?.token === token) {
        const run = getMe()?.run;
        rememberSignedOut(id, meta.slug);
        forgetPlayerHere();
        void freshPreview(id, meta.slug, run);
      }
      throw err;
    }
    if (id !== tab.openId) return;
    const me = getMe();
    const movedTo = r.players.find((p) => p.id === me?.playerId)?.teamId;
    // The Games Master moved this player to another team: play on as part of it.
    if (me && movedTo && movedTo !== me.teamId) setMe({ ...me, teamId: movedTo });
    const ownTeamId = getMe()?.teamId;
    const assigned = r.teams.find((t) => t.id === ownTeamId)?.clueSetId;
    const currentAssignment = db.teams.find((t) => t.id === ownTeamId)?.clueSetId;
    if (r.version > (db.versions[db.versions.length - 1]?.version ?? 0) || assigned !== currentAssignment || (me && movedTo && movedTo !== me.teamId)) await refreshHunt(id, meta.slug);
    merge(r);
    after = r.cursor;
    writeJson(syncKey(id), { ...syncState(id), cursor: after });
    if (!r.more) break;
  }
}

/** A newer published version: play moves on to it. */
async function refreshHunt(id: string, slug: string) {
  const snap = await api.snapshot(slug, getMe()?.token);
  if (id !== tab.openId) return;
  const publishedAt = Date.parse(snap.publishedAt) || Date.now();
  update((d) => {
    d.draft = snap.hunt;
    d.draftSavedAt = publishedAt;
    d.versions = [{ version: snap.version, publishedAt, hunt: snap.hunt }];
  });
}

function merge(r: PlaySync) {
  const current = new Map(db.events.map((e) => [e.id, e]));
  const changedEvents = r.events.filter((e) => JSON.stringify(e) !== JSON.stringify(current.get(e.id)));
  const teamsChanged = r.teams.some((t) => JSON.stringify(t) !== JSON.stringify(db.teams.find((x) => x.id === t.id)));
  const playersChanged = r.players.some((p) => JSON.stringify(p) !== JSON.stringify(db.players.find((x) => x.id === p.id)));
  // The server lists every team and player each time, so one missing was removed (a duplicate join).
  const removed = db.teams.length !== r.teams.length || db.players.length !== r.players.length;
  if (!changedEvents.length && !teamsChanged && !playersChanged && !removed) return;
  update((d) => {
    d.teams = r.teams;
    d.players = r.players;
    if (removed) {
      const teams = new Set(r.teams.map((t) => t.id));
      d.events = d.events.filter((e) => !e.teamId || teams.has(e.teamId));
    }
    if (changedEvents.length) {
      const replacements = new Map(changedEvents.map((e) => [e.id, e]));
      d.events = [...d.events.filter((e) => !replacements.has(e.id)), ...changedEvents].sort((a, b) => a.t - b.t);
    }
  });
}

/**
 * Keep this tab's server game in step with the server while the page is open:
 * send this phone's events at once, and fetch everyone else's every few
 * seconds. Returns a stop function.
 */
export function startSync(id: string): () => void {
  const meta = index.games.find((g) => g.id === id);
  if (!meta?.server) return () => {};
  const tick = () => {
    if (document.visibilityState === 'visible') void syncOnce(id);
  };
  // Not joined yet: pull() has no token to sync with, so fetch the public preview again (it may have been republished).
  if (id === tab.openId && !getMe()?.token) void freshPreview(id, meta.slug, getMe()?.run);
  tick();
  const timer = setInterval(tick, SYNC_MS);
  window.addEventListener('online', tick);
  document.addEventListener('visibilitychange', tick);
  kick = tick;
  return () => {
    clearInterval(timer);
    window.removeEventListener('online', tick);
    document.removeEventListener('visibilitychange', tick);
    if (kick === tick) kick = () => {};
  };
}

/** Sync now (after this phone records something). */
let kick: () => void = () => {};

/** Whether a slug is free for game `id` (null), or why not. */
export function slugProblem(slug: string, id?: string): string | null {
  return slugError(slug, takenSlugs(false, id));
}

/** A free slug suggested by a title. */
export function suggestSlug(title: string, id?: string): string {
  return uniqueSlug(slugify(title), takenSlugs(false, id));
}

/**
 * The links in use among player copies (`server`) or among this device's other games.
 * The two are kept apart: an organiser's phone holds its own copy of a server game and,
 * once it opens a join link, a player copy too, under the same link. Neither may rename
 * the other (that once turned a real game into "…-2", "…-3" copies cut off from the server).
 */
function takenSlugs(server: boolean, id?: string): string[] {
  return index.games.filter((g) => g.id !== id && !!g.server === server).map((g) => g.slug);
}

/** Change a game's slug. Refused once it's published (links may be printed) or if taken. */
export function setGameSlug(id: string, slug: string): string | null {
  const problem = slugProblem(slug, id);
  if (problem) return problem;
  saveIndex({ ...index, games: index.games.map((g) => (g.id === id ? { ...g, slug } : g)) });
  notify();
  return null;
}

function addGame(g: DB, slug: string, makeActive: boolean, flags: Pick<GameMeta, 'server' | 'sample' | 'cloud'> = {}): GameMeta {
  const taken = takenSlugs(!!flags.server);
  const meta: GameMeta = { id: newGameId(), title: g.draft.title, slug: slugError(slug, taken) ? uniqueSlug(slugify(slug), taken) : slug, createdAt: Date.now(), ...flags };
  writeJson(gameKey(meta.id), g);
  saveIndex({ active: makeActive ? meta.id : index.active, games: [...index.games, meta] });
  return meta;
}

/** Create a game (blank, a copy of the open one, or from a hunt file) and open it. */
export function newGame(opts: { title: string; from: NewGameFrom; features?: Features; slug?: string; file?: HuntPackage }): string {
  const now = Date.now();
  const g = (opts.from === 'file' || opts.from === 'example') && opts.file ? dbFromPackage(opts.file, opts.title, now) : opts.from === 'copy' ? copyDB(db, opts.title, opts.features, now) : blankDB(opts.title, opts.features, now);
  if ((opts.from === 'file' || opts.from === 'example') && opts.features) g.draft.features = structuredClone(opts.features);
  const meta = addGame(g, opts.slug || slugify(g.draft.title), true);
  db = g;
  tab = { openId: meta.id, pinned: false };
  notify();
  return meta.id;
}

/** Delete a game and its data from this device. The last game can't be deleted. */
export function deleteGame(id: string): boolean {
  if (index.games.length <= 1 || !index.games.some((g) => g.id === id)) return false;
  const games = index.games.filter((g) => g.id !== id);
  localStorage.removeItem(gameKey(id));
  localStorage.removeItem(meKey(id));
  localStorage.removeItem(syncKey(id));
  localStorage.removeItem(refusedKey(id));
  localStorage.removeItem(cloudKey(id));
  if (localStorage.getItem(LAST_PLAYED) === id) localStorage.removeItem(LAST_PLAYED);
  const active = index.active === id ? games[0].id : index.active;
  saveIndex({ active, games });
  if (tab.openId === id) open(active, false);
  notify();
  return true;
}

/** A game's data without opening it. */
export function peekGame(id: string): DB | null {
  if (id === tab.openId) return db;
  const g = readJson<DB>(gameKey(id));
  return g?.schema === SCHEMA ? g : null;
}

/** The game this phone last joined, if it's still here. */
export function lastPlayed(): GameMeta | undefined {
  const id = localStorage.getItem(LAST_PLAYED);
  return index.games.find((g) => g.id === id && g.server); // only server games are played
}

export function useLastPlayed(): GameMeta | undefined {
  useDB();
  useGames();
  return lastPlayed();
}

/**
 * The hunt to offer "Continue" for: the one this phone last joined, while it
 * still plays there (not left, not removed by a new run) and that run hasn't
 * ended. Checks with the server when there's signal (a new run revokes the
 * phone's player), then answers from the copy on the phone.
 */
export function useContinuable(): GameMeta | undefined {
  const d = useDB();
  useGames();
  const g = lastPlayed();
  const me = g ? readJson<Me>(meKey(g.id)) : null;
  // What the server says now (the copy here may be behind): null until it answers, or with no signal.
  const [server, setServer] = useState<{ id: string; over: boolean } | null>(null);
  useEffect(() => {
    if (!g || !me?.token) return;
    let live = true;
    api.snapshot(g.slug, me.token).then(
      (snap) => live && setServer({ id: g.id, over: E.sessionState(snap.events, snap.teams.find((t) => t.id === me.teamId)?.session ?? 'live').ended }),
      (err) => {
        if (!live || !(err instanceof ApiFailure)) return;
        // 403: a new run removed this player; 404: the hunt is gone.
        if (err.status === 403 || err.status === 404) setServer({ id: g.id, over: true });
      },
    );
    return () => {
      live = false;
    };
  }, [g?.id, me?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!g || !me) return undefined;
  if (server?.id === g.id) return server.over ? undefined : g;
  const copy = g.id === tab.openId ? d : peekGame(g.id);
  const team = copy?.teams.find((t) => t.id === me.teamId);
  if (copy && team && E.sessionState(copy.events, team.session).ended) return undefined;
  return g;
}

/**
 * Which game an old-style tag link (/t/<CODE>, printed during the prototype)
 * belongs to: the game this phone last joined if it has the code, else the only
 * server game on this device with that code.
 */
export function gameForCode(code: string): GameMeta | undefined {
  const c = E.normalizeCode(code);
  if (!c) return undefined;
  const has = (g: GameMeta) => {
    const d = peekGame(g.id);
    return !!d && liveHunt(d).stops.some((s) => E.normalizeCode(s.code) === c);
  };
  const last = lastPlayed();
  if (last?.server && has(last)) return last;
  const found = index.games.filter((g) => g.server && has(g));
  return found.length === 1 ? found[0] : undefined;
}

/**
 * Which game a typed team code or starter key belongs to (on the server this
 * looks across every game; here, across the games on this device).
 */
export function gameForJoinCode(text: string): { game: GameMeta; teamCode?: string; starterKey?: string } | undefined {
  const c = E.normalizeCode(text);
  if (!c) return undefined;
  const order = [lastPlayed(), ...index.games].filter((g): g is GameMeta => !!g?.server);
  for (const game of order) {
    const team = peekGame(game.id)?.teams.find((t) => !t.bot && E.normalizeCode(t.code) === c);
    if (team) return { game, teamCode: team.code };
  }
  for (const game of order) {
    const d = peekGame(game.id);
    const hunt = d && liveHunt(d);
    if (hunt && featuresOf(hunt).starterKey && E.normalizeCode(hunt.starterKey) === c) return { game, starterKey: hunt.starterKey.toUpperCase() };
  }
  return undefined;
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
  return useSyncExternalStore(subscribe, () => db);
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

/** Unique enough across phones: ids from several phones meet on the server. */
export const uid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

function append(session: SessionKind, evs: E.NewEvent[]) {
  if (!evs.length) return;
  const added: HuntEvent[] = [];
  update((d) => {
    let t = Date.now();
    for (const e of evs) {
      const ev: HuntEvent = { ...e, id: uid('e'), t: t++, session };
      d.events.push(ev);
      added.push(ev);
    }
  });
  // On a server game, this phone's own events go to the server (and wait here without signal).
  if (openGame().server) {
    const mine = added.filter((e) => E.PLAYER_EVENT_KINDS.has(e.kind) && e.playerId && e.playerId === getMe()?.playerId);
    if (mine.length) {
      queue(tab.openId, mine.map((e) => e.id));
      kick();
    }
  }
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
  liftPuzzleTeams(h); // an older draft's puzzles: who plays them, and their answers, move to their checkpoints
  rememberDraft();
  update((d) => {
    d.draft = h;
    d.draftSavedAt = Date.now();
  });
}

/* ---------------- undo, and starting again from the server ---------------- */

// The Builder's undo history: drafts before each edit, for the open game, this tab only. Edits within
// a second of each other (typing a word) are one step.
const history = { id: '', past: [] as Hunt[], future: [] as Hunt[], at: 0 };
const HISTORY_MAX = 100;
function rememberDraft() {
  if (history.id !== tab.openId) Object.assign(history, { id: tab.openId, past: [], future: [], at: 0 });
  const now = Date.now();
  if (!history.past.length || now - history.at > 1000) {
    history.past.push(db.draft);
    if (history.past.length > HISTORY_MAX) history.past.shift();
  }
  history.at = now;
  history.future = [];
}
function putDraft(h: Hunt) {
  update((d) => {
    d.draft = h;
    d.draftSavedAt = Date.now();
  });
}

/** Whether the Builder can undo or redo an edit to the open game's draft. */
export function useDraftHistory(): { undo: boolean; redo: boolean } {
  useDB();
  const mine = history.id === tab.openId;
  return { undo: mine && history.past.length > 0, redo: mine && history.future.length > 0 };
}

export function undoDraft() {
  if (history.id !== tab.openId) return;
  const prev = history.past.pop();
  if (!prev) return;
  history.future.push(db.draft);
  history.at = 0;
  putDraft(prev);
}

export function redoDraft() {
  if (history.id !== tab.openId) return;
  const next = history.future.pop();
  if (!next) return;
  history.past.push(db.draft);
  history.at = 0;
  putDraft(next);
}

/** Throw away the draft's unpublished changes: back to the live version (undoable). */
export function discardUnpublished() {
  const live = db.versions[db.versions.length - 1]?.hunt;
  if (!live) return;
  history.at = 0;
  saveDraft(structuredClone(live));
}

/**
 * Start this device's copy of a server game again from the server: the draft, versions, teams, play
 * and setup all come down fresh, and changes not yet sent from here are dropped. Null, or why not.
 */
export async function reloadFromServer(): Promise<string | null> {
  const meta = openGame();
  if (!meta.cloud) return 'This game lives on this device only: there’s no server copy to reload.';
  const id = meta.id;
  saveCloud(id, { ...blankCloud(), liveEpoch: cloudState(id).liveEpoch });
  applyingRemote = true;
  try {
    update((d) => {
      delete d.sync;
      d.teams = [];
      d.players = [];
      d.events = [];
      for (const k of ITEM_LISTS) (d as unknown as Record<string, unknown>)[k] = [];
    });
  } finally {
    applyingRemote = false;
  }
  Object.assign(history, { id, past: [], future: [], at: 0 });
  await syncCloud(id);
  return cloudState(id).error ?? null;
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

/** Publish the draft as a new version. On a server game, through the server (null, or why it failed). */
export async function publish(): Promise<string | null> {
  const problem = clueSetPublishProblem(db.draft);
  if (problem) return problem;
  if (openGame().cloud) return publishCloud(tab.openId);
  update((d) => {
    const version = (d.versions[d.versions.length - 1]?.version ?? 0) + 1;
    d.versions.push({ version, publishedAt: Date.now(), hunt: structuredClone(d.draft) });
    d.setup = refreshSetup(d.setup, d.draft);
    d.rehearsal = refreshRehearsal(d.rehearsal, d.draft);
  });
  return null;
}

/* ---------------- player identity ---------------- */

export interface Me {
  playerId: string;
  teamId: string;
  /** For a server game: sent with this phone's events. */
  token?: string;
  /** The live run joined (the preview's liveRun): a sign-in from an earlier run is no use after Start a new run. */
  run?: number;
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

/**
 * Updates this phone recorded that the server hasn't confirmed yet. Before the
 * phone stops being this player (Leave, or joining as someone else), send them,
 * or the team would lose that progress. Returns an error to show, or null.
 */
async function sendBeforeSwitching(): Promise<string | null> {
  if (!openGame().server || !getMe()) return null;
  const id = tab.openId;
  if (syncState(id).outbox.length) {
    try {
      await sendOutbox(id);
    } catch { /* still waiting: reported below */ }
  }
  const waiting = syncState(id).outbox.length;
  return waiting
    ? `This phone has ${waiting} ${waiting === 1 ? 'update' : 'updates'} the hunt server hasn’t received yet. Find signal or the venue Wi-Fi so ${waiting === 1 ? 'it sends' : 'they send'}, then try again; otherwise your team loses that progress.`
    : null;
}

/** Stop playing on this phone. Refuses (with a message) while progress is still waiting to send. */
export async function leave(): Promise<string | null> {
  const blocked = await sendBeforeSwitching();
  if (blocked) return blocked;
  const token = getMe()?.token;
  if (openGame().server && token) void api.leave(openGame().slug, token).catch((err) => console.warn('Could not revoke player token', err));
  forgetPlayerHere();
  return null;
}

/** Delete this player's own details from the server, and stop playing here. */
export async function eraseMe(): Promise<string | null> {
  const token = getMe()?.token;
  if (!openGame().server || !token) return 'There’s nothing on the server to delete.';
  try { await api.eraseMe(openGame().slug, token); } catch (err) { return (err as Error).message; }
  forgetPlayerHere();
  return null;
}

/** Tell the Games Master and whoever runs the site about a problem. */
export async function reportProblem(text: string, playerId?: string): Promise<string | null> {
  const token = getMe()?.token;
  if (!openGame().server || !token) return 'Only hunts on the server can take a report.';
  try { await api.report(openGame().slug, token, { text, ...(playerId ? { playerId } : {}) }); return null; } catch (err) { return (err as Error).message; }
}

/**
 * The server signed this phone out of a game (its player carried on in another
 * browser or app, the Games Master removed them, or a new run started). Keep
 * the name and code it played under, so the join page can say what happened
 * and fill in "Carry on" (the code still works in the first case).
 */
export interface SignedOut {
  name: string;
  code: string;
  at: number;
  run?: number; // the live run it was in (Me.run)
}
const signedOutKey = (slug: string) => `cluehunt.signedOut.${slug}`;

function rememberSignedOut(gameId: string, slug: string) {
  const me = readJson<Me>(meKey(gameId));
  const copy = gameId === tab.openId ? db : peekGame(gameId);
  const team = copy?.teams.find((t) => t.id === me?.teamId);
  const player = copy?.players.find((p) => p.id === me?.playerId);
  if (team?.code) writeJson(signedOutKey(slug), { name: player?.name ?? '', code: team.code, at: Date.now(), ...(me?.run !== undefined ? { run: me.run } : {}) } satisfies SignedOut);
}

/**
 * Where this phone was signed out of the hunt, to offer Carry on. Only if it was in the current
 * live run: after Start a new run the old team and player are gone, so the phone joins afresh.
 * `run`: the preview's liveRun (undefined from an older server: kept, as before).
 */
export function signedOutFrom(slug: string, run?: number): SignedOut | null {
  const s = readJson<SignedOut>(signedOutKey(slug));
  if (s && run !== undefined && s.run !== run) {
    clearSignedOut(slug);
    return null;
  }
  return s;
}

export function clearSignedOut(slug: string) {
  localStorage.removeItem(signedOutKey(slug));
}

/**
 * Signed out because the Games Master started a new run (not carried on elsewhere): the old
 * player and team are gone, so don't offer Carry on. `joined`: the run this phone joined (Me.run).
 */
function forgetOldRun(slug: string, joined: number | undefined, current: number | undefined) {
  if (current !== undefined && joined !== current) clearSignedOut(slug);
}

/** After a sign-out: the current public preview (new run number included), and drop Carry on if it's a new run. */
async function freshPreview(id: string, slug: string, joined: number | undefined) {
  let snap: PlaySnapshot;
  try {
    snap = await api.snapshot(slug);
  } catch {
    return; // offline: the join screen checks again when it loads the hunt
  }
  forgetOldRun(slug, joined, snap.hunt.liveRun);
  if (tab.openId !== id || getMe()) return;
  db = dbFromSnapshot(snap);
  writeJson(gameKey(id), db);
  notify();
}

/** This phone no longer plays the open server game: keep only its public preview. */
function forgetPlayerHere() {
  if (openGame().server) {
    const preview = { ...db.draft, starterKey: '', stops: [], needs: E.deviceNeeds(db.draft) };
    db = { ...db, draft: preview, versions: [{ version: db.versions.at(-1)?.version ?? 1, publishedAt: Date.now(), hunt: preview }], teams: [], players: [], events: [] };
    writeJson(gameKey(tab.openId), db);
    writeJson(syncKey(tab.openId), { cursor: 0, outbox: [] } satisfies SyncState);
  }
  setMe(null);
}

export function useMe() {
  const d = useDB();
  const me = getMe();
  const player = me ? d.players.find((p) => p.id === me.playerId) : undefined;
  const team = player ? d.teams.find((t) => t.id === player.teamId) : undefined;
  return player && team ? { player, team } : null;
}

/** sameName: someone with this name already plays solo (probably this person on another phone or browser). */
export type JoinResult = { ok: true } | { ok: false; error: string; sameName?: boolean };

/** Join the open game: through the server for a server game, else on this device. */
export type JoinMode = 'solo' | 'team' | 'rejoin';

/** A solo player's own team code ("SOLO-…"), which they can use to carry on from another phone. */
export function isSoloCode(code: string): boolean {
  return E.normalizeCode(code).startsWith('SOLO');
}

/**
 * Join the open game. `rejoin` carries on with an existing team (a team code or
 * a solo player's own code) from a new phone or browser: no starter key, and a
 * solo player gets their own player back.
 */
export async function joinHunt(opts: { name: string; mode: JoinMode; teamCode?: string; starterKey?: string; newPlayer?: boolean; carryOn?: boolean }): Promise<JoinResult> {
  const blocked = await sendBeforeSwitching();
  if (blocked) return { ok: false, error: blocked };
  if (!openGame().server) return joinLocal(opts);
  const pendingToken = getMe()?.token;
  if (pendingToken && !db.draft.stops.length) {
    try {
      const snap = await api.snapshot(openGame().slug, pendingToken);
      db = dbFromSnapshot(snap);
      writeJson(gameKey(tab.openId), db);
      notify();
      return { ok: true };
    } catch { /* An expired token needs a fresh join. */ }
  }
  if (!opts.name.trim()) return { ok: false, error: 'Add your name so the Games Master knows who you are.' };
  const id = tab.openId;
  const slug = openGame().slug;
  try {
    const r = await api.join(slug, { name: opts.name.trim(), mode: opts.mode, teamCode: opts.teamCode, starterKey: opts.starterKey, ...(opts.newPlayer ? { newPlayer: true } : {}), ...(opts.carryOn ? { carryOn: true } : {}) });
    if (tab.openId !== id) return { ok: false, error: 'You switched hunts while joining. Try again.' };
    const run = liveHunt().liveRun; // the preview this phone joined from
    setMe({ playerId: r.player.id, teamId: r.team.id, token: r.token, ...(run !== undefined ? { run } : {}) });
    const snap = await api.snapshot(slug, r.token);
    db = dbFromSnapshot(snap);
    writeJson(gameKey(id), db);
    writeJson(syncKey(id), { cursor: snap.cursor, outbox: [] } satisfies SyncState);
    localStorage.removeItem(refusedKey(id));
    notify();
    localStorage.setItem(LAST_PLAYED, id);
    clearSignedOut(slug);
    kick();
    return { ok: true };
  } catch (err) {
    if (err instanceof ApiFailure && err.status === 0) return { ok: false, error: 'No signal right now. Join where you have signal or the venue Wi-Fi; after that the hunt works in dead spots too.' };
    if (err instanceof ApiFailure && err.status === 409 && opts.mode === 'solo') return { ok: false, error: err.message, sameName: true };
    return { ok: false, error: err instanceof Error ? err.message : 'Couldn’t join. Try again.' };
  }
}

function joinLocal(opts: { name: string; mode: JoinMode; teamCode?: string }): JoinResult {
  const name = opts.name.trim();
  if (!name) return { ok: false, error: 'Add your name so the Games Master knows who you are.' };
  let team: Team | undefined;
  const live = E.sessionState(db.events, 'live');
  const latestWave = Math.max(1, ...live.wavesStarted.keys());
  if (opts.mode === 'team' && !featuresOf(liveHunt()).teams) return { ok: false, error: 'Everyone plays solo in this hunt.' };
  if (opts.mode === 'team' || opts.mode === 'rejoin') {
    const code = E.normalizeCode(opts.teamCode ?? '');
    team = code ? db.teams.find((t) => E.normalizeCode(t.code) === code && !t.bot) : undefined;
    const printed = !team && opts.mode === 'team' ? printedJoinCode(liveHunt(), code) : undefined;
    if (printed) {
      const clueSetId = printed.clueSetId && liveHunt().clueSets?.some((s) => s.id === printed.clueSetId) ? printed.clueSetId : undefined;
      const wave = E.printedTeamWave(live.wavesStarted.size ? Math.max(...live.wavesStarted.keys()) : 0, E.eventDay(liveHunt(), db.events).waves, !!liveHunt().clueSets?.length && !clueSetId);
      team = { id: uid('t'), name: printed.label || 'Team', code: printed.code, wave, session: 'live', ...(clueSetId ? { clueSetId } : {}) };
    }
    if (!team) return { ok: false, error: opts.mode === 'rejoin' ? 'We don’t recognise that code. It’s your team code, or the code shown on your clue screen if you play solo.' : 'We don’t recognise that team code. It’s on your table card.' };
    const own = opts.mode === 'rejoin' && isSoloCode(team.code) ? db.players.find((p) => p.teamId === team!.id) : undefined;
    if (own) {
      setMe({ playerId: own.id, teamId: own.teamId });
      localStorage.setItem(LAST_PLAYED, tab.openId);
      return { ok: true };
    }
  }
  const player: Player = { id: uid('p'), name, teamId: '' };
  update((d) => {
    if (team && !d.teams.some((t) => t.id === team!.id)) d.teams.push(team);
    if (!team) {
      // With Builder teams, wait in the next wave until the Games Master puts them in a team.
      team = { id: uid('t'), name, code: `SOLO-${Math.random().toString(36).slice(2, 6).toUpperCase()}`, wave: liveHunt().clueSets?.length ? (live.wavesStarted.size ? latestWave + 1 : 1) : latestWave, session: 'live' };
      d.teams.push(team);
    }
    player.teamId = team.id;
    d.players.push(player);
    d.events.push({ id: uid('e'), t: Date.now(), kind: 'join', session: team.session, teamId: team.id, playerId: player.id });
  });
  setMe({ playerId: player.id, teamId: player.teamId });
  localStorage.setItem(LAST_PLAYED, tab.openId);
  return { ok: true };
}

/* ---------------- derived views ---------------- */

/** One team's view: the hunt in the order it visits the checkpoints (routes.ts), its session and progress. */
export function teamState(d: DB, team: Team) {
  const hunt = huntForTeam(huntForClueSet(liveHunt(d), team), team, d.events);
  const session = E.sessionState(d.events, team.session);
  return { hunt, session, st: E.deriveTeam(hunt, team, d.events, session) };
}

/**
 * Teams whose wave hasn't started: `ready` can start now; `blocked` joined but still need a Builder
 * team. `joined` counts the ready teams that have players (the ones worth saying "start" for).
 */
export function waitingToStart(d: DB, session: SessionKind = 'live') {
  const started = E.sessionState(d.events, session).wavesStarted;
  const waiting = d.teams.filter((t) => t.session === session && !started.has(t.wave));
  const hasPlayers = (t: Team) => d.players.some((p) => p.teamId === t.id);
  const blocked = unassignedTeams(liveHunt(d), waiting.filter(hasPlayers));
  const ready = waiting.filter((t) => !blocked.includes(t));
  return { ready, blocked, joined: ready.filter(hasPlayers).length };
}

/** The live run's final standings, best first: what a new run keeps under Past runs. */
export function runResults(d: DB): RunResults {
  const { hunt, session, states } = allTeamStates(d, 'live');
  const now = Date.now();
  const starts = [...session.wavesStarted.values()];
  const ranked = liveStandings(states, now);
  const waiting = states.filter((s) => !s.started && d.players.some((p) => p.teamId === s.team.id)).sort((a, b) => a.team.name.localeCompare(b.team.name));
  const teams = [...ranked.map(({ st }, i) => ({ s: st, tieBreak: rankTieSummary(ranked, i, now) })), ...waiting.map((s) => ({ s, tieBreak: 'Wave did not start.' }))]
    .map(({ s, tieBreak }) => ({
      name: s.team.name,
      players: d.players.filter((p) => p.teamId === s.team.id).map((p) => p.name),
      score: s.score,
      solved: s.solved.length,
      finished: s.finished,
      finishedAt: s.finishedAt,
      hintsUsed: s.hintsUsed,
      elapsedMs: s.started ? E.elapsedMs(s, now) : null,
      pings: s.pings,
      wrongTotal: s.wrongTotal,
      breakdown: s.breakdown,
      tieBreak,
    }));
  return { title: hunt.title, stops: hunt.stops.length, startedAt: starts.length ? Math.min(...starts) : null, endedAt: now, teams };
}

export function allTeamStates(d: DB, session: SessionKind) {
  const hunt = liveHunt(d);
  const ss = E.sessionState(d.events, session);
  // Each team in its own order; `hunt` stays the organiser's list.
  return { hunt, session: ss, states: d.teams.filter((t) => t.session === session).map((t) => E.deriveTeam(huntForTeam(huntForClueSet(hunt, t), t, d.events), t, d.events, ss)) };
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

export function scanCode(me: { player: Player; team: Team }, code: string): E.CodeResult {
  // A tag link from another game: its stop codes mean nothing here.
  const link = parseGameLink(code);
  if (link && link.slug !== openGame().slug) return { kind: 'unknown', events: [] };
  const { hunt, session, st, team } = ctx(me.team.id);
  const r = E.submitCode(hunt, st, session, code, me.player.id, clock(team));
  append(team.session, r.events);
  return r;
}

/**
 * A scanned code that is the current checkpoint's answer (a QR tangram puts the answer in its code):
 * answer with it. Null when it isn't the answer, so a wrong scan never costs a wrong-answer penalty.
 */
export function scanAnswer(me: { player: Player; team: Team }, text: string): (E.AnswerResult & { stop: Stop }) | null {
  const word = text.trim();
  if (!/^[A-Za-z][A-Za-z '-]{0,59}$/.test(word)) return null; // links and checkpoint codes go to scanCode
  const { hunt, session, st, team } = ctx(me.team.id);
  const stop = st.stop;
  // Any text will do: that's for typing, or a stray QR code would solve it.
  if (!stop?.answer || stop.answer.match === 'any' || !E.checkAnswer(stop.answer, word, hunt.seal?.salt)) return null;
  const r = E.submitAnswer(hunt, st, session, word, me.player.id, clock(team));
  if (r.kind !== 'solved') return null;
  append(team.session, r.events);
  return { ...r, stop };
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

/**
 * At a finale with a second lock: which lock this team opens, the team that has the first lock, and
 * whether this phone is still sending its progress (so the order isn't settled yet).
 */
export function finaleRace(d: DB, team: Team): { lock: 'first' | 'second' | null; first: string | null; chosen: boolean; checking: boolean } {
  const { hunt, st } = teamState(d, team);
  const { states } = allTeamStates(d, team.session);
  const lock = E.finaleLock(hunt, st, states);
  const first = states.find((o) => o.team.id !== team.id && E.finaleLock(hunt, o, states) === 'first')?.team.name ?? null;
  const meta = index.games.find((g) => g.id === tab.openId);
  // chosen: the Games Master gave out a lock, so "got here first" may not be true.
  return { lock, first, chosen: states.some((o) => o.lockChoice), checking: !!meta?.server && syncState(meta.id).outbox.length > 0 };
}

/** Send and fetch now (the finale's race needs the server's order at once). */
export function syncNow() {
  kick();
}

/** The second lock's code for the finale's combination, or null (a wrong combination counts as a wrong try). */
export function secondLockCode(me: { player: Player; team: Team }, combo: string): string | null {
  const { hunt, st, team } = ctx(me.team.id);
  const code = E.secondLockCode(hunt, combo);
  if (code === null && st.stop && st.index === E.finaleIndex(hunt)) append(team.session, [{ kind: 'finale_wrong', teamId: team.id, playerId: me.player.id, stopId: st.stop.id, data: { combo } }]);
  return code;
}

/** Share where the team is (hunts with trackTeams on): the Games Master's map shows it. */
export function shareWhere(me: { player: Player; team: Team }, fix: { lat: number; lng: number; acc: number }) {
  append(me.team.session, [{ kind: 'where', teamId: me.team.id, playerId: me.player.id, data: { lat: +fix.lat.toFixed(6), lng: +fix.lng.toFixed(6), acc: Math.round(fix.acc) } }]);
}

export function askForHelp(me: { player: Player; team: Team }, stopId: string | undefined, text: string) {
  append(me.team.session, [{ kind: 'help', teamId: me.team.id, playerId: me.player.id, stopId, data: { text } }]);
}

/** A radar ping: its band (for the Games Master), and the distance and bearing (shown on this team's phones). */
export function recordPing(me: { player: Player; team: Team }, stopId: string, band: string, acc: number | null, dist?: number, bearing?: number) {
  const where = dist === undefined ? {} : { dist: Math.round(dist), ...(bearing === undefined ? {} : { bearing: Math.round(bearing) }) };
  append(me.team.session, [{ kind: 'ping', teamId: me.team.id, playerId: me.player.id, stopId, data: { band, acc, ...where } }]);
}

/* ---------------- Games Master commands (all logged) ---------------- */

export const gm = {
  unlock(team: Team, reason = '') {
    const { st } = ctx(team.id);
    if (!st.stop) return;
    // Players' phones hold the digit sealed by its answer, which a GM unlock doesn't have.
    const { digit, letter } = st.stop;
    append(team.session, [{ kind: 'gm_unlock', teamId: team.id, stopId: st.stop.id, data: { reason, ...(digit !== undefined ? { digit } : {}), ...(letter ? { letter } : {}) } }]);
  },
  grantHint(team: Team) {
    const { st } = ctx(team.id);
    if (!st.stop || st.hintsShown >= 3) return false;
    append(team.session, [{ kind: 'gm_hint', teamId: team.id, stopId: st.stop.id, data: { tier: st.hintsShown + 1 } }]);
    return true;
  },
  /** A checkpoint the Games Master checks: approve the team's solve, and it moves on. */
  approve(team: Team) {
    const { st } = ctx(team.id);
    if (!st.awaiting) return;
    append(team.session, [{ kind: 'gm_approve', teamId: team.id, stopId: st.awaiting.stopId }]);
  },
  /** …or send it back to finish the checkpoint properly, with a reason its phones show. */
  sendBack(team: Team, reason = '') {
    const { st } = ctx(team.id);
    if (!st.awaiting) return;
    append(team.session, [{ kind: 'gm_reject', teamId: team.id, stopId: st.awaiting.stopId, data: { reason } }]);
  },
  /** Give a team points, or take them away (pts below zero), at any time. */
  points(team: Team, pts: number, reason = '') {
    const data = E.gmPointsData({ pts, reason });
    if (!data) return false;
    append(team.session, [{ kind: 'gm_points', teamId: team.id, data }]);
    return true;
  },
  unlockHotCold(team: Team) {
    const { st } = ctx(team.id);
    if (!st.stop) return;
    append(team.session, [{ kind: 'gm_hotcold', teamId: team.id, stopId: st.stop.id }]);
  },
  /** At a finale with a second lock: give this team the first lock or the second (null: by who got there first). */
  finaleLock(team: Team, lock: 'first' | 'second' | null) {
    append(team.session, [{ kind: 'gm_lock', teamId: team.id, data: { lock } }]);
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
    const joined = db.teams.filter((t) => t.session === session && t.wave === n && db.players.some((p) => p.teamId === t.id));
    if (session === 'live' && liveHunt().clueSets?.length && (!joined.length || unassignedTeams(liveHunt(), joined).length)) return;
    const ids = db.teams.filter((t) => t.session === session && t.wave === n).map((t) => t.id);
    const routes = assignRoutes(liveHunt(), ids, n);
    append(session, [{ kind: 'wave', data: { n, teams: ids.length, ...(Object.keys(routes).length ? { routes } : {}) } }]);
  },
  /**
   * Waves off: start every team that's waiting, together. Before the hunt that's everyone, in wave 1;
   * after it, late teams start now in a wave of their own. Teams that still need a Builder team wait.
   */
  startWaiting(session: SessionKind = 'live') {
    const { ready } = waitingToStart(db, session);
    const started = E.sessionState(db.events, session).wavesStarted;
    if (!ready.length && started.size) return;
    const n = started.size ? Math.max(...started.keys()) + 1 : 1;
    const ids = new Set(ready.map((t) => t.id));
    update((d) => { for (const t of d.teams) if (ids.has(t.id)) t.wave = n; });
    gm.startWave(n, session);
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
  /** Take back End hunt (and Reveal results, if pressed since): the same run carries on. */
  undoEnd(session: SessionKind = 'live') {
    const undoes = db.events.filter((e) => e.session === session && (e.kind === 'end' || e.kind === 'reveal')).map((e) => e.id);
    if (undoes.length) append(session, [{ kind: 'unend', data: { undoes } }]);
  },
  reveal(session: SessionKind = 'live') {
    append(session, [{ kind: 'reveal' }]);
  },
  /** The event day (hosts, date, window, hide time, hunt length): every phone picks it up, and it stays for the next run. */
  setDay(day: E.EventDay) {
    append('live', [{ kind: 'day', data: { ...E.cleanDay(day) } }]);
  },
  /**
   * Before the event: remove every live team, player and event (sample teams
   * and practice play), on the server for a server game. Returns an error to show.
   */
  async resetLive(keepResults = false): Promise<string | null> {
    const meta = openGame();
    if (meta.cloud) {
      // Send what's queued first (an End hunt pressed a moment ago), and keep background syncs
      // out until the clear is done, so nothing from this run reaches the server after it.
      while (cloudBusy.has(meta.id)) await new Promise((r) => setTimeout(r, 100));
      await syncCloud(meta.id);
      cloudBusy.add(meta.id);
      try {
        await api.resetLive(meta.slug, keepResults ? runResults(db) : undefined);
      } catch (err) {
        return err instanceof Error ? err.message : 'Couldn’t clear the live game.';
      } finally {
        cloudBusy.delete(meta.id);
      }
    }
    update((d) => {
      d.scheduled = []; // the old run's scheduled announcements mustn't go out in the next one
      const live = new Set(d.teams.filter((t) => t.session === 'live').map((t) => t.id));
      d.teams = d.teams.filter((t) => !live.has(t.id));
      d.players = d.players.filter((p) => !live.has(p.teamId));
      d.events = d.events.filter((e) => e.session !== 'live' || e.kind === 'day'); // the event day stays
    });
    if (meta.cloud) await syncCloud(meta.id);
    return null;
  },

  /**
   * Take a player out (a duplicate join): their phone is signed out, and a solo
   * team left with nobody goes too, with its progress. Returns an error to show.
   */
  async removePlayer(playerId: string): Promise<string | null> {
    const meta = openGame();
    if (meta.cloud) {
      try {
        await api.removePlayer(meta.slug, playerId);
      } catch (err) {
        return err instanceof Error ? err.message : 'Couldn’t remove that player.';
      }
    }
    update((d) => {
      const p = d.players.find((x) => x.id === playerId);
      if (!p) return;
      d.players = d.players.filter((x) => x.id !== playerId);
      const team = d.teams.find((t) => t.id === p.teamId);
      if (team && isSoloCode(team.code) && !d.players.some((x) => x.teamId === team.id)) {
        d.teams = d.teams.filter((t) => t.id !== team.id);
        d.events = d.events.filter((e) => e.teamId !== team.id);
      }
    });
    if (meta.cloud) await syncCloud(meta.id);
    return null;
  },

  /** Remove a team and its players (server.removeTeam). Returns an error to show, or null. */
  async removeTeam(teamId: string): Promise<string | null> {
    const meta = openGame();
    const team = db.teams.find((t) => t.id === teamId);
    if (!team) return null;
    const hasPlayers = db.players.some((p) => p.teamId === teamId);
    if (hasPlayers && E.sessionState(db.events, team.session).wavesStarted.has(team.wave)) return 'This team is playing: its wave has started. Remove its players first if they’ve left.';
    if (meta.cloud) {
      try {
        await api.removeTeam(meta.slug, teamId);
      } catch (err) {
        return err instanceof Error ? err.message : 'Couldn’t remove that team.';
      }
      // A change to it still waiting to send would make it again.
      const st = cloudState(meta.id);
      const gone = new Set(db.events.filter((e) => e.teamId === teamId).map((e) => e.id));
      saveCloud(meta.id, { ...st, pending: { ...st.pending, teams: st.pending.teams?.filter((x) => x !== teamId), events: st.pending.events?.filter((x) => !gone.has(x)) } });
    }
    update((d) => {
      d.teams = d.teams.filter((t) => t.id !== teamId);
      d.players = d.players.filter((p) => p.teamId !== teamId);
      d.events = d.events.filter((e) => e.teamId !== teamId);
    });
    if (meta.cloud) await syncCloud(meta.id);
    return null;
  },

  /** Add a live team and, for a server game, wait until the server has it (so players can be moved into it). Returns an error to show, or null. */
  async addTeam(team: Team): Promise<string | null> {
    const meta = openGame();
    update((d) => { d.teams.push(team); });
    if (!meta.cloud) return null;
    await syncCloud(meta.id);
    return cloudState(meta.id).pending.teams?.includes(team.id) ? cloudState(meta.id).error ?? 'The new team hasn’t reached the server yet. Try again when you have a connection.' : null;
  },

  /** Move a player to another team before either team's wave starts (server.movePlayer). Returns an error to show, or null. */
  async movePlayer(playerId: string, teamId: string): Promise<string | null> {
    const meta = openGame();
    const p = db.players.find((x) => x.id === playerId);
    const from = db.teams.find((t) => t.id === p?.teamId);
    const to = db.teams.find((t) => t.id === teamId);
    if (!p || !from || !to) return 'That player or team has gone.';
    const started = E.sessionState(db.events, to.session).wavesStarted;
    if (started.has(from.wave)) return 'Players can only move before their own team’s wave starts.';
    if (meta.cloud) {
      try {
        await api.movePlayer(meta.slug, playerId, teamId);
      } catch (err) {
        return err instanceof Error ? err.message : 'Couldn’t move that player.';
      }
    }
    update((d) => {
      const player = d.players.find((x) => x.id === playerId);
      if (!player) return;
      player.teamId = teamId;
      d.events.forEach((e) => { if (e.playerId === playerId) e.teamId = teamId; });
      if (isSoloCode(from.code) && !d.players.some((x) => x.teamId === from.id)) {
        d.teams = d.teams.filter((t) => t.id !== from.id);
        d.events = d.events.filter((e) => e.teamId !== from.id);
      }
    });
    if (meta.cloud) await syncCloud(meta.id);
    return null;
  },

  clearTestData() {
    if (openGame().cloud) {
      const st = cloudState(tab.openId);
      // Test events not yet sent would only be cleared again: forget them.
      const testIds = new Set(db.events.filter((e) => e.session === 'test').map((e) => e.id));
      const testTeams = new Set(db.teams.filter((t) => t.session === 'test').map((t) => t.id));
      saveCloud(tab.openId, { ...st, pending: { ...st.pending, clearTest: true, events: st.pending.events?.filter((x) => !testIds.has(x)), teams: st.pending.teams?.filter((x) => !testTeams.has(x)) } });
    }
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
  const bots = states.filter((s) => s.team.bot && s.started && !s.finished && !s.awaiting); // a bot waiting at a checked checkpoint waits for the Games Master, like a team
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
  const stop = idx >= 0 ? `Checkpoint ${E.stopLabel(hunt, idx)}` : '';
  const reason = e.data?.reason ? ` (${e.data.reason})` : '';
  const by = typeof e.data?.by === 'string' ? ` by ${e.data.by}` : '';
  switch (e.kind) {
    case 'help':
      return `${team} asked for help at ${stop}${e.data?.text ? `: “${e.data.text}”` : ''}`;
    case 'gm_unlock':
      return `${stop} unlocked for ${team}${reason}`;
    case 'gm_hint':
      return `Hint ${e.data?.tier ?? ''} granted free to ${team}`;
    case 'gm_hotcold':
      return `Hot or cold unlocked early for ${team} at ${stop}`;
    case 'gm_approve':
      return `${stop} approved for ${team}`;
    case 'gm_reject':
      return `${team} sent back to finish ${stop}${e.data?.reason ? `: “${e.data.reason}”` : ''}`;
    case 'gm_points': {
      const pts = Number(e.data?.pts ?? 0);
      return `${pts > 0 ? `+${pts}` : pts} pts for ${team}${reason}`;
    }
    case 'gm_message':
      return `Message to ${team}${by}: “${e.data?.text}”`;
    case 'gm_lock':
      return e.data?.lock === 'first' ? `${team} given the first lock` : e.data?.lock === 'second' ? `${team} given the second lock (the combination lock)` : `${team}’s lock set by who got there first`;
    case 'announce':
      return `Announcement${by}: “${e.data?.text}”`;
    case 'wave':
      return `Wave ${e.data?.n} started${by} · ${e.data?.teams ?? '?'} teams`;
    case 'pause':
      return `Hunt paused${by}`;
    case 'resume':
      return `Hunt resumed${by}`;
    case 'end':
      return `Hunt ended${by}`;
    case 'unend':
      return `End hunt undone${by}: the run carries on`;
    case 'reveal':
      return `Results revealed at the toast${by}`;
    case 'day':
      return 'Event day settings changed';
    default:
      return e.kind;
  }
}

export const AUDIT_KINDS = new Set(['help', 'gm_unlock', 'gm_hint', 'gm_hotcold', 'gm_message', 'gm_lock', 'gm_approve', 'gm_reject', 'gm_points', 'announce', 'wave', 'pause', 'resume', 'end', 'unend', 'reveal']);

/* ---------------- server games on organiser devices (Phase 3) ---------------- */
//
// An organiser device keeps a copy of a server game, like any other game here,
// and the screens change it as before. commit() compares each change with the
// previous state and notes what to send (a "pending" list kept in
// localStorage); syncCloud sends it, then fetches what others changed.

type ItemList = 'setup' | 'kit' | 'rehearsal';
const ITEM_LISTS: ItemList[] = ['setup', 'kit', 'rehearsal'];

interface CloudPending {
  draft?: boolean;
  gps?: string[]; // stop ids
  setup?: string[];
  kit?: string[];
  rehearsal?: string[];
  removed?: Partial<Record<ItemList, string[]>>;
  rehearsalNotes?: boolean;
  scheduled?: boolean;
  teams?: string[];
  events?: string[];
  clearTest?: boolean;
}

interface CloudState {
  cursor: number;
  version: number;
  savedAt: string;
  stateAt: string;
  pending: CloudPending;
  /** Someone else saved the draft while this device had unsaved changes. */
  conflict?: boolean;
  /** Why the last sync failed, if it did (cleared by the next good one). */
  error?: string;
  signedOut?: boolean;
  lastSync?: number;
  /** The server's live-session reset count this copy reflects (OrgSync.liveEpoch). */
  liveEpoch?: number;
}

let applyingRemote = false;
const blankCloud = (): CloudState => ({ cursor: 0, version: 0, savedAt: '', stateAt: '', pending: {} });
const cloudState = (id: string): CloudState => ({ ...blankCloud(), ...readJson<CloudState>(cloudKey(id)) });
const cloudListeners = new Set<() => void>();
function saveCloud(id: string, st: CloudState) {
  writeJson(cloudKey(id), st);
  cloudSnap = null;
  cloudListeners.forEach((l) => l());
}

const uniq = (xs: string[]) => [...new Set(xs)];
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** The draft without stop locations: a change only there is a setup or route walk reading. */
function withoutGps(h: Hunt): string {
  return JSON.stringify(h.stops.map((s) => ({ ...s, gps: undefined, hotCold: { ...s.hotCold, lat: undefined, lng: undefined } })).concat({ ...h, stops: [] } as never));
}

function noteCloudChanges(id: string, prev: DB, next: DB) {
  const st = cloudState(id);
  const p: CloudPending = { ...st.pending, removed: { ...st.pending.removed } };
  let changed = false;
  const add = (k: 'gps' | 'teams' | 'events' | ItemList, ids: string[]) => {
    if (!ids.length) return;
    p[k] = uniq([...(p[k] ?? []), ...ids]);
    changed = true;
  };
  if (prev.draft !== next.draft && !same(prev.draft, next.draft)) {
    if (withoutGps(prev.draft) === withoutGps(next.draft)) {
      add('gps', next.draft.stops.filter((s) => !same(s.gps, prev.draft.stops.find((x) => x.id === s.id)?.gps)).map((s) => s.id));
    } else {
      p.draft = true;
      changed = true;
    }
  }
  for (const k of ITEM_LISTS) {
    if (prev[k] === next[k]) continue;
    const before = new Map<string, unknown>(prev[k].map((x) => [x.id, x]));
    add(k, next[k].filter((x) => !same(x, before.get(x.id))).map((x) => x.id));
    const gone = prev[k].filter((x) => !next[k].some((y) => y.id === x.id)).map((x) => x.id);
    if (gone.length) {
      p.removed![k] = uniq([...(p.removed![k] ?? []), ...gone]);
      changed = true;
    }
  }
  if (prev.rehearsalNotes !== next.rehearsalNotes && !same(prev.rehearsalNotes, next.rehearsalNotes)) (p.rehearsalNotes = true), (changed = true);
  if (prev.scheduled !== next.scheduled && !same(prev.scheduled, next.scheduled)) (p.scheduled = true), (changed = true);
  if (prev.teams !== next.teams) add('teams', next.teams.filter((t) => !same(t, prev.teams.find((x) => x.id === t.id))).map((t) => t.id));
  if (prev.events !== next.events) {
    const had = new Set(prev.events.map((e) => e.id));
    add('events', next.events.filter((e) => !had.has(e.id)).map((e) => e.id));
  }
  if (changed) {
    saveCloud(id, { ...st, pending: p });
    cloudKick();
  }
}

/** What a copy remembers about its game on the server. */
const cloudMeta = (r: OrgSync): NonNullable<GameMeta['cloud']> => ({ role: r.game.role, ...(r.game.demo ? { demo: true } : {}), ...(r.game.young ? { young: r.game.young } : {}) });

function dbFromOrgSync(r: OrgSync): DB {
  const latest = r.latest;
  return {
    schema: SCHEMA,
    draft: r.draft!,
    draftSavedAt: Date.parse(r.savedAt) || Date.now(),
    versions: latest ? [{ version: latest.version, publishedAt: Date.parse(latest.publishedAt) || Date.now(), hunt: latest.hunt }] : [],
    teams: r.teams,
    players: r.players,
    events: [...r.events].sort((a, b) => a.t - b.t),
    scheduled: r.state?.scheduled ?? [],
    setup: r.state?.setup ?? [],
    kit: r.state?.kit ?? [],
    rehearsal: r.state?.rehearsal ?? [],
    rehearsalNotes: r.state?.rehearsalNotes ?? [],
  };
}

/** Fetch everything after a cursor (events come in pages). */
async function fullSync(slug: string, since: { after: number; version: number; savedAt?: string; stateAt?: string }): Promise<OrgSync> {
  const r = await api.sync(slug, since);
  let more = r.more;
  while (more) {
    const next = await api.sync(slug, { ...since, after: r.cursor, savedAt: r.savedAt, stateAt: r.stateAt, version: Math.max(since.version, r.latest?.version ?? 0) });
    r.events.push(...next.events);
    r.cursor = next.cursor;
    more = next.more;
  }
  return r;
}

/**
 * Open a server game in the Builder and Games Master on this device: load it
 * (or refresh this device's copy) and make it the open game.
 */
const opening = new Map<string, Promise<string | null>>();

export function openServerGame(slug: string): Promise<string | null> {
  // Two calls at once (a page effect running twice) share one load, so the
  // second doesn't take the first's new copy for a clash and make another.
  let p = opening.get(slug);
  if (!p) {
    p = loadServerGameCopy(slug).finally(() => opening.delete(slug));
    opening.set(slug, p);
  }
  return p;
}

async function loadServerGameCopy(slug: string): Promise<string | null> {
  const have = () => index.games.find((g) => g.cloud && g.slug === slug);
  const before = have();
  if (before) {
    switchGame(before.id);
    void syncCloud(before.id);
    return null;
  }
  let r: OrgSync;
  try {
    r = await fullSync(slug, { after: 0, version: 0 });
  } catch (err) {
    return err instanceof Error ? err.message : 'Couldn’t load that game.';
  }
  const now = have(); // another tab got here first
  if (now) {
    switchGame(now.id);
    return null;
  }
  // A game made on this device alone with the same link moves aside (links are only unique on
  // the server). Player copies have their own links and stay as they are.
  const clash = index.games.find((g) => g.slug === slug && !g.server && !g.cloud);
  if (clash) saveIndex({ ...index, games: index.games.map((g) => (g.id === clash.id ? { ...g, slug: uniqueSlug(slug, takenSlugs(false)) } : g)) });
  const meta = addGame(dbFromOrgSync(r), slug, true, { cloud: cloudMeta(r) });
  saveCloud(meta.id, { ...blankCloud(), cursor: r.cursor, version: r.latest?.version ?? 0, savedAt: r.savedAt, stateAt: r.stateAt, lastSync: Date.now() });
  switchGame(meta.id);
  return null;
}

/**
 * Move one of this device's games to the server under `slug`, and keep
 * working on it there: this device's copy becomes the server game's copy.
 */
export async function moveGameToServer(id: string, slug: string): Promise<string | null> {
  const meta = index.games.find((g) => g.id === id);
  const game = id === tab.openId ? db : readJson<DB>(gameKey(id));
  if (!meta || !game || meta.cloud || meta.server) return 'That game can’t be moved.';
  try {
    await api.importGame(slug, game, !!meta.sample); // an old built-in sample's made-up teams: a demo game
  } catch (err) {
    return err instanceof Error ? err.message : 'Couldn’t move the game.';
  }
  const clash = index.games.find((g) => g.slug === slug && g.id !== id);
  const taken = index.games.map((g) => g.slug);
  saveIndex({
    ...index,
    games: index.games.map((g) => (g.id === id ? { ...g, slug, cloud: { role: 'owner', ...(meta.sample ? { demo: true } : {}) }, sample: undefined } : clash && g.id === clash.id ? { ...g, slug: uniqueSlug(slug, taken) } : g)),
  });
  saveCloud(id, blankCloud()); // the first sync replaces this copy with the server's
  notify();
  void syncCloud(id);
  return null;
}

/** Change a server game's link, published or not: the old one stops working. */
export async function changeServerSlug(id: string, slug: string): Promise<string | null> {
  const meta = index.games.find((g) => g.id === id);
  if (!meta?.cloud) return 'Not a server game.';
  const clash = slugProblem(slug, id);
  if (clash) return clash;
  try {
    await api.changeSlug(meta.slug, slug);
  } catch (err) {
    return err instanceof Error ? err.message : 'Couldn’t change the link.';
  }
  saveIndex({ ...index, games: index.games.map((g) => (g.id === id ? { ...g, slug } : g)) });
  notify();
  return null;
}

/**
 * Delete a server game for everyone (owner only), then this device's copy of it.
 * Null when done, or why it couldn't.
 */
export async function deleteServerGame(slug: string): Promise<string | null> {
  try {
    await api.deleteGame(slug);
  } catch (err) {
    return err instanceof Error ? err.message : 'Couldn’t delete the game.';
  }
  for (const g of index.games.filter((x) => x.slug === slug && (x.cloud || x.server))) {
    // A device always keeps one game open: give it a fresh draft before removing the last.
    if (index.games.length <= 1) addGame(blankDB('New hunt'), uniqueSlug('new-hunt', index.games.map((x) => x.slug)), false, { sample: true });
    deleteGame(g.id);
  }
  return null;
}

/**
 * Tidy this device's copies of server games against the organiser's games on the server
 * (Builder/Games Master → Games). An older version renamed copies to "…-2", "…-3" whenever
 * a join link was opened on an organiser's phone, cutting them off from the server.
 * - A renamed copy gets its real link back when no copy of the same kind holds it.
 * - Otherwise it's a duplicate: removed, unless it has changes not yet sent, in which case
 *   it stays as a game on this device only, so nothing typed is lost.
 * - An organiser copy of a game that isn't one of this account's is removed the same way.
 * Returns how many copies it changed.
 */
export function reconcileServerGames(serverSlugs: string[]): number {
  const known = new Set(serverSlugs);
  const base = (slug: string) => { const m = /^(.+)-\d+$/.exec(slug); return m && known.has(m[1]) ? m[1] : null; };
  let n = 0;
  const unsent = (id: string) => Object.values(cloudState(id).pending).some((v) => (Array.isArray(v) ? v.length > 0 : !!v));
  const setMeta = (id: string, fn: (g: GameMeta) => GameMeta) => saveIndex({ ...index, games: index.games.map((x) => (x.id === id ? fn(x) : x)) });
  for (const g of [...index.games]) {
    if (!g.cloud && !g.server) continue;
    if (g.cloud && known.has(g.slug)) continue;
    const real = base(g.slug);
    if (g.server && !real) continue; // a player copy of someone else's game: not ours to judge
    if (real && !index.games.some((x) => x.id !== g.id && x.slug === real && !!x.server === !!g.server && !!x.cloud === !!g.cloud)) {
      setMeta(g.id, (x) => ({ ...x, slug: real })); // back to its real link
      n++;
    } else if (g.cloud && unsent(g.id)) {
      setMeta(g.id, (x) => ({ id: x.id, title: `${x.title} (this device)`, slug: x.slug, createdAt: x.createdAt }));
      localStorage.removeItem(cloudKey(g.id));
      n++;
    } else if (deleteGame(g.id)) n++;
  }
  if (n) notify();
  return n;
}

/**
 * Remove player copies of hunts the server no longer has (deleted, or moved to
 * a new link). Copies the server still has, or that can't be checked right now
 * (no signal), stay. Returns how many were removed.
 */
export async function pruneMissingPlayCopies(): Promise<number> {
  let n = 0;
  for (const g of index.games.filter((x) => x.server)) {
    try {
      await api.snapshot(g.slug);
    } catch (err) {
      if (err instanceof ApiFailure && err.status === 404 && deleteGame(g.id)) n++;
    }
  }
  return n;
}

/** Stop syncing a server game here and remove this device's copy (the server keeps it). */
export function forgetServerGame(id: string): boolean {
  return deleteGame(id);
}

const cloudBusy = new Set<string>();
/** Asked to sync while a sync was running: run once more after it (a change notice mustn't be lost). */
const cloudAgain = new Set<string>();

/** Send this device's changes, then fetch everyone else's. */
export async function syncCloud(id: string): Promise<void> {
  const meta = index.games.find((g) => g.id === id);
  if (!meta?.cloud) return;
  if (cloudBusy.has(id)) {
    cloudAgain.add(id);
    return;
  }
  cloudBusy.add(id);
  try {
    if (id === tab.openId) await sendCloud(id, meta.slug);
    await pullCloud(id, meta.slug);
    const st = cloudState(id);
    saveCloud(id, { ...st, error: undefined, signedOut: false, lastSync: Date.now() });
  } catch (err) {
    const st = cloudState(id);
    if (err instanceof ApiFailure && err.status === 401) saveCloud(id, { ...st, signedOut: true, error: 'Signed out: sign in again (Builder → Games) to keep syncing.' });
    else if (err instanceof ApiFailure && err.status === 0) saveCloud(id, { ...st, error: 'No connection to the hunt server. Changes are saved here and sent when it’s back.' });
    else saveCloud(id, { ...st, error: err instanceof Error ? err.message : 'Sync failed.' });
  } finally {
    cloudBusy.delete(id);
  }
  if (cloudAgain.delete(id) && !cloudState(id).signedOut) await syncCloud(id);
}

/** A refusal that sending again won't fix (403, 400, 409 except a draft conflict): drop that change and say why. */
const refused = (err: unknown) => err instanceof ApiFailure && err.status >= 400 && err.status < 500 && err.status !== 401;

/** End hunts that waited here too long for the server to act on: undo them on this device and say so. */
function takeBackLateEnds(ends: HuntEvent[]) {
  const ids = new Set(ends.map((e) => e.id));
  const was = applyingRemote;
  applyingRemote = true;
  try {
    update((d) => { d.events = d.events.filter((e) => !ids.has(e.id)); });
  } finally {
    applyingRemote = was;
  }
  const when = E.fmtWhen(ends[ends.length - 1].t, Date.now());
  // After this sync, not in the middle of it.
  setTimeout(() => globalThis.alert?.(`End hunt was pressed on this device ${when}, but only reached the server now, so it wasn’t used. If the hunt should end, press End hunt again.`), 0);
}

/** Starts the server didn't allow (the young people setting): undo them on this device and say why. */
function takeBackStarts({ ids, reason }: { ids: string[]; reason: string }) {
  const was = applyingRemote;
  applyingRemote = true;
  try {
    update((d) => { d.events = d.events.filter((e) => !ids.includes(e.id)); });
  } finally {
    applyingRemote = was;
  }
  setTimeout(() => globalThis.alert?.(`The hunt hasn’t started. ${reason}`), 0);
}

async function sendCloud(id: string, slug: string) {
  const take = (fn: (p: CloudPending) => CloudPending) => {
    const st = cloudState(id);
    saveCloud(id, { ...st, pending: fn(st.pending) });
  };
  const failures: string[] = [];
  const attempt = async (what: string, fn: () => Promise<void>, drop: () => void) => {
    try {
      await fn();
    } catch (err) {
      if (!refused(err)) throw err;
      failures.push(`${what}: ${(err as Error).message}`);
      drop();
    }
  };
  let p = cloudState(id).pending;

  if (p.clearTest) await attempt('Clear test data', async () => { await api.clearTest(slug); take((x) => ({ ...x, clearTest: false })); }, () => take((x) => ({ ...x, clearTest: false })));

  p = cloudState(id).pending;
  if (p.teams?.length) {
    const ids = p.teams;
    const teams = db.teams.filter((t) => ids.includes(t.id));
    const drop = () => take((x) => ({ ...x, teams: x.teams?.filter((t) => !ids.includes(t)) }));
    await attempt('Teams', async () => { if (teams.length) await api.putTeams(slug, teams); drop(); }, drop);
  }

  p = cloudState(id).pending;
  if (p.events?.length) {
    const ids = new Set(p.events);
    const events = db.events.filter((e) => ids.has(e.id));
    const drop = () => take((x) => ({ ...x, events: x.events?.filter((e) => !ids.has(e)) }));
    await attempt('Events', async () => {
      const late = new Set<string>();
      for (let i = 0; i < events.length; i += 500) {
        const r = await api.orgEvents(slug, events.slice(i, i + 500));
        r.dropped?.forEach((x) => late.add(x));
        if (r.refused) takeBackStarts(r.refused);
      }
      drop();
      if (late.size) takeBackLateEnds(events.filter((e) => late.has(e.id)));
    }, drop);
  }

  p = cloudState(id).pending;
  if (p.draft && !cloudState(id).conflict) {
    const hunt = db.draft;
    try {
      const r = await api.saveDraft(slug, hunt, cloudState(id).savedAt || undefined);
      const st = cloudState(id);
      // Changed again while saving: keep it pending.
      saveCloud(id, { ...st, savedAt: r.savedAt, pending: { ...st.pending, draft: db.draft !== hunt, gps: [] } });
      if (r.picturesStored) refetchCopy(id); // the server stored the pictures as uploads: fetch the slimmer draft
      else if (db.sync && id === tab.openId) {
        applyingRemote = true;
        try { update((d) => { if (d.sync) d.sync.savedAt = r.savedAt; }); } finally { applyingRemote = false; }
      }
    } catch (err) {
      if (err instanceof ApiFailure && err.status === 409) saveCloud(id, { ...cloudState(id), conflict: true });
      else if (refused(err)) {
        failures.push(`Draft: ${(err as Error).message}`);
        take((x) => ({ ...x, draft: false }));
        saveCloud(id, { ...cloudState(id), savedAt: '' }); // fetch the server's draft back

      } else throw err;
    }
  }

  p = cloudState(id).pending;
  if (p.gps?.length && !p.draft) {
    for (const stopId of p.gps) {
      const gps = db.draft.stops.find((s) => s.id === stopId)?.gps ?? null;
      const drop = () => take((x) => ({ ...x, gps: x.gps?.filter((s) => s !== stopId) }));
      await attempt('Checkpoint location', async () => {
        const r = await api.setStopGps(slug, stopId, gps);
        const st = cloudState(id);
        // Only skip downloading the draft if nobody else changed it in between.
        saveCloud(id, { ...st, savedAt: st.savedAt === r.before ? r.savedAt : st.savedAt });
        drop();
      }, drop);
    }
  }

  p = cloudState(id).pending;
  const lists = ITEM_LISTS.filter((k) => p[k]?.length || p.removed?.[k]?.length);
  if (lists.length || p.rehearsalNotes || p.scheduled) {
    const patch: StatePatch = { removed: {} };
    for (const k of lists) {
      const ids = new Set(p[k] ?? []);
      (patch as Record<string, unknown>)[k] = (db[k] as { id: string }[]).filter((x) => ids.has(x.id));
      if (p.removed?.[k]?.length) patch.removed![k] = p.removed[k];
    }
    if (p.rehearsalNotes) patch.rehearsalNotes = db.rehearsalNotes;
    if (p.scheduled) patch.scheduled = db.scheduled;
    const sent = p;
    const drop = () =>
      take((x) => {
        const out: CloudPending = { ...x, removed: { ...x.removed } };
        for (const k of lists) {
          out[k] = x[k]?.filter((i) => !sent[k]?.includes(i));
          out.removed![k] = x.removed?.[k]?.filter((i) => !sent.removed?.[k]?.includes(i));
        }
        if (sent.rehearsalNotes) out.rehearsalNotes = false;
        if (sent.scheduled) out.scheduled = false;
        return out;
      });
    await attempt('Setup', async () => {
      const r = await api.putState(slug, patch);
      const st = cloudState(id);
      saveCloud(id, { ...st, stateAt: st.stateAt === r.before ? r.stateAt : st.stateAt });
      drop();
    }, drop);
  }
  if (failures.length) throw new Error(`The hunt server refused: ${failures.join('; ')}`);
}

/**
 * What the open copy holds from the server: its own markers (older copies: the device's shared record),
 * and the newest version it actually has. The shared record alone isn't enough: another tab may have
 * fetched a publish or events it then couldn't save (storage full), and this copy would never ask again.
 */
function copyHas(id: string) {
  const st = cloudState(id);
  const own = id === tab.openId ? db.sync : undefined;
  return {
    cursor: own?.cursor ?? st.cursor,
    savedAt: own?.refetch ? '' : (own?.savedAt ?? st.savedAt),
    stateAt: own?.stateAt ?? st.stateAt,
    liveEpoch: own?.liveEpoch ?? st.liveEpoch ?? 0,
    version: own?.refetch ? 0 : id === tab.openId ? (db.versions.at(-1)?.version ?? 0) : st.version,
  };
}

/** The open copy fetches its draft and latest version again on the next sync (they changed on the server). */
function refetchCopy(id: string) {
  if (id !== tab.openId) return;
  const has = copyHas(id);
  applyingRemote = true;
  try {
    update((d) => { d.sync = { cursor: has.cursor, savedAt: has.savedAt, stateAt: has.stateAt, liveEpoch: has.liveEpoch, refetch: true }; });
  } finally {
    applyingRemote = false;
  }
}

/** Pictures carried inside the copy's hunts (data URLs) rather than by /api/media/… URL. */
const INLINE = 'data:image/';
function hasInlinePictures(d: DB): boolean {
  return JSON.stringify(d.draft).includes(INLINE) || d.versions.some((v) => JSON.stringify(v.hunt).includes(INLINE));
}

async function pullCloud(id: string, slug: string) {
  const has = copyHas(id);
  const r = await fullSync(slug, { after: has.cursor, version: has.version, savedAt: has.savedAt, stateAt: has.stateAt });
  if (id !== tab.openId) {
    // Not open in this tab: just remember its role (the copy refreshes when it's opened).
    return;
  }
  const now = cloudState(id);
  const p = now.pending;
  const next: CloudState = { ...now, cursor: r.cursor, liveEpoch: r.liveEpoch ?? 0 };
  // The owner cleared the live session (on any device): this copy's live events go too.
  const liveReset = (r.liveEpoch ?? 0) !== has.liveEpoch;
  let copySavedAt = has.savedAt;
  let copyStateAt = has.stateAt;
  let droppedLive = new Set<string>();
  applyingRemote = true;
  try {
    update((d) => {
      if (r.draft && !p.draft && !p.gps?.length) {
        d.draft = r.draft;
        d.draftSavedAt = Date.parse(r.savedAt) || Date.now();
        next.savedAt = r.savedAt;
        copySavedAt = r.savedAt;
      } else if (r.draft && p.draft && r.savedAt !== now.savedAt) {
        next.conflict = true;
      }
      if (r.latest) {
        d.versions = [{ version: r.latest.version, publishedAt: Date.parse(r.latest.publishedAt) || Date.now(), hunt: r.latest.hunt }];
        next.version = r.latest.version;
      }
      if (r.state) {
        for (const k of ITEM_LISTS) {
          const mine = new Set([...(p[k] ?? []), ...(p.removed?.[k] ?? [])]);
          const local = d[k] as { id: string }[];
          const theirs = (r.state[k] as { id: string }[]).filter((x) => !mine.has(x.id));
          (d as unknown as Record<string, unknown>)[k] = [...theirs, ...local.filter((x) => mine.has(x.id) && !p.removed?.[k]?.includes(x.id))];
        }
        if (!p.rehearsalNotes) d.rehearsalNotes = r.state.rehearsalNotes;
        if (!p.scheduled) d.scheduled = r.state.scheduled;
        next.stateAt = r.stateAt;
        copyStateAt = r.stateAt;
      }
      const pendingTeams = new Set(p.teams ?? []);
      d.teams = [...r.teams.filter((t) => !pendingTeams.has(t.id)), ...d.teams.filter((t) => pendingTeams.has(t.id))];
      d.players = [...r.players, ...d.players.filter((x) => !r.players.some((y) => y.id === x.id) && d.teams.some((t) => t.id === x.teamId) && pendingTeams.has(x.teamId))];
      const have = new Set(d.events.map((e) => e.id));
      const pendingEvents = new Set(p.events ?? []);
      const testIds = new Set(r.testEventIds);
      const fresh = r.events.filter((e) => !have.has(e.id));
      const teamIds = new Set(d.teams.map((t) => t.id)); // a team removed on the server takes its events with it
      const kept = d.events.filter((e) => (e.session !== 'test' || testIds.has(e.id) || pendingEvents.has(e.id)) && !(liveReset && e.session === 'live' && !fresh.some((f) => f.id === e.id)) && (!e.teamId || teamIds.has(e.teamId)));
      if (liveReset) droppedLive = new Set(d.events.filter((e) => e.session === 'live' && !fresh.some((f) => f.id === e.id)).map((e) => e.id));
      const theirs = new Map(r.events.map((e) => [e.id, e])); // the server's copy says who pressed what
      d.events = [...kept.map((e) => theirs.get(e.id) ?? e), ...fresh];
      if (fresh.length) d.events.sort((a, b) => a.t - b.t);
      d.sync = { cursor: r.cursor, savedAt: copySavedAt, stateAt: copyStateAt, liveEpoch: r.liveEpoch ?? 0 };
    });
  } finally {
    applyingRemote = false;
  }
  const had = index.games.find((g) => g.id === id)?.cloud;
  if (!had || !same(had, cloudMeta(r))) {
    saveIndex({ ...index, games: index.games.map((g) => (g.id === id ? { ...g, cloud: cloudMeta(r), title: r.game.title } : g)) });
    notify();
  }
  const cur = cloudState(id);
  saveCloud(id, {
    ...cur,
    cursor: next.cursor,
    savedAt: next.savedAt,
    version: next.version,
    stateAt: next.stateAt,
    liveEpoch: next.liveEpoch,
    conflict: next.conflict || cur.conflict,
    ...(droppedLive.size ? { pending: { ...cur.pending, events: cur.pending.events?.filter((x) => !droppedLive.has(x)) } } : {}),
  });
}

async function publishCloud(id: string): Promise<string | null> {
  const slug = openGame().slug;
  await syncCloud(id);
  const st = cloudState(id);
  if (st.conflict) return 'Someone else changed the draft. Choose which version to keep first.';
  if (st.pending.draft) return st.error ?? 'The draft hasn’t reached the server yet. Try again when you have a connection.';
  try {
    await api.publish(slug);
  } catch (err) {
    return err instanceof Error ? err.message : 'Couldn’t publish.';
  }
  await syncCloud(id);
  return null;
}

/** Someone else saved the draft meanwhile: keep theirs (losing this device's edits) or overwrite it with this one. */
export async function resolveDraftConflict(keep: 'theirs' | 'mine'): Promise<string | null> {
  const id = tab.openId;
  const st = cloudState(id);
  if (keep === 'theirs') {
    saveCloud(id, { ...st, conflict: false, savedAt: '', pending: { ...st.pending, draft: false, gps: [] } });
  } else {
    try {
      const r = await api.saveDraft(openGame().slug, db.draft);
      saveCloud(id, { ...cloudState(id), conflict: false, savedAt: r.savedAt, pending: { ...cloudState(id).pending, draft: false, gps: [] } });
    } catch (err) {
      return err instanceof Error ? err.message : 'Couldn’t save.';
    }
  }
  await syncCloud(id);
  return null;
}

export interface CloudStatus {
  cloud: boolean;
  role?: string;
  waiting: number;
  conflict: boolean;
  error?: string;
  signedOut: boolean;
  lastSync?: number;
}

let cloudSnap: CloudStatus | null = null;
let cloudSnapId = '';
function cloudStatus(): CloudStatus {
  const meta = openGame();
  if (cloudSnap && cloudSnapId === meta.id) return cloudSnap;
  cloudSnapId = meta.id;
  if (!meta.cloud) return (cloudSnap = { cloud: false, waiting: 0, conflict: false, signedOut: false });
  const st = cloudState(meta.id);
  const p = st.pending;
  const waiting = (p.draft ? 1 : 0) + (p.gps?.length ?? 0) + ITEM_LISTS.reduce((n, k) => n + (p[k]?.length ?? 0) + (p.removed?.[k]?.length ?? 0), 0) + (p.rehearsalNotes ? 1 : 0) + (p.scheduled ? 1 : 0) + (p.teams?.length ?? 0) + (p.events?.length ?? 0) + (p.clearTest ? 1 : 0);
  return (cloudSnap = { cloud: true, role: meta.cloud.role, waiting, conflict: !!st.conflict, error: st.error, signedOut: !!st.signedOut, lastSync: st.lastSync });
}

/** The open game's sync with the hunt server (organiser devices). */
export function useCloudStatus(): CloudStatus {
  useOpenGame();
  return useSyncExternalStore((cb) => {
    cloudListeners.add(cb);
    const un = subscribe(() => {
      cloudSnap = null;
      cb();
    });
    return () => {
      cloudListeners.delete(cb);
      un();
    };
  }, cloudStatus);
}

let cloudKick: () => void = () => {};
/** Sync this often with no change notices (no stream, or it dropped), and as a backstop with them. */
const CLOUD_MS = 5000;
const CLOUD_STREAMING_MS = 30_000;

/**
 * Keep the device's open server game in step while an organiser page is open.
 * The server says when the game changes (a stream of notices); each one syncs
 * at once. Without the stream, it syncs every few seconds. Returns a stop function.
 */
export function startCloudSync(id: string): () => void {
  const meta = index.games.find((g) => g.id === id);
  if (!meta?.cloud) return () => {};
  // A copy from before pictures were stored on the server: fetch the slimmer one (the server's
  // migration has moved them). A big copy fills the browser's storage and slows every change.
  if (id === tab.openId && !db.sync?.refetch && hasInlinePictures(db)) refetchCopy(id);
  let soon: ReturnType<typeof setTimeout> | undefined;
  let heard: ReturnType<typeof setTimeout> | undefined;
  let lastSync = 0;
  let live = false; // the stream is open
  const visible = () => document.visibilityState === 'visible';
  const tick = () => {
    if (!visible()) return;
    lastSync = Date.now();
    void syncCloud(id);
  };
  // Typing in the Builder changes the draft on every key: wait for a pause before sending.
  const kick = () => {
    clearTimeout(soon);
    soon = setTimeout(tick, 800);
  };
  // Notices come in bursts (a team scanning, several phones): one sync per burst.
  const onChange = () => {
    clearTimeout(heard);
    heard = setTimeout(tick, 250);
  };
  let source: EventSource | null = null;
  const openStream = () => {
    if (source || !visible() || typeof EventSource === 'undefined') return;
    const es = new EventSource(orgStreamUrl(meta.slug));
    source = es;
    es.addEventListener('hello', () => {
      live = true;
      tick(); // catch up on anything missed while it was closed
    });
    es.addEventListener('change', onChange);
    es.addEventListener('busy', () => closeStream()); // the server is full: keep polling
    es.onerror = () => {
      live = false; // EventSource reconnects by itself; poll meanwhile
      if (es.readyState === EventSource.CLOSED) closeStream();
    };
  };
  const closeStream = () => {
    source?.close();
    source = null;
    live = false;
  };
  const onVisibility = () => {
    if (visible()) {
      openStream();
      tick();
    } else closeStream(); // no open connection for a hidden tab
  };
  tick();
  openStream();
  const timer = setInterval(() => {
    if (Date.now() - lastSync >= (live ? CLOUD_STREAMING_MS : CLOUD_MS) - 100) tick();
  }, 1000);
  window.addEventListener('online', tick);
  document.addEventListener('visibilitychange', onVisibility);
  cloudKick = kick;
  return () => {
    clearInterval(timer);
    clearTimeout(soon);
    clearTimeout(heard);
    closeStream();
    window.removeEventListener('online', tick);
    document.removeEventListener('visibilitychange', onVisibility);
    if (cloudKick === kick) cloudKick = () => {};
  };
}
