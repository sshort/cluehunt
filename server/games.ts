// Games on the server: slugs, drafts, published versions, members, and the
// public lookups a guest's phone uses to find its game (BUILD_PLAN 2.0).
import { DEMO_KEY, DEMO_ORG } from './demo';
import { randomUUID } from 'node:crypto';
import { cleanDay, normalizeCode, type EventDay } from '../src/shared/engine';
import { featuresOf } from '../src/shared/features';
import { clueSetPublishProblem } from '../src/shared/clueSets';
import { blankHunt, refreshRehearsal, refreshSetup, rehearsalFor, setupFor } from '../src/shared/games';
import { cleanTags } from '../src/shared/gameList';
import { exportPackage, parseHuntFile } from '../src/shared/io';
import { slugError, slugify, uniqueSlug } from '../src/shared/slug';
import type { DB, Hunt, KitItem, RehearsalCheck, SetupItem } from '../src/shared/types';
import type { Role } from './auth';
import { ROLE_SQL, type Who } from './access';
import { markPlayerPictures } from './pictureAccess';
export type { Who } from './access';
import { roomForGame, roomForUpload } from './limits';
import type { Db, Queryable } from './db';

export class ApiError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 429, message: string) {
    super(message);
  }
}
/** An organisation is full. Never swallowed, unlike a picture that can't be stored for another reason. */
export class LimitError extends ApiError {
  constructor(message: string) { super(409, message); }
}

export interface GameRow {
  id: string;
  slug: string;
  title: string;
}

/** Postgres form of engine.normalizeCode (upper case, letters and digits only). */
const NORM = (col: string) => `upper(regexp_replace(${col}, '[^A-Za-z0-9]', '', 'g'))`;

/** The latest published version of each game. */
const LATEST = `
  select distinct on (v.game_id) v.game_id, v.version, v.hunt, v.published_at
  from hunt_versions v join games b on b.id = v.game_id and b.deleted_at is null -- not in the bin
  order by v.game_id, v.version desc`;

const isoOrNull = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

/* ---------------- slugs ---------------- */

async function takenSlugs(q: Queryable, exceptId?: string): Promise<string[]> {
  // Every game's link, whoever's it is (the database lock lets an organiser see only their games').
  return (await q.query<{ slug: string }>('select slug from cluehunt_taken_slugs($1) as slug', [exceptId ?? ''])).rows.map((r) => r.slug);
}

export async function slugProblem(q: Queryable, slug: string, exceptId?: string): Promise<string | null> {
  return slugError(slug, await takenSlugs(q, exceptId));
}

export async function suggestSlug(q: Queryable, title: string): Promise<string> {
  return uniqueSlug(slugify(title), await takenSlugs(q));
}

/* ---------------- hunts ---------------- */

/** Check a hunt sent by the Builder with the same rules as importing a hunt file. */
export function cleanHunt(input: unknown, title = 'New hunt'): { hunt: Hunt; warnings: string[] } {
  const r = parseHuntFile(JSON.stringify({ hunt: input }), blankHunt(title));
  if (!r.ok) throw new ApiError(400, r.error);
  return { hunt: r.hunt, warnings: r.warnings };
}

/* ---------------- organiser side ---------------- */

export async function createGame(q: Queryable, ownerId: string, opts: { title: string; slug?: string; hunt?: unknown; orgId?: string | null }) {
  const title = opts.title.trim() || 'New hunt';
  const { hunt, warnings } = opts.hunt === undefined ? { hunt: blankHunt(title), warnings: [] } : cleanHunt(opts.hunt, title);
  hunt.title = title;
  const slug = opts.slug || (await suggestSlug(q, title));
  const problem = await slugProblem(q, slug);
  if (problem) throw new ApiError(409, problem);
  await roomForGame(q, opts.orgId ?? null, ownerId);
  const id = `g_${randomUUID()}`;
  // No organisation given: the maker's own (the database fills it in, migration 019).
  await q.query('insert into games (id, slug, title, created_by, org_id) values ($1, $2, $3, $4, $5)', [id, slug, title, ownerId, opts.orgId ?? null]);
  await q.query('insert into game_members (game_id, organiser_id, role) values ($1, $2, $3)', [id, ownerId, 'owner']);
  // A hunt file or example carries its pictures inline: store them as this game's uploads.
  const stored = (await storeHuntPictures(q, { id, slug, title }, ownerId, hunt)).hunt;
  await q.query('insert into hunt_drafts (game_id, hunt, saved_by) values ($1, $2, $3)', [id, JSON.stringify(stored), ownerId]);
  await q.query('insert into game_state (game_id, setup, rehearsal) values ($1, $2, $3)', [id, JSON.stringify(setupFor(hunt)), JSON.stringify(rehearsalFor(hunt))]);
  return { id, slug, title, warnings };
}

