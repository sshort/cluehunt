// Support visits (organisations phase 5c): the only way a site administrator sees inside a hunt that
// isn't theirs. It needs a typed reason, lasts an hour, only reads, and shows in the organisation's own
// activity log. Reading is its own route: a visit gives no role on the game, so nothing that edits or
// runs one (games.ts gameFor, the database lock) knows about it.
//
// Off unless CLUEHUNT_SUPPORT_VISITS=on, and only for an administrator who confirmed their second
// sign-in step (secondStep.ts).
import { randomUUID } from 'node:crypto';
import type { SupportVisit } from '../src/shared/supportVisit';
import type { Hunt } from '../src/shared/types';
import { act } from './activity';
import type { Organiser } from './auth';
import type { Queryable } from './db';
import { ApiError } from './games';
import { runLog } from './runLog';

export const VISIT_MINUTES = 60;

const OPEN = 'v.ended_at is null and v.until > now()';

/** Start one, ending any still open on the same game. */
export async function startVisit(q: Queryable, by: Organiser, gameId: string, rawReason: string): Promise<{ until: string }> {
  const reason = rawReason.replace(/\s+/g, ' ').trim();
  if (reason.length < 10 || reason.length > 300) throw new ApiError(400, 'Say why you need to open this hunt, in 10 to 300 characters. Its organisation will see it.');
  const g = (await q.query<{ id: string; title: string }>('select id, title from games where id = $1 and deleted_at is null for update', [gameId])).rows[0];
  if (!g) throw new ApiError(404, 'No such game.');
  await q.query('update support_visits v set ended_at = now() where v.game_id = $1 and v.organiser_id = $2 and v.ended_at is null', [g.id, by.id]);
  const until = (await q.query<{ until: string }>(
    `insert into support_visits (id, game_id, organiser_id, reason, until) values ($1, $2, $3, $4, now() + interval '${VISIT_MINUTES} minutes') returning until`,
    [`visit_${randomUUID()}`, g.id, by.id, reason])).rows[0].until;
  await act(q, by, 'visit', { game: g }, reason);
  return { until: new Date(until).toISOString() };
}

export async function endVisit(q: Queryable, by: Organiser, gameId: string): Promise<void> {
  const v = (await q.query<{ title: string }>(`update support_visits v set ended_at = now() from games g where g.id = v.game_id and v.game_id = $1 and v.organiser_id = $2 and ${OPEN} returning g.title`, [gameId, by.id])).rows[0];
  if (v) await act(q, by, 'visit_end', { game: { id: gameId, title: v.title } });
}

/** The hunt as saved and as published, and its diagnostic log without players' names. */
export async function readVisit(q: Queryable, by: Organiser, gameId: string): Promise<SupportVisit> {
  const v = (await q.query<{ id: string; slug: string; title: string; org: string; reason: string; until: string; hunt: Hunt }>(
    `select g.id, g.slug, g.title, o.name as org, v.reason, v.until, d.hunt from support_visits v
     join games g on g.id = v.game_id and g.deleted_at is null join orgs o on o.id = g.org_id join hunt_drafts d on d.game_id = g.id
     where v.game_id = $1 and v.organiser_id = $2 and ${OPEN} order by v.until desc limit 1`, [gameId, by.id])).rows[0];
  if (!v) throw new ApiError(404, 'No support visit is open on this game.');
  const p = (await q.query<{ version: number; hunt: Hunt }>('select version, hunt from hunt_versions where game_id = $1 order by version desc limit 1', [gameId])).rows[0];
  const { log } = await runLog(q, gameId);
  return {
    slug: v.slug, title: v.title, org: v.org, reason: v.reason, until: new Date(v.until).toISOString(), draft: v.hunt,
    published: p ? { version: p.version, hunt: p.hunt } : null,
    log: log.map((e) => (e.data.player === undefined ? e : { ...e, data: { ...e.data, player: 'A player' } })),
  };
}

/** Is this one of the pictures in a hunt they're visiting? */
export async function visitorMaySee(q: Queryable, mediaId: string, organiserId: string): Promise<boolean> {
  return (await q.query(
    `select 1 from support_visits v join organisers o on o.id = v.organiser_id and o.is_site_admin and o.suspended_at is null
     join games g on g.id = v.game_id and g.deleted_at is null join hunt_drafts d on d.game_id = g.id
     where v.organiser_id = $2 and ${OPEN}
       and (exists (select 1 from media p where p.id = $1 and p.game_id = g.id) or strpos(d.hunt::text, '/api/media/' || $1) > 0) limit 1`,
    [mediaId, organiserId])).rows.length > 0;
}
