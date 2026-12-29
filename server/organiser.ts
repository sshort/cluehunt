// The organiser side of a game on the server (BUILD_PLAN Phase 3): a Builder,
// Games Master or crew device keeps a copy of the game and syncs it here.
// - the draft: whole document, guarded by savedAt (games.ts saveDraft)
// - stop locations from setup and route walks: one stop at a time
// - setup, kit and rehearsal: merged item by item (last write wins per item)
// - teams, and events from the Games Master: by id
import { ALONE, ONE_ADULT } from '../src/shared/young';
import { youngGame } from './young';
import { randomUUID } from 'node:crypto';
import { cleanDay, EVENT_KINDS, gmPointsData, normalizeCode, sessionState, STALE_END_MS } from '../src/shared/engine';
import { roomForGame } from './limits';
import type { DB, Hunt, HuntEvent, KitItem, RehearsalCheck, ScheduledAnnouncement, SetupItem, StopGps, Team } from '../src/shared/types';
import { cleanDevice, note } from './runLog';
import { ROLES, type Role } from './auth';
import type { Queryable } from './db';
import { mustBeMember } from './orgs';
import { ApiError, cleanHunt, importDeviceGame, slugProblem, type GameRow } from './games';

export const EDIT: Role[] = ['owner', 'editor'];
export const RUN: Role[] = ['owner', 'editor', 'gm'];
export const ANY: Role[] = ROLES;
/** Who may record stop locations (setup walk, route walk, Builder). */
export const LOCATE: Role[] = ['owner', 'editor', 'crew'];

type Game = GameRow & { role: Role };
const iso = (d: unknown) => new Date(d as string).toISOString();
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, max = 200) => typeof v === 'string' && v.length <= max;

/**
 * What changed since the device's last sync. Large parts (the draft, the
 * published hunt, setup with its photos) come only when they changed.
 */