/**
 * Store a whole device game (as the localStorage store holds it) under `slug`:
 * draft, published versions, teams, players, events and setup. Used to move a
 * device's games to the server and by the CLI's `import`. Pictures carried
 * inside the game (data URLs, e.g. from a hunt file) become the game's uploads.
 */
export async function importDeviceGame(q: Queryable, d: DB, slug: string, ownerId: string | null, orgId: string | null = null): Promise<GameRow> {
  const problem = await slugProblem(q, slug);
  if (problem) throw new ApiError(409, problem);
  await roomForGame(q, orgId, ownerId);
  const id = `g_${randomUUID()}`;
  const title = d.draft.title;
  await q.query('insert into games (id, slug, title, created_by, org_id) values ($1, $2, $3, $4, $5)', [id, slug, title, ownerId, orgId]);
  if (ownerId) await q.query('insert into game_members (game_id, organiser_id, role) values ($1, $2, $3)', [id, ownerId, 'owner']);
  d = await storeInlinePictures(q, { id, slug, title }, ownerId, d);
  await q.query('insert into hunt_drafts (game_id, hunt, saved_at, saved_by) values ($1, $2, $3, $4)', [id, JSON.stringify(d.draft), new Date(d.draftSavedAt), ownerId]);
  for (const v of d.versions) {
    await q.query('insert into hunt_versions (game_id, version, hunt, published_at, published_by) values ($1, $2, $3, $4, $5)', [id, v.version, JSON.stringify(v.hunt), new Date(v.publishedAt), ownerId]);
    await markPlayerPictures(q, id, v.hunt);
  }
  for (const t of d.teams) {
    await q.query('insert into teams (game_id, id, name, code, wave, session, bot, clue_set_id) values ($1, $2, $3, $4, $5, $6, $7, $8)', [id, t.id, t.name, t.code, t.wave, t.session, !!t.bot, t.clueSetId ?? null]);
  }
  for (const p of d.players) {
    await q.query('insert into players (game_id, id, team_id, name) values ($1, $2, $3, $4)', [id, p.id, p.teamId, p.name]);
  }
  for (const e of d.events) {
    await q.query('insert into events (game_id, id, t, kind, session, team_id, player_id, stop_id, data) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)', [
      id, e.id, e.t, e.kind, e.session, e.teamId ?? null, e.playerId ?? null, e.stopId ?? null, e.data === undefined ? null : JSON.stringify(e.data),
    ]);
  }
  await q.query('insert into game_state (game_id, setup, kit, rehearsal, rehearsal_notes, scheduled) values ($1, $2, $3, $4, $5, $6)', [
    id, JSON.stringify(d.setup), JSON.stringify(d.kit), JSON.stringify(d.rehearsal), JSON.stringify(d.rehearsalNotes), JSON.stringify(d.scheduled),
  ]);
  return { id, slug, title };
}

