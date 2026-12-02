// Play on the server (BUILD_PLAN Phase 2): a guest's phone loads a published
// game, joins it, sends its team's events and picks up everyone else's. The
// phones still run the engine; checking moves to the server in Phase 4.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { normalizeCode, PLAYER_EVENT_KINDS } from '../src/shared/engine';
import { featuresOf } from '../src/shared/features';
import type { EventKind, Hunt, HuntEvent, Player, Team } from '../src/shared/types';
import type { Queryable } from './db';
import { ApiError } from './games';

export const MAX_EVENTS_PER_CALL = 200;
const MAX_DATA_BYTES = 4096;

export interface PlayGame {
  id: string;
  slug: string;
  version: number;
  publishedAt: string;
  hunt: Hunt;
}

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

/** The latest published version of a game, or a 404. */
export async function playGame(q: Queryable, slug: string): Promise<PlayGame> {
  const r = (await q.query<{ id: string; slug: string; version: number; published_at: string; hunt: Hunt }>(
    `select g.id, g.slug, v.version, v.published_at, v.hunt from games g
     join hunt_versions v on v.game_id = g.id where g.slug = $1 order by v.version desc limit 1`,
    [slug],
  )).rows[0];
  if (!r) throw new ApiError(404, 'No published hunt with that link.');
  return { id: r.id, slug: r.slug, version: r.version, publishedAt: new Date(r.published_at).toISOString(), hunt: r.hunt };
}

type EventRow = { id: string; t: string; kind: EventKind; session: 'live'; team_id: string | null; player_id: string | null; stop_id: string | null; data: Record<string, unknown> | null; seq: string };

function toEvent(r: EventRow): HuntEvent {
  const e: HuntEvent = { id: r.id, t: Number(r.t), kind: r.kind, session: r.session };
  if (r.team_id) e.teamId = r.team_id;
  if (r.player_id) e.playerId = r.player_id;
  if (r.stop_id) e.stopId = r.stop_id;
  if (r.data) e.data = r.data;
  return e;
}

/** Live-session teams and players (test sessions stay with the Games Master). */
async function people(q: Queryable, gameId: string): Promise<{ teams: Team[]; players: Player[] }> {
  const teams = (await q.query<{ id: string; name: string; code: string; wave: number; bot: boolean }>(
    `select id, name, code, wave, bot from teams where game_id = $1 and session = 'live' order by id`,
    [gameId],
  )).rows.map((t): Team => ({ id: t.id, name: t.name, code: t.code, wave: t.wave, session: 'live', ...(t.bot ? { bot: true } : {}) }));
  const players = (await q.query<{ id: string; name: string; team_id: string }>(
    `select p.id, p.name, p.team_id from players p join teams t on t.game_id = p.game_id and t.id = p.team_id
     where p.game_id = $1 and t.session = 'live' order by p.created_at, p.id`,
    [gameId],
  )).rows.map((p): Player => ({ id: p.id, name: p.name, teamId: p.team_id }));
  return { teams, players };
}

/**
 * Live events received after `after` (a `seq` cursor; 0 for all), with the
 * teams and players and the published version they belong to.
 */
export async function playSync(q: Queryable, slug: string, after: number) {
  const g = await playGame(q, slug);
  const rows = (await q.query<EventRow>(
    `select id, t, kind, session, team_id, player_id, stop_id, data, seq from events
     where game_id = $1 and session = 'live' and seq > $2 order by seq limit 5000`,
    [g.id, after],
  )).rows;
  const cursor = rows.length ? Number(rows[rows.length - 1].seq) : after;
  return { version: g.version, cursor, more: rows.length === 5000, events: rows.map(toEvent), ...(await people(q, g.id)) };
}

/** Everything a phone needs to play: the published hunt and the live session so far. */
export async function playSnapshot(q: Queryable, slug: string) {
  const g = await playGame(q, slug);
  const sync = await playSync(q, slug, 0);
  return { ...sync, slug: g.slug, version: g.version, publishedAt: g.publishedAt, hunt: g.hunt, serverTime: Date.now() };
}

/**
 * Join a game, as store.joinHunt does on a phone: a named player on a team
 * (by its code) or on a new solo team. Returns the player's token, which the
 * phone sends with its events.
 */