export async function orgSync(q: Queryable, game: Game, since: { after: number; savedAt?: string; version: number; stateAt?: string }, meId?: string) {
  const young = await youngGame(q, game.id, meId);
  const d = (await q.query<{ hunt: unknown; saved_at: string }>('select hunt, saved_at from hunt_drafts where game_id = $1', [game.id])).rows[0];
  const savedAt = iso(d.saved_at);
  const versions = (await q.query<{ version: number; published_at: string }>('select version, published_at from hunt_versions where game_id = $1 order by version', [game.id])).rows;
  const top = versions[versions.length - 1];
  const latest = top && top.version > since.version
    ? { version: top.version, publishedAt: iso(top.published_at), hunt: (await q.query<{ hunt: unknown }>('select hunt from hunt_versions where game_id = $1 and version = $2', [game.id, top.version])).rows[0].hunt }
    : undefined;
  const st = (await q.query<{ setup: SetupItem[]; kit: KitItem[]; rehearsal: RehearsalCheck[]; rehearsal_notes: string[]; scheduled: ScheduledAnnouncement[]; updated_at: string }>(
    'select setup, kit, rehearsal, rehearsal_notes, scheduled, updated_at from game_state where game_id = $1',
    [game.id],
  )).rows[0];
  const stateAt = st ? iso(st.updated_at) : '';
  const teams = (await q.query<{ id: string; name: string; code: string; wave: number; session: Team['session']; bot: boolean; icon: string | null; clue_set_id: string | null }>(
    'select id, name, code, wave, session, bot, icon, clue_set_id from teams where game_id = $1 order by id',
    [game.id],
  )).rows.map((t): Team => ({ id: t.id, name: t.name, code: t.code, wave: t.wave, session: t.session, ...(t.bot ? { bot: true } : {}), ...(t.icon ? { icon: t.icon } : {}), ...(t.clue_set_id ? { clueSetId: t.clue_set_id } : {}) }));
  const players = (await q.query<{ id: string; name: string; team_id: string }>('select id, name, team_id from players where game_id = $1 order by created_at, id', [game.id])).rows.map((p) => ({ id: p.id, name: p.name, teamId: p.team_id }));
  const rows = (await q.query<{ id: string; t: string; kind: HuntEvent['kind']; session: HuntEvent['session']; team_id: string | null; player_id: string | null; stop_id: string | null; data: Record<string, unknown> | null; seq: string }>(
    'select id, t, kind, session, team_id, player_id, stop_id, data, seq from events where game_id = $1 and seq > $2 order by seq limit 5000',
    [game.id, since.after],
  )).rows;
  const events = rows.map((r) => {
    const e: HuntEvent = { id: r.id, t: Number(r.t), kind: r.kind, session: r.session };
    if (r.team_id) e.teamId = r.team_id;
    if (r.player_id) e.playerId = r.player_id;
    if (r.stop_id) e.stopId = r.stop_id;
    if (r.data) e.data = r.data;
    return e;
  });
  const flags = (await q.query<{ live_epoch: number; demo: boolean }>('select live_epoch, demo from games where id = $1', [game.id])).rows[0];
  const liveEpoch = flags?.live_epoch ?? 0;
  // "Clear test data" on another device: this one keeps only the test events listed here.
  const testEventIds = (await q.query<{ id: string }>(`select id from events where game_id = $1 and session = 'test'`, [game.id])).rows.map((r) => r.id);
  return {
    game: { slug: game.slug, title: game.title, role: game.role, demo: !!flags?.demo, ...(young ? { young } : {}) },
    savedAt,
    draft: since.savedAt === savedAt ? undefined : d.hunt,
    versions: versions.map((v) => ({ version: v.version, publishedAt: iso(v.published_at) })),
    latest,
    stateAt,
    state: !st || since.stateAt === stateAt ? undefined : { setup: st.setup, kit: st.kit, rehearsal: st.rehearsal, rehearsalNotes: st.rehearsal_notes, scheduled: st.scheduled },
    teams,
    players,
    events,
    liveEpoch,
    testEventIds,
    cursor: rows.length ? Number(rows[rows.length - 1].seq) : since.after,
    more: rows.length === 5000,
  };
}

/** Upsert items by id into a list; `removed` ids are dropped. */
function mergeById<T extends { id: string }>(cur: T[], items: T[], removed: string[] = []): T[] {
  const byId = new Map(items.map((x) => [x.id, x]));
  const out = cur.filter((x) => !removed.includes(x.id)).map((x) => byId.get(x.id) ?? x);
  for (const x of items) if (!cur.some((c) => c.id === x.id) && !removed.includes(x.id)) out.push(x);
  return out;
}

function items<T extends { id: string }>(v: unknown, what: string): T[] | undefined {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > 2000 || !v.every((x) => isObj(x) && str(x.id, 64))) throw new ApiError(400, `${what}: send a list of items with ids.`);
  return v as T[];
}

/**
 * Change setup, kit and rehearsal items (by id), and replace the rehearsal notes
 * or scheduled announcements. Crew may change setup items only.
 */