export async function myGames(q: Queryable, who: Who) {
  const rows = (await q.query<{ id: string; slug: string; title: string; role: Role; version: number | null; published_at: string | null; saved_at: string; created_at: string; demo: boolean; tags: string[]; org: string; org_id: string }>(
    `select * from (
       select g.id, g.slug, g.title, ${ROLE_SQL} as role, l.version, l.published_at, d.saved_at, g.created_at, g.demo, g.tags, o.name as org, g.org_id
       from games g
       join orgs o on o.id = g.org_id
       join hunt_drafts d on d.game_id = g.id
       left join (${LATEST}) l on l.game_id = g.id
       where g.id in (select game_id from game_members where organiser_id = $1)
          or g.org_id in (select org_id from org_members where organiser_id = $1 and role = 'admin')
     ) x where x.role is not null order by x.created_at`,
    [who.id, who.keyOrg ?? null],
  )).rows;
  const runs = await runSummaries(q, rows.map((r) => r.id));
  return rows.map((r) => ({ id: r.id, slug: r.slug, title: r.title, role: r.role, version: r.version, publishedAt: isoOrNull(r.published_at), savedAt: isoOrNull(r.saved_at), createdAt: isoOrNull(r.created_at), demo: r.demo, tags: r.tags, org: r.org, orgId: r.org_id, run: runs.get(r.id)! }));
}

export interface RunSummary {
  status: 'waiting' | 'live' | 'paused' | 'ended';
  teams: number; // live teams with someone in them
  players: number;
  startedAt: number | null; // the first wave's start
}

/** Where each game's live run is, for the games lists: from its teams, players and wave/pause/end events. */
export async function runSummaries(q: Queryable, ids: string[]): Promise<Map<string, RunSummary>> {
  const out = new Map<string, RunSummary>(ids.map((id) => [id, { status: 'waiting', teams: 0, players: 0, startedAt: null }]));
  if (!ids.length) return out;
  const counts = (await q.query<{ game_id: string; teams: number; players: number }>(
    `select t.game_id, count(distinct t.id)::int as teams, count(p.id)::int as players
     from teams t join players p on p.game_id = t.game_id and p.team_id = t.id
     where t.game_id = any($1) and t.session = 'live' group by t.game_id`,
    [ids],
  )).rows;
  for (const c of counts) Object.assign(out.get(c.game_id)!, { teams: c.teams, players: c.players });
  const events = (await q.query<{ game_id: string; id: string; kind: string; t: string | number; data: { undoes?: string[] } | null }>(
    `select game_id, id, kind, t, data from events where game_id = any($1) and session = 'live' and kind in ('wave', 'pause', 'resume', 'end', 'unend') order by t, seq`,
    [ids],
  )).rows;
  const undone = new Set(events.flatMap((e) => (e.kind === 'unend' && Array.isArray(e.data?.undoes) ? e.data.undoes.map((id) => `${e.game_id} ${id}`) : [])));
  for (const e of events) {
    if (undone.has(`${e.game_id} ${e.id}`)) continue;
    const r = out.get(e.game_id)!;
    if (e.kind === 'wave') {
      r.startedAt ??= Number(e.t);
      if (r.status === 'waiting') r.status = 'live';
    } else if (e.kind === 'pause' && r.status === 'live') r.status = 'paused';
    else if (e.kind === 'resume' && r.status === 'paused') r.status = 'live';
    else if (e.kind === 'end') r.status = 'ended';
  }
  return out;
}

/** The game and this organiser's role in it, or a 404 (not 403, so slugs of others' games stay private). */
export async function gameFor(q: Queryable, slug: string, who: Who, allowed: Role[]): Promise<GameRow & { role: Role }> {
  const row = (await q.query<GameRow & { role: Role | null }>(`select g.id, g.slug, g.title, ${ROLE_SQL} as role from games g where g.slug = $3`, [who.id, who.keyOrg ?? null, slug])).rows[0];
  if (!row?.role) throw new ApiError(404, 'No such game.');
  if (!allowed.includes(row.role)) throw new ApiError(403, `Your role (${row.role}) can’t do that in this game.`);
  return { ...row, role: row.role };
}

export async function gameDetail(q: Queryable, game: GameRow & { role: Role }) {
  const draft = (await q.query<{ hunt: Hunt; saved_at: string }>('select hunt, saved_at from hunt_drafts where game_id = $1', [game.id])).rows[0];
  const versions = (await q.query<{ version: number; published_at: string }>('select version, published_at from hunt_versions where game_id = $1 order by version', [game.id])).rows;
  return {
    game: { slug: game.slug, title: game.title, role: game.role },
    draft: draft.hunt,
    savedAt: isoOrNull(draft.saved_at),
    versions: versions.map((v) => ({ version: v.version, publishedAt: isoOrNull(v.published_at) })),
  };
}

