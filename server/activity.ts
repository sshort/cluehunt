// The activity log (organisations phase 4b): who did what, to which game, and when. An organisation's
// admins read theirs; site administrators read every one, with account changes, which belong to no
// organisation. It never holds answers, passwords, messages or players' names. Entries are kept 12
// months, and nothing in the app changes one: the database lock lets organiser routes only add.
import type { ActivityEntry, ActivityKind } from '../src/shared/activity';
import type { Organiser } from './auth';
import type { Queryable } from './db';

const PAGE = 100;

/** Where it happened: a game (and so its organisation), an organisation, or neither (accounts). */
export type Where = { game: { id: string; title: string } } | { orgId: string } | null;

export async function act(q: Queryable, by: Pick<Organiser, 'id' | 'name' | 'email'>, kind: ActivityKind, where: Where, detail = ''): Promise<void> {
  const game = where && 'game' in where ? where.game : null;
  await q.query(
    `insert into activity (org_id, game_title, actor_id, actor_name, kind, detail)
     values (coalesce($1, (select org_id from games where id = $2)), $3, $4, $5, $6, $7)`,
    [where && 'orgId' in where ? where.orgId : null, game?.id ?? null, game?.title ?? null, by.id, (by.name || by.email).slice(0, 200), kind, detail.slice(0, 300)]);
}

/** Newest first, a page at a time. `orgId` null: everything, for site administrators. */
export async function readActivity(q: Queryable, orgId: string | null, before?: number): Promise<{ entries: ActivityEntry[]; more: boolean }> {
  await q.query("delete from activity where at < now() - interval '12 months'");
  const rows = (await q.query<{ id: string; at: string; org: string | null; game: string | null; by: string; kind: ActivityKind; detail: string }>(
    `select a.id, a.at, o.name as org, a.game_title as game, a.actor_name as by, a.kind, a.detail from activity a left join orgs o on o.id = a.org_id
     where ($1::text is null or a.org_id = $1) and ($2::bigint is null or a.id < $2) order by a.id desc limit ${PAGE + 1}`, [orgId, before ?? null])).rows;
  return { entries: rows.slice(0, PAGE).map((r) => ({ ...r, id: Number(r.id), at: new Date(r.at).toISOString() })), more: rows.length > PAGE };
}