export async function putState(q: Queryable, game: Game, b: Record<string, unknown>) {
  const setup = items<SetupItem>(b.setup, 'setup');
  const kit = items<KitItem>(b.kit, 'kit');
  const rehearsal = items<RehearsalCheck>(b.rehearsal, 'rehearsal');
  const removed = isObj(b.removed) ? b.removed : {};
  const gone = (k: string) => (Array.isArray(removed[k]) ? (removed[k] as unknown[]).filter((x): x is string => typeof x === 'string') : []);
  const notes = b.rehearsalNotes;
  const scheduled = items<ScheduledAnnouncement>(b.scheduled, 'scheduled');
  if (notes !== undefined && (!Array.isArray(notes) || !notes.every((n) => str(n, 2000)))) throw new ApiError(400, 'rehearsalNotes: send a list of notes.');
  // The setup role (stored as "crew") places items and packs the kit; nothing else.
  if (game.role === 'crew' && (rehearsal || notes !== undefined || scheduled || gone('kit').length || gone('rehearsal').length)) {
    throw new ApiError(403, 'The setup role can update setup items and the kit list only.');
  }
  const cur = (await q.query<{ setup: SetupItem[]; kit: KitItem[]; rehearsal: RehearsalCheck[]; updated_at: string }>('select setup, kit, rehearsal, updated_at from game_state where game_id = $1 for update', [game.id])).rows[0];
  if (!cur) throw new ApiError(404, 'No such game.');
  const r = (await q.query<{ updated_at: string }>(
    `update game_state set setup = $2, kit = $3, rehearsal = $4,
       rehearsal_notes = coalesce($5, rehearsal_notes), scheduled = coalesce($6, scheduled), updated_at = clock_timestamp()
     where game_id = $1 returning updated_at`,
    [
      game.id,
      JSON.stringify(setup || gone('setup').length ? mergeById(cur.setup, setup ?? [], gone('setup')) : cur.setup),
      JSON.stringify(kit || gone('kit').length ? mergeById(cur.kit, kit ?? [], gone('kit')) : cur.kit),
      JSON.stringify(rehearsal || gone('rehearsal').length ? mergeById(cur.rehearsal, rehearsal ?? [], gone('rehearsal')) : cur.rehearsal),
      notes === undefined ? null : JSON.stringify(notes),
      scheduled === undefined ? null : JSON.stringify(scheduled),
    ],
  )).rows[0];
  // `before` lets the device tell whether anyone else changed the state since its last sync.
  return { stateAt: iso(r.updated_at), before: iso(cur.updated_at) };
}

/** Set (or clear) one stop's location in the draft: what setup and route walks record. */
export async function setStopGps(q: Queryable, game: Game, stopId: string, gps: unknown) {
  if (gps !== null && !(isObj(gps) && typeof gps.lat === 'number' && typeof gps.lng === 'number' && Math.abs(gps.lat) <= 90 && Math.abs(gps.lng) <= 180 && str(gps.by, 20))) {
    throw new ApiError(400, 'Send a location ({lat, lng, by}) or null.');
  }
  const d = (await q.query<{ hunt: DB['draft']; saved_at: string }>('select hunt, saved_at from hunt_drafts where game_id = $1 for update', [game.id])).rows[0];
  const stop = d.hunt.stops.find((s) => s.id === stopId);
  if (!stop) throw new ApiError(404, 'No such checkpoint in the draft.');
  if (gps) stop.gps = gps as unknown as StopGps;
  else delete stop.gps;
  delete stop.hotCold.lat;
  delete stop.hotCold.lng;
  const r = (await q.query<{ saved_at: string }>('update hunt_drafts set hunt = $2, saved_at = clock_timestamp() where game_id = $1 returning saved_at', [game.id, JSON.stringify(d.hunt)])).rows[0];
  return { savedAt: iso(r.saved_at), before: iso(d.saved_at) };
}

function cleanTeam(v: unknown): Team {
  if (!isObj(v) || !str(v.id, 64) || !str(v.name, 80) || !str(v.code, 32) || !normalizeCode(String(v.code)) || typeof v.wave !== 'number' || !['live', 'test'].includes(v.session as string)) {
    throw new ApiError(400, 'Each team needs an id, name, code, wave and session.');
  }
  if (v.icon !== undefined && (typeof v.icon !== 'string' || !v.icon || [...v.icon].length > 4)) throw new ApiError(400, 'A team’s map piece is a single emoji.');
  return { id: v.id as string, name: v.name as string, code: v.code as string, wave: Math.max(1, Math.round(v.wave)), session: v.session as Team['session'], ...(v.bot ? { bot: true } : {}), ...(v.icon ? { icon: v.icon as string } : {}), ...(typeof v.clueSetId === 'string' && v.clueSetId ? { clueSetId: v.clueSetId } : {}) };
}

