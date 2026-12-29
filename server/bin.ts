// The bin (organisations phase 5a): deleted games, kept 30 days. Whoever owned a game, or runs its
// organisation, can put it back as it was, or delete it for good; after 30 days it goes by itself.
import { ANY_ROLE_SQL, type Who } from './access';
import type { Db, Queryable } from './db';
import { ApiError } from './games';
import { isRunning, roomForGame } from './limits';
import { mustBeOpen } from './orgClose';

export const BIN_DAYS = 30;
export interface BinnedGame { id: string; slug: string; title: string; org: string; deletedAt: string; deletedBy: string; goesAt: string }

const MINE = `g.deleted_at > now() - interval '${BIN_DAYS} days' and (${ANY_ROLE_SQL}) = 'owner'`;

/** Newest first. */
export async function binnedGames(q: Queryable, who: Who): Promise<BinnedGame[]> {
  const rows = (await q.query<{ id: string; slug: string; title: string; org: string; deleted_at: string; deleted_by: string | null }>(
    `select g.id, g.slug, g.title, o.name as org, g.deleted_at, g.deleted_by from games g join orgs o on o.id = g.org_id where ${MINE} order by g.deleted_at desc`,
    [who.id, who.keyOrg ?? null])).rows;
  return rows.map((r) => {
    const at = new Date(r.deleted_at);
    return { id: r.id, slug: r.slug, title: r.title, org: r.org, deletedAt: at.toISOString(), deletedBy: r.deleted_by ?? '', goesAt: new Date(at.getTime() + BIN_DAYS * 86_400_000).toISOString() };
  });
}

export async function binnedGame(q: Queryable, id: string, who: Who): Promise<{ id: string; slug: string; title: string }> {
  const g = (await q.query<{ id: string; slug: string; title: string }>(`select g.id, g.slug, g.title from games g where g.id = $3 and ${MINE} for update of g`, [who.id, who.keyOrg ?? null, id])).rows[0];
  if (!g) throw new ApiError(404, 'That game isn’t in the bin any more.');
  return g;
}

/** Put it back as it was: same link, codes, teams and progress. */
export async function restoreGame(q: Queryable, id: string, who: Who) {
  const g = await binnedGame(q, id, who);
  const org = (await q.query<{ org_id: string }>('select org_id from games where id = $1', [g.id])).rows[0].org_id;
  if (await isRunning(q, g.id)) await mustBeOpen(q, org);
  else await roomForGame(q, org, null);
  await q.query('update games set deleted_at = null, deleted_by = null where id = $1', [g.id]);
  return g;
}

/** For good: everything under it goes too (every table cascades from games), and its link is free. */
export async function purgeGame(q: Queryable, id: string, who: Who, confirm: string) {
  const g = await binnedGame(q, id, who);
  if (confirm !== g.slug) throw new ApiError(400, `Type the game’s link (${g.slug}) to delete it for good.`);
  await q.query('delete from games where id = $1', [g.id]);
  return g;
}

/** Games whose 30 days are up; those of an organisation being deleted go with it (orgClose.ts). Run by the API when it starts and twice a day (main.ts). */
export async function emptyBin(db: Db): Promise<number> {
  return (await db.query(`delete from games where deleted_at <= now() - interval '${BIN_DAYS} days' and org_id not in (select id from orgs where closing_at is not null) returning id`)).rows.length;
}
