// Play on the server (BUILD_PLAN Phase 2): a guest's phone loads a published
// game, joins it, sends its team's events and picks up everyone else's. The
// phones still run the engine offline; the server checks progress before it
// becomes authoritative.
import { note } from './runLog';
import { sealHunt } from '../src/shared/seal';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as E from '../src/shared/engine';
import { normalizeCode, PLAYER_EVENT_KINDS } from '../src/shared/engine';
import type { Proof } from '../src/shared/challenges';
import { featuresOf } from '../src/shared/features';
import { huntForTeam } from '../src/shared/routes';
import { huntForClueSet, printedJoinCode } from '../src/shared/clueSets';
import type { EventKind, Hunt, HuntEvent, Player, SessionKind, Team } from '../src/shared/types';
import type { Queryable } from './db';
import { maskWords, offensiveName } from '../src/shared/wording';
import { DEMO_ORG } from './demo';
import { ApiError, latestDay, withEventDay } from './games';

export const MAX_EVENTS_PER_CALL = 200;
const MAX_DATA_BYTES = 4096;

export interface PlayGame {
  id: string;
  slug: string;
  version: number;
  publishedAt: string;
  hunt: Hunt;
  run: number; // games.live_epoch: bumped by Start a new run
  demo: boolean; // the demo hunt (demo.ts): its players are strangers, so none sees another
}

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

/** A hunt for young people, as its players get it: they're told so, and it shares positions only where an admin allowed it. */
const youngHunt = ({ trackTeams, ...hunt }: Hunt, whereOk: string | null): Hunt => ({ ...hunt, young: true, ...(trackTeams && whereOk ? { trackTeams } : {}) });

/** The latest published version of a game, or a 404. */
export async function playGame(q: Queryable, slug: string): Promise<PlayGame> {
  const r = (await q.query<{ id: string; slug: string; version: number; published_at: string; hunt: Hunt; live_epoch: number; young: boolean; where_ok: string | null; org_id: string }>(
    `select g.id, g.slug, g.org_id, v.version, v.published_at, v.hunt, g.live_epoch, o.young, g.where_ok from games g join orgs o on o.id = g.org_id
     join hunt_versions v on v.game_id = g.id where g.slug = $1 and g.deleted_at is null order by v.version desc limit 1`,
    [slug],
  )).rows[0];
  if (!r) throw new ApiError(404, 'No published hunt with that link.');
  return { id: r.id, slug: r.slug, version: r.version, publishedAt: new Date(r.published_at).toISOString(), hunt: r.young ? youngHunt(r.hunt, r.where_ok) : r.hunt, run: r.live_epoch, demo: r.org_id === DEMO_ORG };
}

type EventRow = { id: string; t: string; kind: EventKind; session: SessionKind; team_id: string | null; player_id: string | null; stop_id: string | null; data: Record<string, unknown> | null; seq: string };

function toEvent(r: EventRow): HuntEvent {
  const e: HuntEvent = { id: r.id, t: Number(r.t), kind: r.kind, session: r.session };
  if (r.team_id) e.teamId = r.team_id;
  if (r.player_id) e.playerId = r.player_id;
  if (r.stop_id) e.stopId = r.stop_id;
  if (r.data) e.data = r.data;
  return e;
}

/** The teams and players of one session: a tester sees the test session, everyone else the live one. */
async function people(q: Queryable, gameId: string, ownTeam: string, session: SessionKind, ownOnly: boolean): Promise<{ teams: Team[]; players: Player[] }> {
  const teams = (await q.query<{ id: string; name: string; code: string; wave: number; bot: boolean; clue_set_id: string | null; icon: string | null }>(
    `select id, name, code, wave, bot, clue_set_id, icon from teams where game_id = $1 and session = $2 and ($3::text is null or id = $3) order by id`,
    [gameId, session, ownOnly ? ownTeam : null],
  )).rows.map((t): Team => ({ id: t.id, name: t.name, code: t.id === ownTeam ? t.code : '', wave: t.wave, session, ...(t.bot ? { bot: true } : {}), ...(t.icon ? { icon: t.icon } : {}), ...(t.clue_set_id ? { clueSetId: t.clue_set_id } : {}) }));
  const players = (await q.query<{ id: string; name: string; team_id: string }>(
    `select p.id, p.name, p.team_id from players p join teams t on t.game_id = p.game_id and t.id = p.team_id
     where p.game_id = $1 and t.session = $2 and ($3::text is null or t.id = $3) order by p.created_at, p.id`,
    [gameId, session, ownOnly ? ownTeam : null],
  )).rows.map((p): Player => ({ id: p.id, name: p.name, teamId: p.team_id }));
  return { teams, players };
}