/**
 * Remove a team (Games Master → Teams): a no-show, a duplicate, or one made by mistake. Its players'
 * phones go back to the join screen. A team whose wave has started keeps playing while it has
 * players: move them out before the wave, or remove the players who left, first.
 */
export async function removeTeam(q: Queryable, game: Game, teamId: string) {
  const t = (await q.query<{ wave: number; session: Team['session'] }>('select wave, session from teams where game_id = $1 and id = $2', [game.id, teamId])).rows[0];
  if (!t) throw new ApiError(404, 'No such team.');
  const players = Number((await q.query<{ n: string }>('select count(*) as n from players where game_id = $1 and team_id = $2', [game.id, teamId])).rows[0].n);
  if (players) {
    const started = (await q.query(
      `select 1 from events where game_id = $1 and session = $2 and kind = 'wave' and (data->>'n')::int = $3 limit 1`, [game.id, t.session, t.wave],
    )).rows.length > 0;
    if (started) throw new ApiError(409, 'This team is playing: its wave has started. Remove its players first if they’ve left.');
  }
  await q.query('delete from events where game_id = $1 and team_id = $2', [game.id, teamId]);
  await q.query('delete from teams where game_id = $1 and id = $2', [game.id, teamId]); // its players go too
  return { ok: true, players };
}

/** Add or change teams (Builder → Teams, dry-run test teams). Team codes stay unique within the game. */
export async function putTeams(q: Queryable, game: Game, input: unknown) {
  if (!Array.isArray(input) || input.length > 500) throw new ApiError(400, 'Send a list of teams.');
  const hunt = (await q.query<{ hunt: Hunt }>('select hunt from hunt_versions where game_id = $1 order by version desc limit 1', [game.id])).rows[0]?.hunt;
  for (const t of input.map(cleanTeam)) {
    if (t.clueSetId && !hunt?.clueSets?.some((s) => s.id === t.clueSetId)) throw new ApiError(400, 'That Builder team is not in the published hunt.');
    const old = (await q.query<{ code: string; wave: number; clue_set_id: string | null }>('select code, wave, clue_set_id from teams where game_id = $1 and id = $2', [game.id, t.id])).rows[0];
    if (old && old.clue_set_id !== (t.clueSetId ?? null)) {
      const started = (await q.query<{ id: string }>(
        `select id from events where game_id = $1 and session = 'live' and kind = 'wave' and (data->>'n')::int = $2 limit 1`,
        [game.id, old.wave],
      )).rows.length > 0;
      if (started) throw new ApiError(409, 'A team’s Builder team cannot change after its wave has started.');
    }
    // Phones join with these codes, test teams included (a dry run), so new ones must be hard to guess.
    if (!t.bot && (!old || normalizeCode(old.code) !== normalizeCode(t.code)) && normalizeCode(t.code).length < 12) {
      throw new ApiError(400, 'New team join codes need at least 12 letters or digits.');
    }
    try {
      await q.query(
        `insert into teams (game_id, id, name, code, wave, session, bot, icon, clue_set_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         on conflict (game_id, id) do update set name = excluded.name, code = excluded.code, wave = excluded.wave, icon = excluded.icon, clue_set_id = excluded.clue_set_id`,
        [game.id, t.id, t.name, t.code, t.wave, t.session, !!t.bot, t.icon ?? null, t.clueSetId ?? null],
      );
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new ApiError(409, `Team code ${t.code} is already used in this game.`);
      throw err;
    }
  }
  return { ok: true };
}

/** Hunt-wide commands whose log entry says who pressed them. */
const SIGNED_KINDS = new Set(['wave', 'pause', 'resume', 'end', 'unend', 'reveal']);
/** …and what's written to players: the log says who wrote it. Never sent to phones (play.ts). */
const WRITTEN_KINDS = new Set(['gm_message', 'announce']);