export async function join(q: Queryable, slug: string, input: Record<string, unknown>) {
  const g = await playGame(q, slug);
  const f = featuresOf(g.hunt);
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 60) : '';
  if (!name) throw new ApiError(400, 'Add your name so the Games Master knows who you are.');
  if (f.starterKey && normalizeCode(String(input.starterKey ?? '')) !== normalizeCode(g.hunt.starterKey)) {
    throw new ApiError(400, 'That starter key isn’t right. Check your Map Tour answers.');
  }
  let team: Team | undefined;
  if (input.mode === 'team') {
    if (!f.teams) throw new ApiError(400, 'Everyone plays solo in this hunt.');
    const code = normalizeCode(String(input.teamCode ?? ''));
    const row = (await q.query<{ id: string; name: string; code: string; wave: number }>(
      `select id, name, code, wave from teams where game_id = $1 and session = 'live' and not bot
       and upper(regexp_replace(code, '[^A-Za-z0-9]', '', 'g')) = $2`,
      [g.id, code],
    )).rows[0];
    if (!code || !row) throw new ApiError(400, 'We don’t recognise that team code. It’s on your table card.');
    team = { ...row, session: 'live' };
  } else {
    const wave = (await q.query<{ n: number | null }>(
      `select max((data->>'n')::int) as n from events where game_id = $1 and session = 'live' and kind = 'wave'`,
      [g.id],
    )).rows[0]?.n ?? 1;
    for (let i = 0; !team && i < 5; i++) {
      const t: Team = { id: `t_${randomUUID()}`, name, code: `SOLO-${randomBytes(3).toString('hex').toUpperCase()}`, wave: Math.max(1, wave), session: 'live' };
      const ok = (await q.query(
        `insert into teams (game_id, id, name, code, wave, session) values ($1, $2, $3, $4, $5, 'live')
         on conflict do nothing returning id`,
        [g.id, t.id, t.name, t.code, t.wave],
      )).rows.length;
      if (ok) team = t;
    }
    if (!team) throw new Error('could not pick a solo team code');
  }
  const token = randomBytes(24).toString('base64url');
  const player: Player = { id: `p_${randomUUID()}`, name, teamId: team.id };
  await q.query('insert into players (game_id, id, team_id, name, token_hash) values ($1, $2, $3, $4, $5)', [g.id, player.id, team.id, name, hashToken(token)]);
  const joinEvent: HuntEvent = { id: `e_${randomUUID()}`, t: Date.now(), kind: 'join', session: 'live', teamId: team.id, playerId: player.id };
  await q.query(`insert into events (game_id, id, t, kind, session, team_id, player_id) values ($1, $2, $3, 'join', 'live', $4, $5)`, [g.id, joinEvent.id, joinEvent.t, team.id, player.id]);
  return { player, team, token, event: joinEvent };
}

/** The player a token belongs to, in this game. */
async function playerFor(q: Queryable, gameId: string, token: string | undefined) {
  const p = token
    ? (await q.query<{ id: string; team_id: string; session: string }>(
        `select p.id, p.team_id, t.session from players p join teams t on t.game_id = p.game_id and t.id = p.team_id
         where p.game_id = $1 and p.token_hash = $2`,
        [gameId, hashToken(token)],
      )).rows[0]
    : undefined;
  if (!p) throw new ApiError(403, 'This phone hasn’t joined this hunt. Join again from the hunt’s link.');
  return p;
}

/**
 * Store events a player's phone recorded for its own team. Each keeps the id
 * the phone gave it, so sending the same events twice (a retry after poor
 * signal) stores them once.
 */
export async function recordEvents(q: Queryable, slug: string, token: string | undefined, input: unknown) {
  const g = await playGame(q, slug);
  const p = await playerFor(q, g.id, token);
  if (!Array.isArray(input) || input.length > MAX_EVENTS_PER_CALL) throw new ApiError(400, `Send up to ${MAX_EVENTS_PER_CALL} events.`);
  const clean = input.map((raw): HuntEvent => {
    const e = (raw ?? {}) as Partial<HuntEvent>;
    const bad = (why: string) => new ApiError(400, `Event ${typeof e.id === 'string' ? e.id : '?'}: ${why}`);
    if (typeof e.id !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(e.id)) throw bad('needs an id.');
    if (typeof e.t !== 'number' || !Number.isFinite(e.t)) throw bad('needs a time.');
    if (!e.kind || !PLAYER_EVENT_KINDS.has(e.kind)) throw bad('a phone can’t record that.');
    if (e.teamId !== p.team_id || e.playerId !== p.id || e.session !== p.session) throw bad('that’s not your team.');
    if (e.stopId !== undefined && (typeof e.stopId !== 'string' || e.stopId.length > 64)) throw bad('bad stop.');
    if (e.data !== undefined && (typeof e.data !== 'object' || e.data === null || Array.isArray(e.data) || JSON.stringify(e.data).length > MAX_DATA_BYTES)) throw bad('bad data.');
    return e as HuntEvent;
  });
  let stored = 0;
  for (const e of clean) {
    stored += (await q.query(
      `insert into events (game_id, id, t, kind, session, team_id, player_id, stop_id, data)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (game_id, id) do nothing returning id`,
      [g.id, e.id, Math.round(e.t), e.kind, e.session, e.teamId, e.playerId, e.stopId ?? null, e.data === undefined ? null : JSON.stringify(e.data)],
    )).rows.length;
  }
  return { stored };
}