/**
 * Live events received after `after` (a `seq` cursor; 0 for all), with the
 * teams and players and the published version they belong to.
 */
export async function playSync(q: Queryable, slug: string, after: number, token: string | undefined) {
  const g = await playGame(q, slug);
  const player = await playerFor(q, g.id, token);
  const rows = (await q.query<EventRow>(
    `select id, t, kind, session, team_id, player_id, stop_id, data, seq from events
     where game_id = $1 and session = $3 and seq > $2 order by seq limit 5000`,
    [g.id, after, player.session],
  )).rows;
  const cursor = rows.length ? Number(rows[rows.length - 1].seq) : after;
  // Every phone works out every team's score for the leaderboard, so it sees what changes one: an
  // approved checkpoint, and a Games Master's points (the number only, not the reason). It also works out which lock on
  // the box is its team's, so it sees when the Games Master gives one to another team.
  const publicKinds = new Set(['wave', 'pause', 'resume', 'end', 'unend', 'reveal', 'announce', 'join', 'solved', 'finale_open', 'hint', 'wrong', 'ping', 'gm_unlock', 'gm_approve', 'gm_points', 'gm_lock', 'day']);
  const digits = new Map(g.hunt.stops.filter((s) => s.digit !== undefined).map((s) => [s.id, s.digit!]));
  const letters = new Map(g.hunt.stops.filter((s) => s.letter).map((s) => [s.id, s.letter!]));
  const events = rows.filter((r) => r.team_id === player.team_id || (publicKinds.has(r.kind) && !(g.demo && r.team_id))).map((r) => {
    const event = toEvent(r);
    if (r.team_id && r.team_id !== player.team_id) {
      const pts = r.kind === 'gm_points' ? r.data?.pts : undefined;
      const lock = r.kind === 'gm_lock' ? r.data?.lock : undefined;
      delete event.data;
      if (typeof pts === 'number') event.data = { pts };
      if (lock === 'first' || lock === 'second') event.data = { lock };
    }
    // The phone's copy has sealed digits and letters; a GM unlock of its own stop tells it them.
    else if (r.kind === 'gm_unlock' && r.stop_id) {
      if (digits.has(r.stop_id)) event.data = { ...(event.data ?? {}), digit: digits.get(r.stop_id)! };
      if (letters.has(r.stop_id)) event.data = { ...(event.data ?? {}), letter: letters.get(r.stop_id)! };
    }
    // Which organiser started, paused or ended the hunt is for the Games Master's log only.
    else if (event.data && 'by' in event.data) {
      const { by: _by, ...rest } = event.data;
      event.data = rest;
    }
    return event;
  });
  return { version: g.version, cursor, more: rows.length === 5000, events, ...(await people(q, g.id, player.team_id, player.session, g.demo)) };
}

/** Everything a phone needs to play: the published hunt and the live session so far. */
export async function playSnapshot(q: Queryable, slug: string, token: string | undefined) {
  const g = await playGame(q, slug);
  // Before joining: the title, date and phases only (no stops, starter key or site plan).
  if (!token) return { slug: g.slug, version: g.version, publishedAt: g.publishedAt,
    hunt: { ...withEventDay(g.hunt, await latestDay(q, g.slug)), clueSets: undefined, joinCodes: undefined, starterKey: '', stops: [], quickMessages: [], sitePlan: undefined, printables: undefined, puzzles: undefined, needs: E.deviceNeeds(g.hunt), liveRun: g.run, ...(g.hunt.clueSets?.length ? { assignsTeams: true } : {}) }, cursor: 0, more: false, events: [], teams: [], players: [], serverTime: Date.now() };
  const sync = await playSync(q, slug, 0, token);
  // Answers, digits and the combination are sealed (src/shared/seal.ts); the server keeps the real ones.
  const player = await playerFor(q, g.id, token);
  const team: Team = { id: player.team_id, name: '', code: '', wave: 1, session: player.session, ...(player.clue_set_id ? { clueSetId: player.clue_set_id } : {}) };
  const selectedHunt = huntForClueSet(g.hunt, team);
  return { ...sync, slug: g.slug, version: g.version, publishedAt: g.publishedAt, hunt: sealHunt(selectedHunt, g.id, E.combination(selectedHunt)), serverTime: Date.now() };
}