/** How long an event waited on its device before being sent, by that device's clock. */
const waitedMs = (t: number, sentAt: unknown) => Math.max(0, (typeof sentAt === 'number' && Number.isFinite(sentAt) ? sentAt : Date.now()) - t);

/**
 * Why an End hunt is too old to act on: it was pressed before the latest start, or it waited on a
 * device without a connection for over STALE_END_MS. Null: act on it. `sentAt` is that device's own clock as it sends,
 * so a device whose clock is wrong can still end the hunt.
 */
async function staleEnd(q: Queryable, game: Game, t: number, sentAt: unknown): Promise<'too late' | 'before start' | null> {
  const now = Date.now();
  const waited = waitedMs(t, sentAt);
  if (waited > STALE_END_MS) return 'too late';
  const started = (await q.query<{ at: string | null }>(
    "select max(least(t, (extract(epoch from received_at) * 1000)::bigint)) as at from events where game_id = $1 and session = 'live' and kind = 'wave'", [game.id],
  )).rows[0]?.at;
  return started != null && now - waited < Number(started) ? 'before start' : null;
}

/** Why a wave can't start in an organisation with the young people setting: someone would play alone, or there's no second adult. */
async function youngStop(q: Queryable, game: Game, id: string, wave: number): Promise<string | null> {
  const young = await youngGame(q, game.id);
  if (!young || (await q.query('select 1 from events where game_id = $1 and id = $2', [game.id, id])).rows.length) return null; // sent again: it started
  if ((await q.query("select 1 from teams t where t.game_id = $1 and t.session = 'live' and t.wave = $2 and t.code like 'SOLO-%' and exists (select 1 from players p where p.game_id = t.game_id and p.team_id = t.id)", [game.id, wave])).rows.length) return ALONE;
  // Only to begin: an adult called away doesn't hold up late teams.
  if (young.second !== 'block' || young.adults >= 2) return null;
  return (await q.query("select 1 from events where game_id = $1 and session = 'live' and kind = 'wave'", [game.id])).rows.length ? null : ONE_ADULT;
}

/**
 * `refused`: a start the young people setting doesn't allow, for the device to take back and say why.
 * Events from an organiser device (Games Master commands, dry runs, sample teams), stored once per id.
 * `ran` hears of the live hunt being started or ended, once each.
 * `dropped`: End hunts that came too late to act on, for the device to take back.
 */