/**
 * The game's design as a hunt file, like the Builder's Export whole game: the draft, its setup
 * plan and kit list (`withSetup`), and its uploaded pictures inside the file. Never teams or progress.
 */
export async function exportGame(q: Queryable, game: GameRow, withSetup = true, withPictures = true): Promise<string> {
  const hunt = (await q.query<{ hunt: Hunt }>('select hunt from hunt_drafts where game_id = $1', [game.id])).rows[0].hunt;
  const st = withSetup ? (await q.query<{ setup: SetupItem[]; kit: KitItem[] }>('select setup, kit from game_state where game_id = $1', [game.id])).rows[0] : undefined;
  const pkg = st ? { hunt, setup: st.setup, kit: st.kit } : { hunt };
  return exportPackage(pkg, !withPictures ? undefined : async (url) => {
    const id = url.match(/^\/api\/media\/([^/?#]+)/)?.[1];
    const m = id ? await media(q, id) : null;
    if (!m) throw new Error('missing');
    return `data:${m.contentType};base64,${Buffer.from(m.bytes).toString('base64')}`;
  });
}

/**
 * Save the draft. With `baseSavedAt` (the savedAt the Builder last loaded), a
 * draft changed since by someone else is refused rather than overwritten.
 */
export async function saveDraft(q: Queryable, game: GameRow, organiserId: string, input: unknown, baseSavedAt?: string) {
  const { hunt, warnings } = cleanHunt(input, game.title);
  const cur = (await q.query<{ saved_at: string }>('select saved_at from hunt_drafts where game_id = $1 for update', [game.id])).rows[0];
  if (baseSavedAt && isoOrNull(cur.saved_at) !== new Date(baseSavedAt).toISOString()) {
    throw new ApiError(409, 'Someone else changed this draft since you opened it. Reload to see their changes.');
  }
  // Pictures pasted or imported inline: stored as uploads, and the Builder fetches the slimmer draft back.
  const { hunt: slim, stored } = await storeHuntPictures(q, game, organiserId, hunt);
  const saved = (await q.query<{ saved_at: string }>('update hunt_drafts set hunt = $2, saved_at = now(), saved_by = $3 where game_id = $1 returning saved_at', [game.id, JSON.stringify(slim), organiserId])).rows[0];
  if (hunt.title !== game.title) await q.query('update games set title = $2 where id = $1', [game.id, hunt.title]);
  return { savedAt: isoOrNull(saved.saved_at), warnings, ...(stored ? { picturesStored: stored } : {}) };
}

export async function publish(q: Queryable, game: GameRow, organiserId: string) {
  const draft = (await q.query<{ hunt: Hunt }>('select hunt from hunt_drafts where game_id = $1', [game.id])).rows[0]?.hunt;
  const problem = draft && clueSetPublishProblem(draft);
  if (problem) throw new ApiError(400, problem);
  // Publishing checks only the design, never the live game: a live team whose Builder team
  // is no longer in the hunt plays the default content (huntForClueSet), and the Games Master
  // sees that on its Teams page.
  const r = (await q.query<{ version: number; published_at: string }>(
    `insert into hunt_versions (game_id, version, hunt, published_by)
     select d.game_id, coalesce((select max(version) from hunt_versions where game_id = d.game_id), 0) + 1, d.hunt, $2
     from hunt_drafts d where d.game_id = $1
     returning version, published_at`,
    [game.id, organiserId],
  )).rows[0];
  // Phones fetch the new version's pictures without signing in.
  if (draft) await markPlayerPictures(q, game.id, draft);
  // The crew's setup list and rehearsal checks follow the published checkpoints (and each
  // Builder team's own photos, props and landmarks), keeping what's been placed or tested.
  const st = (await q.query<{ setup: SetupItem[]; rehearsal: RehearsalCheck[] }>('select setup, rehearsal from game_state where game_id = $1 for update', [game.id])).rows[0];
  if (st && draft) {
    await q.query('update game_state set setup = $2, rehearsal = $3, updated_at = clock_timestamp() where game_id = $1', [
      game.id, JSON.stringify(refreshSetup(st.setup, draft)), JSON.stringify(refreshRehearsal(st.rehearsal, draft)),
    ]);
  }
  return { version: r.version, publishedAt: isoOrNull(r.published_at) };
}

/**
 * Delete a game: into the bin for 30 days (bin.ts), hidden from everyone, its link kept for it.
 * `confirm` must be the game's link, so a stray request can't delete the wrong game.
 */
export async function deleteGame(q: Queryable, game: GameRow, confirm: string, by: string) {
  if (confirm !== game.slug) throw new ApiError(400, `Type the game’s link (${game.slug}) to delete it.`);
  await q.query('update games set deleted_at = now(), deleted_by = $2 where id = $1', [game.id, by]);
}

/** Change a game's link, published or not: the old link, and codes printed with it, stop working. */
export async function changeSlug(q: Queryable, game: GameRow, slug: string) {
  const problem = await slugProblem(q, slug, game.id);
  if (problem) throw new ApiError(409, problem);
  await q.query('update games set slug = $2 where id = $1', [game.id, slug]);
}

/** Replace a game's tags; returns them as kept. */
export async function setTags(q: Queryable, game: GameRow, input: unknown): Promise<string[]> {
  const tags = cleanTags(input);
  if (typeof tags === 'string') throw new ApiError(400, tags);
  await q.query('update games set tags = $2 where id = $1', [game.id, JSON.stringify(tags)]);
  return tags;
}

/** Who can open this game, and their roles: owners first, then by name. */
export async function listMembers(q: Queryable, game: GameRow) {
  return (await q.query<{ id: string; email: string; name: string; role: Role }>(
    `select o.id, o.email, o.name, m.role from game_members m join organisers o on o.id = m.organiser_id
     where m.game_id = $1 order by case m.role when 'owner' then 0 when 'editor' then 1 when 'gm' then 2 else 3 end, lower(coalesce(nullif(o.name, ''), o.email))`,
    [game.id],
  )).rows;
}

/** Take someone off a game. The last owner stays: a game needs one. */
export async function removeMember(q: Queryable, game: GameRow, organiserId: string) {
  const gone = (await q.query('delete from game_members where game_id = $1 and organiser_id = $2 returning role', [game.id, organiserId])).rows.length;
  if (!gone) throw new ApiError(404, 'They aren’t on this game.');
  const owners = (await q.query('select 1 from game_members where game_id = $1 and role = $2', [game.id, 'owner'])).rows.length;
  if (!owners) throw new ApiError(409, 'A game needs at least one owner. Make someone else an owner first.');
}

export async function setMember(q: Queryable, game: GameRow, email: string, role: Role) {
  // Only people in the game's organisation or on it already; the same answer whether or not anyone
  // else has an account. Others are invited (orgs.ts addToGame).
  const o = (await q.query<{ id: string }>(
    `select o.id from organisers o where lower(o.email) = lower($1)
       and (exists (select 1 from game_members m where m.game_id = $2 and m.organiser_id = o.id)
            or exists (select 1 from org_members m join games g on g.org_id = m.org_id where g.id = $2 and m.organiser_id = o.id))`, [email.trim(), game.id])).rows[0];
  if (!o) throw new ApiError(404, 'Nobody in this organisation has that email. Send them an invite instead.');
  await q.query('insert into game_members (game_id, organiser_id, role) values ($1, $2, $3) on conflict (game_id, organiser_id) do update set role = excluded.role', [game.id, o.id, role]);
  const owners = (await q.query('select 1 from game_members where game_id = $1 and role = $2', [game.id, 'owner'])).rows.length;
  if (!owners) throw new ApiError(409, 'A game needs at least one owner.');
}

/* ---------------- public: finding a game ---------------- */

/** What a guest's phone may know about a game before joining: published games only. */
/** The Games Master's latest event-day setting for a game, if any. */
export async function latestDay(q: Queryable, slug: string): Promise<EventDay | null> {
  const r = (await q.query<{ data: unknown }>(
    `select e.data from events e join games g on g.id = e.game_id
     where g.slug = $1 and e.session = 'live' and e.kind = 'day' order by e.t desc, e.seq desc limit 1`,
    [slug],
  )).rows[0];
  return r ? cleanDay(r.data) : null;
}

/** A hunt with the event day written into it, for screens shown before a phone has the events. */
export function withEventDay(hunt: Hunt, day: EventDay | null): Hunt {
  if (!day) return hunt;
  const h: Hunt = { ...hunt, couple: day.hosts, date: day.date, windowStart: day.windowStart, windowEnd: day.windowEnd, hideTopAfter: day.hideTopAfter };
  if (day.timeLimitMin) h.timeLimitMin = day.timeLimitMin;
  else delete h.timeLimitMin;
  return h;
}

export async function publicGame(q: Queryable, slug: string) {
  const r = (await q.query<{ slug: string; hunt: Hunt; version: number; published_at: string }>(
    `select g.slug, l.hunt, l.version, l.published_at from games g join (${LATEST}) l on l.game_id = g.id where g.slug = $1`,
    [slug],
  )).rows[0];
  if (!r) return null;
  const h = withEventDay(r.hunt, await latestDay(q, r.slug));
  return { slug: r.slug, title: h.title, couple: h.couple, date: h.date, venue: h.venue, version: r.version, publishedAt: isoOrNull(r.published_at) };
}

/**
 * Which published game a typed team code or starter key belongs to (the
 * "Which hunt?" screen). Null if none, or if it's ambiguous between games.
 */
export async function gameForJoinCode(q: Queryable, text: string): Promise<{ slug: string; teamCode?: string; starterKey?: string } | null> {
  const code = normalizeCode(text);
  if (!code) return null;
  // Kept for the demo, whatever keys other hunts have: the app's own button uses it.
  if (code === DEMO_KEY) {
    const demo = (await q.query<{ slug: string }>(`select g.slug from games g join (${LATEST}) l on l.game_id = g.id where g.org_id = $1 limit 1`, [DEMO_ORG])).rows[0];
    if (demo) return { slug: demo.slug, starterKey: DEMO_KEY };
  }
  const teams = (await q.query<{ slug: string; code: string }>(
    `select g.slug, t.code from teams t join games g on g.id = t.game_id
     where ${NORM('t.code')} = $1 and not t.bot and g.deleted_at is null and exists (select 1 from hunt_versions v where v.game_id = g.id)`,
    [code],
  )).rows;
  // Join codes printed from the Builder, before anyone has used them.
  const printed = (await q.query<{ slug: string; code: string }>(
    `select g.slug, jc.value->>'code' as code from games g join (${LATEST}) l on l.game_id = g.id
     cross join lateral jsonb_array_elements(coalesce(l.hunt->'joinCodes', '[]'::jsonb)) jc(value)
     where ${NORM("jc.value->>'code'")} = $1`, [code],
  )).rows;
  const matches = [...new Map([...teams, ...printed].map((r) => [r.slug, r])).values()];
  if (matches.length === 1) return { slug: matches[0].slug, teamCode: matches[0].code };
  if (matches.length > 1) return null;
  const keyed = (await q.query<{ slug: string; hunt: Hunt }>(
    `select g.slug, l.hunt from games g join (${LATEST}) l on l.game_id = g.id where ${NORM("l.hunt->>'starterKey'")} = $1`,
    [code],
  )).rows.filter((r) => featuresOf(r.hunt).starterKey);
  return keyed.length === 1 ? { slug: keyed[0].slug, starterKey: keyed[0].hunt.starterKey.toUpperCase() } : null;
}

/** Which published game an old-style tag link (/t/<CODE>) belongs to, if only one has that code. */
export async function gameForTag(q: Queryable, text: string): Promise<string | null> {
  const code = normalizeCode(text);
  if (!code) return null;
  const rows = (await q.query<{ slug: string }>(
    `select g.slug from games g join (${LATEST}) l on l.game_id = g.id
     where exists (select 1 from jsonb_array_elements(l.hunt->'stops') s where ${NORM("s->>'code'")} = $1)`,
    [code],
  )).rows;
  return rows.length === 1 ? rows[0].slug : null;
}

/* ---------------- pictures ---------------- */

export const MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
export const MEDIA_MAX_BYTES = 1_500_000;
/** A PDF (a printable the organiser made elsewhere): bigger, but its upload must still fit in one request. */
export const PDF_MAX_BYTES = 5_000_000;

/** Store a picture for a game; returns the URL the hunt refers to it by. */
export async function saveMedia(q: Queryable, game: GameRow, organiserId: string | null, type: unknown, data: unknown, limits = true): Promise<{ url: string; size: number }> {
  return storeMedia(q, { gameId: game.id, organiserId }, type, data, limits);
}

/** Store a picture for a game, or (no game) for an organiser's Workshop. */
export async function storeMedia(q: Queryable, to: { gameId: string | null; organiserId: string | null; orgId?: string | null }, type: unknown, data: unknown, limits = true): Promise<{ url: string; size: number }> {
  if (typeof type !== 'string' || !MEDIA_TYPES.has(type)) throw new ApiError(400, 'Upload a JPEG, PNG or WebP picture, or a PDF.');
  const pdf = type === 'application/pdf';
  const what = pdf ? 'PDF' : 'picture';
  if (typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new ApiError(400, `The ${what} didn’t arrive intact. Try again.`);
  const bytes = Buffer.from(data, 'base64');
  if (!bytes.length) throw new ApiError(400, `That ${what} is empty.`);
  const max = pdf ? PDF_MAX_BYTES : MEDIA_MAX_BYTES;
  if (bytes.length > max) throw new ApiError(400, `That ${what} is too big (${Math.round(bytes.length / 1000)} KB; the most is ${max / 1000} KB).`);
  const sniffed = sniffImage(bytes);
  if (sniffed !== type) throw new ApiError(400, `That file isn’t the ${pdf ? 'PDF' : 'picture type'} it says it is.`);
  if (limits) await roomForUpload(q, to, bytes.length);
  const id = `m_${randomUUID()}`;
  // Organisers only until a published version shows it to players (server/pictureAccess.ts).
  await q.query('insert into media (id, game_id, owner_id, content_type, bytes, size, created_by, players, org_id) values ($1, $2, $3, $4, $5, $6, $7, false, $8)', [id, to.gameId, to.gameId ? null : to.organiserId, type, bytes, bytes.length, to.organiserId, to.orgId ?? null]);
  return { url: `/api/media/${id}`, size: bytes.length };
}

export async function media(q: Queryable, id: string): Promise<{ contentType: string; bytes: Uint8Array; players: boolean } | null> {
  if (!/^m_[0-9a-f-]{36}$/.test(id)) return null;
  const r = (await q.query<{ content_type: string; bytes: Uint8Array; players: boolean }>('select p.content_type, p.bytes, p.players from media p left join games g on g.id = p.game_id where p.id = $1 and g.deleted_at is null', [id])).rows[0];
  return r ? { contentType: r.content_type, bytes: r.bytes, players: r.players } : null;
}

const INLINE_PICTURE = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/;

/**
 * Pictures carried inside a hunt as data URLs, stored as the game's uploads instead and referred to
 * by /api/media/… URL, so the hunt stays small: phones and organisers' browsers fetch each picture
 * once rather than in every copy of the hunt (a few big pictures inline fill a browser's storage).
 * A picture that can't be stored (too big, an odd type) is left in place, but one the organisation has no
 * room for stops the save. Returns how many it stored.
 */
function pictureSwapper(q: Queryable, game: Pick<GameRow, 'id' | 'slug' | 'title'>, organiserId: string | null, limits = true) {
  const stored = new Map<string, string>();
  let count = 0;
  const swap = async (v: unknown): Promise<unknown> => {
    if (typeof v === 'string') {
      const m = INLINE_PICTURE.exec(v);
      if (!m) return v;
      if (!stored.has(v)) {
        try {
          stored.set(v, (await saveMedia(q, game as GameRow, organiserId, m[1], m[2], limits)).url);
          count++;
        } catch (e) {
          if (e instanceof LimitError) throw e;
          stored.set(v, v);
        }
      }
      return stored.get(v);
    }
    if (Array.isArray(v)) {
      const out = [];
      for (const x of v) out.push(await swap(x));
      return out;
    }
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) out[k] = await swap(x);
      return out;
    }
    return v;
  };
  return { swap, count: () => count };
}

/** A hunt with its inline pictures stored as the game's uploads (see pictureSwapper). */
export async function storeHuntPictures(q: Queryable, game: Pick<GameRow, 'id' | 'slug' | 'title'>, organiserId: string | null, hunt: Hunt): Promise<{ hunt: Hunt; stored: number }> {
  const json = JSON.stringify(hunt);
  if (!json.includes('data:image/') && !json.includes('data:application/pdf')) return { hunt, stored: 0 };
  const s = pictureSwapper(q, game, organiserId);
  const out = (await s.swap(hunt)) as Hunt;
  return { hunt: out, stored: s.count() };
}

/** A whole device game's hunts (draft and published versions) with their inline pictures stored. Setup photos stay. */
async function storeInlinePictures(q: Queryable, game: GameRow, ownerId: string | null, d: DB): Promise<DB> {
  const s = pictureSwapper(q, game, ownerId);
  const draft = (await s.swap(d.draft)) as Hunt;
  const versions: DB['versions'] = [];
  for (const v of d.versions) versions.push({ ...v, hunt: (await s.swap(v.hunt)) as Hunt });
  return { ...d, draft, versions };
}

/**
 * Every game whose draft or published versions still carry pictures inline (made from a hunt file or
 * an example before pictures were stored on create and save): store them as uploads. A changed draft
 * gets a new saved time, so organisers' browsers fetch the slimmer copy. Run after migrations; safe
 * to run again (a game with nothing inline is left alone).
 */
export async function moveInlinePictures(db: Db, log: (m: string) => void = () => {}): Promise<number> {
  const games = (await db.query<{ id: string; slug: string; title: string; created_by: string | null }>(
    `select g.id, g.slug, g.title, g.created_by from games g
     where exists (select 1 from hunt_drafts d where d.game_id = g.id and d.hunt::text like '%data:image/%')
        or exists (select 1 from hunt_versions v where v.game_id = g.id and v.hunt::text like '%data:image/%')`,
  )).rows;
  let moved = 0;
  for (const g of games) {
    const n = await db.tx(async (q) => {
      let stored = 0;
      const d = (await q.query<{ hunt: Hunt }>('select hunt from hunt_drafts where game_id = $1 for update', [g.id])).rows[0];
      const s = pictureSwapper(q, g, g.created_by, false);
      if (d && JSON.stringify(d.hunt).includes('data:image/')) {
        const hunt = (await s.swap(d.hunt)) as Hunt;
        await q.query('update hunt_drafts set hunt = $2, saved_at = now() where game_id = $1', [g.id, JSON.stringify(hunt)]);
      }
      const versions = (await q.query<{ version: number; hunt: Hunt }>("select version, hunt from hunt_versions where game_id = $1 and hunt::text like '%data:image/%'", [g.id])).rows;
      for (const v of versions) {
        // Same hunt, its pictures now by URL: players and organisers see no difference.
        await q.query('update hunt_versions set hunt = $3 where game_id = $1 and version = $2', [g.id, v.version, JSON.stringify(await s.swap(v.hunt))]);
      }
      stored = s.count();
      return stored;
    });
    if (n) log(`game ${g.slug}: stored ${n} inline picture(s) as uploads`);
    moved += n;
  }
  return moved;
}

/** The real type of an image (or a PDF) from its first bytes. */
function sniffImage(b: Uint8Array): string | null {
  if (String.fromCharCode(...b.slice(0, 5)) === '%PDF-') return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}