/**
 * The team a join code names: a live team, or a test team (a dry run) whose code
 * is long enough not to be guessed. Bot teams (the sample's) can't be joined.
 */
async function joinableTeam(q: Queryable, gameId: string, code: string): Promise<Team | undefined> {
  if (!code) return undefined;
  const row = (await q.query<{ id: string; name: string; code: string; wave: number; session: SessionKind; clue_set_id: string | null }>(
    `select id, name, code, wave, session, clue_set_id from teams where game_id = $1 and not bot
     and upper(regexp_replace(code, '[^A-Za-z0-9]', '', 'g')) = $2
     and (session = 'live' or length(upper(regexp_replace(code, '[^A-Za-z0-9]', '', 'g'))) >= $3)`,
    [gameId, code, MIN_TEST_CODE],
  )).rows[0];
  return row ? { id: row.id, name: row.name, code: row.code, wave: row.wave, session: row.session, ...(row.clue_set_id ? { clueSetId: row.clue_set_id } : {}) } : undefined;
}

/** Test team codes a phone may join with need this many letters or digits (as new live codes do). */
export const MIN_TEST_CODE = 12;

async function addJoinEvent(q: Queryable, gameId: string, team: Team, playerId: string): Promise<HuntEvent> {
  const e: HuntEvent = { id: `e_${randomUUID()}`, t: Date.now(), kind: 'join', session: team.session, teamId: team.id, playerId };
  await q.query(`insert into events (game_id, id, t, kind, session, team_id, player_id) values ($1, $2, $3, 'join', $4, $5, $6)`, [gameId, e.id, e.t, team.session, team.id, playerId]);
  return e;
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
  // Somebody already playing can carry on, whatever they were called.
  const carryingOn = input.carryOn === true || (input.mode === 'rejoin' && normalizeCode(String(input.teamCode ?? '')).startsWith('SOLO'));
  if (!carryingOn && offensiveName(name)) throw new ApiError(400, 'Please pick a different name. Other players can see it.');
  if (input.mode === 'rejoin') return rejoin(q, g.id, name, String(input.teamCode ?? ''));
  if (f.starterKey && normalizeCode(String(input.starterKey ?? '')) !== normalizeCode(g.hunt.starterKey)) {
    throw new ApiError(400, 'That starter key isn’t right. Check it with the Games Master, or type the 4 letters from your invitation.');
  }
  let team: Team | undefined;
  if (input.mode === 'team') {
    if (!f.teams) throw new ApiError(400, 'Everyone plays solo in this hunt.');
    const code = normalizeCode(String(input.teamCode ?? ''));
    team = await joinableTeam(q, g.id, code);
    // A join code printed from the Builder: its first player makes the live team, in the next
    // wave to start (with waves off, the running one), in the code's Builder team if it has one. The Games Master can change that, its wave and players.
    const printed = !team ? printedJoinCode(g.hunt, code) : undefined;
    if (printed) {
      const started = (await q.query<{ n: number | null }>("select max((data->>'n')::int) as n from events where game_id = $1 and session = 'live' and kind = 'wave'", [g.id])).rows[0]?.n ?? 0;
      const clueSetId = printed.clueSetId && g.hunt.clueSets?.some((s) => s.id === printed.clueSetId) ? printed.clueSetId : null;
      const wavesOn = (await latestDay(q, slug))?.waves ?? false;
      await q.query(
        `insert into teams (game_id, id, name, code, wave, session, clue_set_id) values ($1, $2, $3, $4, $5, 'live', $6) on conflict do nothing`,
        [g.id, `t_${randomUUID()}`, printed.label || 'Team', printed.code, E.printedTeamWave(started, wavesOn, !!g.hunt.clueSets?.length && !clueSetId), clueSetId],
      );
      team = await joinableTeam(q, g.id, code);
    }
    if (!team) throw new ApiError(400, 'We don’t recognise that team code. It’s on your table card.');
  } else {
    // The same name already playing solo is most likely this person again, from a
    // phone or browser that forgot them (Safari vs the home-screen app, a private
    // tab). Ask first; they carry on with their SOLO code, or say they're someone else.
    // "That's me": carry on as the solo player with this name. The starter key is the proof, so
    // nobody needs a SOLO code; the phone they played on before is signed out.
    if (input.carryOn === true && !g.demo) {
      const own = (await q.query<{ id: string; name: string; team_id: string; code: string; team_name: string; wave: number; icon: string | null }>(
        `select p.id, p.name, p.team_id, t.code, t.name as team_name, t.wave, t.icon from players p join teams t on t.game_id = p.game_id and t.id = p.team_id
         where p.game_id = $1 and t.session = 'live' and t.code like 'SOLO-%' and lower(trim(p.name)) = lower($2) order by p.created_at desc, p.id limit 1`,
        [g.id, name],
      )).rows[0];
      if (!own) throw new ApiError(400, `Nobody called ${name} is playing yet. Check the spelling of your name, or join as a new player.`);
      const token = randomBytes(24).toString('base64url');
      await q.query('update players set token_hash = $3 where game_id = $1 and id = $2', [g.id, own.id, hashToken(token)]);
      const team: Team = { id: own.team_id, name: own.team_name, code: own.code, wave: own.wave, session: 'live', ...(own.icon ? { icon: own.icon } : {}) };
      return { player: { id: own.id, name: own.name, teamId: own.team_id } satisfies Player, team, token, rejoined: true };
    }
    if (g.hunt.young && !f.teams) throw new ApiError(400, 'This hunt is set up for playing alone, which this organisation doesn’t allow. Tell the Games Master.');
    if (g.hunt.young && !g.hunt.clueSets?.length) throw new ApiError(400, 'Nobody plays this hunt alone. Ask the Games Master for a team code.');
    if (input.newPlayer !== true && !g.demo) {
      const same = (await q.query<{ id: string }>(
        `select p.id from players p join teams t on t.game_id = p.game_id and t.id = p.team_id
         where p.game_id = $1 and t.session = 'live' and t.code like 'SOLO-%' and lower(trim(p.name)) = lower($2) limit 1`,
        [g.id, name],
      )).rows.length;
      if (same) throw new ApiError(409, `Someone called ${name} is already playing. Is that you?`);
    }
    const wave = (await q.query<{ n: number | null }>(
      `select max((data->>'n')::int) as n from events where game_id = $1 and session = 'live' and kind = 'wave'`,
      [g.id],
    )).rows[0]?.n ?? 0;
    // With Builder teams, someone joining without a code waits in the next wave to start until the
    // Games Master moves them into a team (or gives them a Builder team to play alone).
    const soloWave = g.hunt.clueSets?.length ? wave + 1 : Math.max(1, wave);
    for (let i = 0; !team && i < 5; i++) {
      const t: Team = { id: `t_${randomUUID()}`, name, code: `SOLO-${randomBytes(3).toString('hex').toUpperCase()}`, wave: soloWave, session: 'live' };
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
  return { player, team, token, event: await addJoinEvent(q, g.id, team, player.id) };
}

/**
 * Carry on with an existing team from a new phone or browser (the old one was
 * lost, cleared, or a tag opened in a different browser). The code is the proof,
 * so no starter key: a team code, or a solo player's own SOLO-… code. A solo
 * player gets their own player back with a new token (their old phone's token
 * stops working); a team player joins the team as a new player, as a teammate
 * would. Progress belongs to the team, so nothing is lost either way.
 */
async function rejoin(q: Queryable, gameId: string, name: string, rawCode: string) {
  const code = normalizeCode(rawCode);
  const team = await joinableTeam(q, gameId, code);
  if (!team) throw new ApiError(400, 'We don’t recognise that code. It’s your team code, or the code shown on your clue screen if you play solo.');
  const token = randomBytes(24).toString('base64url');
  if (code.startsWith('SOLO')) {
    const own = (await q.query<{ id: string; name: string }>(
      'select id, name from players where game_id = $1 and team_id = $2 order by created_at, id limit 1',
      [gameId, team.id],
    )).rows[0];
    if (own) {
      await q.query('update players set token_hash = $3 where game_id = $1 and id = $2', [gameId, own.id, hashToken(token)]);
      return { player: { id: own.id, name: own.name, teamId: team.id } satisfies Player, team, token, rejoined: true };
    }
  }
  const player: Player = { id: `p_${randomUUID()}`, name, teamId: team.id };
  await q.query('insert into players (game_id, id, team_id, name, token_hash) values ($1, $2, $3, $4, $5)', [gameId, player.id, team.id, name, hashToken(token)]);
  return { player, team, token, event: await addJoinEvent(q, gameId, team, player.id), rejoined: true };
}

/**
 * Games Master: take a player out of the game (a duplicate join, say). Their
 * phone is signed out. A solo team with nobody left goes too, with its events;
 * a real team keeps its progress.
 */
export async function removePlayer(q: Queryable, gameId: string, playerId: string) {
  const p = (await q.query<{ team_id: string; code: string }>(
    'select p.team_id, t.code from players p join teams t on t.game_id = p.game_id and t.id = p.team_id where p.game_id = $1 and p.id = $2',
    [gameId, playerId],
  )).rows[0];
  if (!p) throw new ApiError(404, 'No such player.');
  await q.query('delete from players where game_id = $1 and id = $2', [gameId, playerId]);
  const left = (await q.query('select 1 from players where game_id = $1 and team_id = $2 limit 1', [gameId, p.team_id])).rows.length;
  const teamRemoved = !left && normalizeCode(p.code).startsWith('SOLO');
  if (teamRemoved) {
    await q.query('delete from events where game_id = $1 and team_id = $2', [gameId, p.team_id]);
    await q.query('delete from teams where game_id = $1 and id = $2', [gameId, p.team_id]);
  }
  return { ok: true, teamRemoved };
}

/**
 * The Games Master moves a player to another team (Games Master → Teams) before their own
 * team's wave starts (a solo player waiting to be put in a team, say). Their join (and anything else they sent) moves too, renumbered so
 * every device syncs it again. Their phone picks up the new team and its content on its next sync.
 * A solo team left with nobody goes, as when a player is removed.
 */
export async function movePlayer(q: Queryable, gameId: string, playerId: string, teamId: unknown) {
  if (typeof teamId !== 'string' || !teamId) throw new ApiError(400, 'Choose a team to move the player to.');
  const p = (await q.query<{ team_id: string; code: string; wave: number; session: SessionKind }>(
    'select p.team_id, t.code, t.wave, t.session from players p join teams t on t.game_id = p.game_id and t.id = p.team_id where p.game_id = $1 and p.id = $2',
    [gameId, playerId],
  )).rows[0];
  if (!p) throw new ApiError(404, 'No such player.');
  if (p.team_id === teamId) return { ok: true, teamRemoved: false };
  const to = (await q.query<{ code: string; wave: number; session: SessionKind; bot: boolean }>(
    'select code, wave, session, bot from teams where game_id = $1 and id = $2', [gameId, teamId],
  )).rows[0];
  if (!to || to.bot || normalizeCode(to.code).startsWith('SOLO')) throw new ApiError(404, 'No such team.');
  if (to.session !== p.session) throw new ApiError(400, 'Players can only move between teams of the same session.');
  const started = (await q.query<{ n: number }>(
    `select distinct (data->>'n')::int as n from events where game_id = $1 and session = $2 and kind = 'wave'`, [gameId, p.session],
  )).rows.map((r) => r.n);
  // A player who has started playing keeps their team's progress; one still waiting can go into any team, even one already playing (as joining late with its code would).
  if (started.includes(p.wave)) throw new ApiError(409, 'Players can only move before their own team’s wave starts.');
  await q.query('update players set team_id = $3 where game_id = $1 and id = $2', [gameId, playerId, teamId]);
  await q.query(
    `update events set team_id = $3, seq = nextval(pg_get_serial_sequence('events', 'seq')) where game_id = $1 and player_id = $2`,
    [gameId, playerId, teamId],
  );
  const left = (await q.query('select 1 from players where game_id = $1 and team_id = $2 limit 1', [gameId, p.team_id])).rows.length;
  const teamRemoved = !left && normalizeCode(p.code).startsWith('SOLO');
  if (teamRemoved) {
    await q.query('delete from events where game_id = $1 and team_id = $2', [gameId, p.team_id]);
    await q.query('delete from teams where game_id = $1 and id = $2', [gameId, p.team_id]);
  }
  return { ok: true, teamRemoved };
}

/** How far back a phone's clock may date an event recorded without signal. */
export const OFFLINE_GRACE_MS = 3 * 60 * 60_000;
/** How far ahead of the server a phone's clock may be. */
export const CLOCK_DRIFT_MS = 2 * 60_000;
/** A solve that reaches the server this long after it was made is noted: the phone had no signal (or its clock is slow). */
const LATE_SOLVE_MS = 2 * 60_000;

/** The player a token belongs to, in this game. */
export async function playerFor(q: Queryable, gameId: string, token: string | undefined) {
  const p = token
    ? (await q.query<{ id: string; team_id: string; session: SessionKind; clue_set_id: string | null }>(
        `select p.id, p.team_id, t.session, t.clue_set_id from players p join teams t on t.game_id = p.game_id and t.id = p.team_id
         where p.game_id = $1 and p.token_hash = $2`,
        [gameId, hashToken(token)],
      )).rows[0]
    : undefined;
  if (!p) throw new ApiError(403, 'This phone hasn’t joined this hunt. Join again from the hunt’s link.');
  return p;
}

/** Revoke one phone's credential without removing its player or history. */
export async function leave(q: Queryable, slug: string, token: string | undefined) {
  const g = await playGame(q, slug);
  const p = await playerFor(q, g.id, token);
  await q.query('update players set token_hash = null where game_id = $1 and id = $2', [g.id, p.id]);
  return { ok: true };
}

/**
 * Store events a player's phone recorded for its own team. Each keeps the id
 * the phone gave it, so sending the same events twice (a retry after poor
 * signal) stores them once.
 */
export async function recordEvents(q: Queryable, slug: string, token: string | undefined, input: unknown) {
  const g = await playGame(q, slug);
  // Serialize progress checks for teammates sending from different phones.
  await q.query('select id from games where id = $1 for update', [g.id]);
  const p = await playerFor(q, g.id, token);
  if (!Array.isArray(input) || input.length > MAX_EVENTS_PER_CALL) throw new ApiError(400, `Send up to ${MAX_EVENTS_PER_CALL} events.`);
  const clean = input.map((raw): HuntEvent => {
    const e = (raw ?? {}) as Partial<HuntEvent>;
    const bad = (why: string) => new ApiError(400, `Event ${typeof e.id === 'string' ? e.id : '?'}: ${why}`);
    if (typeof e.id !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(e.id)) throw bad('needs an id.');
    if (typeof e.t !== 'number' || !Number.isFinite(e.t)) throw bad('needs a time.');
    if (!e.kind || !PLAYER_EVENT_KINDS.has(e.kind)) throw bad('a phone can’t record that.');
    if (e.teamId !== p.team_id || e.playerId !== p.id || e.session !== p.session) throw bad('that’s not your team.');
    if (e.stopId !== undefined && (typeof e.stopId !== 'string' || e.stopId.length > 64)) throw bad('bad checkpoint.');
    if (e.data !== undefined && (typeof e.data !== 'object' || e.data === null || Array.isArray(e.data) || JSON.stringify(e.data).length > MAX_DATA_BYTES)) throw bad('bad data.');
    return e as HuntEvent;
  });
  const team = (await q.query<{ id: string; name: string; code: string; wave: number; session: Team['session']; clue_set_id: string | null }>(
    'select id, name, code, wave, session, clue_set_id from teams where game_id = $1 and id = $2', [g.id, p.team_id],
  )).rows[0];
  const prior = (await q.query<EventRow>(
    "select id, t, kind, session, team_id, player_id, stop_id, data, seq from events where game_id = $1 and session = $3 and (team_id = $2 or team_id is null) order by seq", [g.id, p.team_id, p.session],
  )).rows.map(toEvent);
  const have = new Set(prior.map((e) => e.id));
  let stored = 0;
  const rejected: string[] = [];
  // For the diagnostic log: solves that didn't count, and ones that took a while to arrive.
  const refusedAt = new Map<string, string[]>();
  const late: string[] = [];
  let lateMs = 0;
  const named = (hunt: Hunt, id: string | undefined) => { const i = hunt.stops.findIndex((s) => s.id === id); return i < 0 ? 'an unknown checkpoint' : `Checkpoint ${E.stopLabel(hunt, i)} (${hunt.stops[i].name})`; };
  for (const e of clean) {
    if (have.has(e.id)) continue;
    const hunt = huntForTeam(huntForClueSet(g.hunt, { ...team, ...(team.clue_set_id ? { clueSetId: team.clue_set_id } : {}) }), team, prior); // the team's own order on a rotated route
    const now = Date.now();
    const recordedAt = Math.min(now + CLOCK_DRIFT_MS, Math.max(now - OFFLINE_GRACE_MS, e.t));
    // Progress made without signal before the hunt was ended or paused still counts.
    const session = E.sessionWhenRecorded(prior, p.session, recordedAt);
    const st = E.deriveTeam(hunt, team, prior, session);
    const stop = st.stop;
    // Phase windows are checked at the time the phone recorded the event, so a
    // stop solved in a dead spot just before its phase closed still counts. A
    // phone clock can't push it far: up to OFFLINE_GRACE_MS back, CLOCK_DRIFT_MS ahead.
    // A dry run (test session, usually another day) ignores phase times, as the phone does.
    const when = p.session === 'test' ? null : recordedAt;
    let valid = true;
    if (e.kind === 'where') {
      // Only when the hunt shares positions, and at most one a team every 40 s; the data kept is just the place.
      const w = E.whereData(e.data);
      const last = prior.filter((x) => x.kind === 'where' && x.teamId === p.team_id).at(-1);
      valid = g.hunt.trackTeams === true && !!w && (!last || now - last.t >= E.WHERE_MIN_GAP_MS);
      if (valid) e.data = w!;
    }
    if (e.kind === 'found') valid = typeof e.data?.code === 'string' && E.submitCode(hunt, st, session, e.data.code, p.id, when).events.some((x) => x.kind === 'found' && x.stopId === e.stopId);
    if (e.kind === 'challenge') {
      try {
        valid = !!e.data?.proof && E.submitChallenge(hunt, st, session, e.data.proof as Proof, p.id, when).events.some((x) => x.kind === 'challenge' && x.stopId === e.stopId);
      } catch { valid = false; }
    }
    if (e.kind === 'solved') {
      valid = !!stop && e.stopId === stop.id && (stop.answer
        ? typeof e.data?.input === 'string' && E.submitAnswer(hunt, st, session, e.data.input, p.id, when).events.some((x) => x.kind === 'solved')
        : st.found && E.submitCode(hunt, st, session, stop.code, p.id, when).events.some((x) => x.kind === 'solved'));
    }
    if (e.kind === 'finale_open') valid = !!stop && e.stopId === stop.id && typeof e.data?.combo === 'string' && E.tryFinale(hunt, st, session, e.data.combo, p.id, when).ok;
    const solve = e.kind === 'solved' || e.kind === 'finale_open';
    // One a teammate had already solved isn't a loss, so it isn't noted.
    if (!valid && solve && !st.solved.some((s) => s.stopId === e.stopId)) {
      const why = session.ended ? 'It was solved after the hunt ended.' : session.paused ? 'It was solved while the hunt was paused.' : !st.started ? 'The team hadn’t started.' : 'The answer or the order didn’t check out.';
      refusedAt.set(why, [...(refusedAt.get(why) ?? []), named(hunt, e.stopId)]);
    }
    // Starred out, not refused: whoever sent it may still need help.
    if (e.kind === 'help' && typeof e.data?.text === 'string') e.data = { ...e.data, text: maskWords(e.data.text) };
    if (!valid) {
      rejected.push(e.id);
      continue;
    }
    const accepted = { ...e, t: now + stored };
    const inserted = (await q.query(
      `insert into events (game_id, id, t, kind, session, team_id, player_id, stop_id, data)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (game_id, id) do nothing returning id`,
      [g.id, e.id, accepted.t, e.kind, e.session, e.teamId, e.playerId, e.stopId ?? null, e.data === undefined ? null : JSON.stringify(e.data)],
    )).rows.length;
    if (!inserted) {
      rejected.push(e.id);
      continue;
    }
    stored += inserted;
    if (solve && now - e.t > LATE_SOLVE_MS) {
      late.push(named(hunt, e.stopId));
      lateMs = Math.max(lateMs, now - e.t);
    }
    have.add(e.id);
    prior.push(accepted);
  }
  if (refusedAt.size || late.length) {
    const player = (await q.query<{ name: string }>('select name from players where game_id = $1 and id = $2', [g.id, p.id])).rows[0]?.name ?? '';
    const who = { player, team: team.name };
    if (late.length) await note(q, g.id, 'late', { ...who, checkpoints: late.slice(0, 50), waitedMs: Math.min(lateMs, OFFLINE_GRACE_MS) });
    for (const [reason, stops] of refusedAt) await note(q, g.id, 'refused', { ...who, checkpoints: [...new Set(stops)].slice(0, 50), reason });
  }
  return { stored, ...(rejected.length ? { rejected } : {}) };
}