export async function orgEvents(q: Queryable, game: Game, input: unknown, by?: string, sentAt?: unknown, device?: unknown, ran?: (kind: 'run_start' | 'run_end') => Promise<void>) {
  if (!Array.isArray(input) || input.length > 500) throw new ApiError(400, 'Send up to 500 events.');
  const teams = new Set((await q.query<{ id: string }>('select id from teams where game_id = $1', [game.id])).rows.map((r) => r.id));
  const resetAt = Number((await q.query<{ live_reset_at: string }>('select live_reset_at from games where id = $1', [game.id])).rows[0]?.live_reset_at ?? 0);
  let stored = 0;
  const dropped: string[] = [];
  let refused: { ids: string[]; reason: string } | undefined;
  for (const raw of input) {
    const e = (isObj(raw) ? { ...raw } : {}) as Partial<HuntEvent>;
    if (!str(e.id, 64) || typeof e.t !== 'number' || !e.kind || !EVENT_KINDS.has(e.kind) || !['live', 'test'].includes(e.session as string)) {
      throw new ApiError(400, `Event ${String(e.id ?? '?')} is not valid.`);
    }
    if (e.teamId !== undefined && !teams.has(e.teamId)) continue; // its team was cleared away meanwhile
    if (e.kind === 'day') {
      // The event day is the live game's, and only its checked values are kept.
      if (e.session !== 'live' || e.teamId !== undefined) throw new ApiError(400, 'Event day settings belong to the live game.');
      e.data = { ...cleanDay(e.data) };
    }
    if (e.kind === 'gm_points') {
      const p = gmPointsData(e.data);
      if (!p || !e.teamId) throw new ApiError(400, 'A points change needs a team and a whole number of points.');
      e.data = p;
    }
    if (e.kind === 'wave' && e.session === 'live') {
      const hunt = (await q.query<{ hunt: Hunt }>('select hunt from hunt_versions where game_id = $1 order by version desc limit 1', [game.id])).rows[0]?.hunt;
      if (hunt?.clueSets?.length) {
        const wave = Number(e.data?.n);
        if (!Number.isInteger(wave) || wave < 1) throw new ApiError(400, 'A wave needs a valid number.');
        const joined = (await q.query<{ clue_set_id: string | null }>(
          `select distinct t.clue_set_id from teams t join players p on p.game_id = t.game_id and p.team_id = t.id
           where t.game_id = $1 and t.session = 'live' and t.wave = $2`, [game.id, wave],
        )).rows;
        if (!joined.length || joined.some((t) => !hunt.clueSets?.some((s) => s.id === t.clue_set_id))) {
          throw new ApiError(409, 'Choose a Builder team for every joined team before starting this wave.');
        }
      }
    }
    if (e.kind === 'wave' && e.session === 'live') {
      const why = await youngStop(q, game, e.id!, Number(e.data?.n));
      if (why) {
        refused = { ids: [...(refused?.ids ?? []), e.id!], reason: why };
        continue;
      }
    }
    // A hunt-wide event from before the live session was cleared (an End hunt that was still on
    // its way when Start a new run cleared the run) would end or pause the new run: drop it.
    const command = e.session === 'live' && SIGNED_KINDS.has(e.kind);
    const log = (result: 'used' | 'too late' | 'before start' | 'old run') => note(q, game.id, 'command', { action: e.kind!, result, by, device: cleanDevice(device), pressedAt: Math.round(e.t!), waitedMs: Math.round(waitedMs(e.t!, sentAt)) });
    if (e.session === 'live' && !e.teamId && e.t < resetAt) {
      if (command) await log('old run');
      continue;
    }
    if (e.kind === 'end' && e.session === 'live') {
      const sent = (await q.query('select 1 from events where game_id = $1 and id = $2', [game.id, e.id])).rows.length > 0;
      const stale = sent ? null : await staleEnd(q, game, e.t, sentAt);
      if (stale) {
        await log(stale);
        dropped.push(e.id!);
        continue;
      }
    }
    if ((SIGNED_KINDS.has(e.kind) || WRITTEN_KINDS.has(e.kind)) && (e.data === undefined || isObj(e.data))) {
      const { by: _claimed, ...data } = (e.data ?? {}) as Record<string, unknown>; // the server says who, not the device
      e.data = by ? { ...data, by } : e.data === undefined ? undefined : data;
    }
    if (e.data !== undefined && (!isObj(e.data) || JSON.stringify(e.data).length > 4096)) throw new ApiError(400, `Event ${e.id}: bad data.`);
    const inserted = (await q.query(
      `insert into events (game_id, id, t, kind, session, team_id, player_id, stop_id, data)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (game_id, id) do nothing returning id`,
      [game.id, e.id, Math.round(e.t), e.kind, e.session, e.teamId ?? null, e.playerId ?? null, str(e.stopId, 64) ? e.stopId : null, e.data === undefined ? null : JSON.stringify(e.data)],
    )).rows.length;
    stored += inserted;
    if (command && inserted) {
      await log('used');
      if (e.kind === 'wave' || e.kind === 'end') await ran?.(e.kind === 'wave' ? 'run_start' : 'run_end');
    }
  }
  return { stored, ...(dropped.length ? { dropped } : {}), ...(refused ? { refused } : {}) };
}

/** Dry-run "Clear test data": test teams, their players and every test event. */
export async function clearTest(q: Queryable, game: Game) {
  await q.query(`delete from events where game_id = $1 and session = 'test'`, [game.id]);
  await q.query(`delete from teams where game_id = $1 and session = 'test'`, [game.id]);
  return { ok: true };
}

/**
 * Start the live game clean before the event: every live team, player (their
 * phones are signed out) and event goes, including any sample teams the game
 * was made with. The published hunt, setup and test session stay.
 */
export async function resetLive(q: Queryable, game: Game, results?: unknown, clearedAt?: unknown) {
  let run: number | undefined;
  if (results !== undefined) {
    // A new run: keep this run's standings (what the Games Master saw) before clearing.
    if (!results || typeof results !== 'object' || Array.isArray(results)) throw new ApiError(400, 'Results must be an object.');
    if (JSON.stringify(results).length > 200_000) throw new ApiError(400, 'Those results are too large to keep.');
    run = (await q.query<{ run: number }>('select coalesce(max(run), 0) + 1 as run from past_runs where game_id = $1', [game.id])).rows[0].run;
    await q.query('insert into past_runs (game_id, run, results) values ($1, $2, $3)', [game.id, run, JSON.stringify(results)]);
  }
  // The Games Master's event-day settings stay for the next run.
  await q.query(`delete from events where game_id = $1 and session = 'live' and kind <> 'day'`, [game.id]);
  const teams = (await q.query(`delete from teams where game_id = $1 and session = 'live' returning id`, [game.id])).rows.length;
  // The clearing device's clock, as its events are stamped with it (within 10 minutes of the server's).
  const now = Date.now();
  const at = typeof clearedAt === 'number' && Number.isFinite(clearedAt) && Math.abs(clearedAt - now) < 600_000 ? Math.round(clearedAt) : now;
  await q.query('update games set live_epoch = live_epoch + 1, live_reset_at = $2 where id = $1', [game.id, at]);
  return { ok: true, teams, run };
}

/** Whether the live hunt has been ended (so a Games Master may start the next run). */
export async function liveEnded(q: Queryable, game: Game): Promise<boolean> {
  const rows = (await q.query<{ id: string; t: string; kind: HuntEvent['kind']; data: HuntEvent['data'] | null }>(
    `select id, t, kind, data from events where game_id = $1 and session = 'live' and kind in ('end', 'unend')`, [game.id],
  )).rows;
  return sessionState(rows.map((r) => ({ id: r.id, t: Number(r.t), kind: r.kind, session: 'live' as const, ...(r.data ? { data: r.data } : {}) })), 'live').ended;
}

/** Earlier runs of this game, newest first. */
export async function pastRuns(q: Queryable, game: Game) {
  const rows = (await q.query<{ run: number; ended_at: Date; results: unknown }>('select run, ended_at, results from past_runs where game_id = $1 order by run desc', [game.id])).rows;
  return { runs: rows.map((r) => ({ run: r.run, endedAt: new Date(r.ended_at).getTime(), results: r.results })) };
}

/** Move a game from a device (the localStorage store) to the server, under a free slug. */
/**
 * Copy a game, sample teams and progress included, as a separate demo game
 * (for showing the app), so the original can be cleared for real play.
 * Phones aren't copied in: copied players have no token.
 */
export async function copyAsDemo(q: Queryable, game: Game, organiserId: string, slug: string) {
  const org = (await q.query<{ org_id: string }>('select org_id from games where id = $1', [game.id])).rows[0].org_id;
  await mustBeMember(q, organiserId, org); // the copy joins the original's organisation
  const problem = await slugProblem(q, slug);
  if (problem) throw new ApiError(409, problem);
  await roomForGame(q, org, organiserId);
  const id = `g_${randomUUID()}`;
  const title = `${game.title.replace(/ \(demo\)$/, '')} (demo)`;
  await q.query('insert into games (id, slug, title, created_by, demo, tags, org_id) select $1, $2, $3, $4, true, tags, org_id from games where id = $5', [id, slug, title, organiserId, game.id]);
  await q.query(`insert into game_members (game_id, organiser_id, role) values ($1, $2, 'owner')`, [id, organiserId]);
  await q.query('insert into hunt_drafts (game_id, hunt, saved_at, saved_by) select $1, hunt, saved_at, saved_by from hunt_drafts where game_id = $2', [id, game.id]);
  await q.query('insert into hunt_versions (game_id, version, hunt, published_at, published_by) select $1, version, hunt, published_at, published_by from hunt_versions where game_id = $2', [id, game.id]);
  await q.query('insert into game_state (game_id, setup, kit, rehearsal, rehearsal_notes, scheduled) select $1, setup, kit, rehearsal, rehearsal_notes, scheduled from game_state where game_id = $2', [id, game.id]);
  // Team codes are unique per game, but a join code finds its game across all of them: the
  // demo's live teams get fresh codes so a guest's table card still opens the real game.
  await q.query(
    `insert into teams (game_id, id, name, code, wave, session, bot)
     select $1, id, name, 'DEMO-' || upper(substr(md5(random()::text || id), 1, 10)), wave, session, true from teams where game_id = $2`,
    [id, game.id],
  );
  await q.query('insert into players (game_id, id, team_id, name, created_at) select $1, id, team_id, name, created_at from players where game_id = $2', [id, game.id]);
  await q.query(
    `insert into events (game_id, id, t, kind, session, team_id, player_id, stop_id, data)
     select $1, id, t, kind, session, team_id, player_id, stop_id, data from events where game_id = $2 order by seq`,
    [id, game.id],
  );
  return { id, slug, title };
}

export async function importGame(q: Queryable, ownerId: string, slug: string, input: unknown, demo = false, orgId: string | null = null) {
  if (!isObj(input)) throw new ApiError(400, 'Send the game.');
  const problem = await slugProblem(q, slug);
  if (problem) throw new ApiError(409, problem);
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  const draft = cleanHunt(input.draft).hunt;
  const versions = list(input.versions).map((v, i) => {
    if (!isObj(v)) throw new ApiError(400, 'Bad published version.');
    return { version: i + 1, publishedAt: typeof v.publishedAt === 'number' ? v.publishedAt : Date.now(), hunt: cleanHunt(v.hunt).hunt };
  });
  const teams = list(input.teams).map(cleanTeam);
  if (teams.some((t) => t.session === 'live' && !t.bot && normalizeCode(t.code).length < 12)) {
    throw new ApiError(400, 'Give every live team a join code with at least 12 letters or digits before importing.');
  }
  const teamIds = new Set(teams.map((t) => t.id));
  const players = list(input.players).filter((p): p is { id: string; name: string; teamId: string } => isObj(p) && str(p.id, 64) && str(p.name, 80) && teamIds.has(p.teamId as string));
  const events = list(input.events).filter((e): e is HuntEvent => isObj(e) && str(e.id, 64) && typeof e.t === 'number' && EVENT_KINDS.has(e.kind as HuntEvent['kind']) && ['live', 'test'].includes(e.session as string));
  const arr = <T,>(v: unknown) => list(v).filter(isObj) as unknown as T[];
  const db: DB = {
    schema: 0,
    draft,
    draftSavedAt: typeof input.draftSavedAt === 'number' ? input.draftSavedAt : Date.now(),
    versions,
    teams,
    players,
    events,
    scheduled: arr<ScheduledAnnouncement>(input.scheduled),
    setup: arr<SetupItem>(input.setup),
    kit: arr<KitItem>(input.kit),
    rehearsal: arr<RehearsalCheck>(input.rehearsal),
    rehearsalNotes: list(input.rehearsalNotes).filter((n): n is string => str(n, 2000)),
  };
  await mustBeMember(q, ownerId);
  const g = await importDeviceGame(q, db, slug, ownerId, orgId);
  if (demo) await q.query('update games set demo = true where id = $1', [g.id]);
  return g;
}
