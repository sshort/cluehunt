// Deleting a whole organisation (organisations phase 5g). Its admin asks; a site administrator does it,
// after typing its name. Its games go to the bin at once, and for 30 days it can be kept after all,
// just as it was. Then the organisation and everything in it goes for good. People's accounts stay:
// they are theirs, and may be used in other organisations.
import { act } from './activity';
import type { Organiser } from './auth';
import { BIN_DAYS } from './bin';
import type { Db, Queryable } from './db';
import { ApiError, runSummaries } from './games';
import { manage } from './orgs';

/** Where new accounts go (migration 021), so it has to exist. */
export const DEFAULT_ORG = 'org_default';

export interface Closing { askedAt: string | null; askedBy: string | null; goesAt: string | null; permanent: boolean }
interface Row { id: string; name: string; asked: string | null; asked_by: string | null; closing: string | null }
const read = async (q: Queryable, id: string, lock = false) => (await q.query<Row>(`select id, name, delete_asked_at as asked, delete_asked_by as asked_by, closing_at as closing from orgs where id = $1${lock ? ' for update' : ''}`, [id])).rows[0];
const goes = (closing: string) => new Date(new Date(closing).getTime() + BIN_DAYS * 86_400_000).toISOString();

export async function closingOf(q: Queryable, id: string): Promise<Closing> {
  const o = await read(q, id);
  return { askedAt: o?.asked ? new Date(o.asked).toISOString() : null, askedBy: o?.asked_by ?? null, goesAt: o?.closing ? goes(o.closing) : null, permanent: id === DEFAULT_ORG };
}

const typed = (o: Row, confirm: string) => {
  if (o.id === DEFAULT_ORG) throw new ApiError(400, `${o.name} is where new accounts go, so it can’t be deleted.`);
  if (confirm.trim() !== o.name) throw new ApiError(400, `Type the organisation’s name (${o.name}) to confirm.`);
};

/** Its admin asks, or takes it back. Asking changes nothing else. Gives the organisation's name when it's newly asked for. */
export async function askToDelete(q: Queryable, id: string, by: Organiser, confirm: string | null): Promise<string | null> {
  if ((await manage(q, id, by)).role !== 'admin') throw new ApiError(403, 'Only the organisation’s own admins can ask for it to be deleted.');
  const o = await read(q, id);
  if (o.closing) throw new ApiError(409, 'It’s already being deleted. Ask the site administrator to keep it.');
  if (confirm === null) {
    if (!o.asked) return null;
    await q.query('update orgs set delete_asked_at = null, delete_asked_by = null where id = $1', [id]);
    await act(q, by, 'org_change', { orgId: id }, 'took back the request to delete the organisation');
    return null;
  }
  typed(o, confirm);
  if (o.asked) return null;
  await q.query('update orgs set delete_asked_at = now(), delete_asked_by = $2 where id = $1', [id, by.name || by.email]);
  await act(q, by, 'org_change', { orgId: id }, 'asked for the organisation to be deleted');
  return o.name;
}

/** A site administrator starts it. Not while one of its hunts is being played. */
export async function closeOrg(q: Queryable, id: string, by: Organiser, confirm: string): Promise<void> {
  const o = await read(q, id, true);
  if (!o) throw new ApiError(404, 'No such organisation.');
  typed(o, confirm);
  if (o.closing) throw new ApiError(409, 'It’s already being deleted.');
  const games = (await q.query<{ id: string; title: string }>('select id, title from games where org_id = $1 and deleted_at is null order by title for update', [id])).rows;
  const runs = await runSummaries(q, games.map((g) => g.id));
  const live = games.filter((g) => ['live', 'paused'].includes(runs.get(g.id)!.status));
  if (live.length) throw new ApiError(409, `${live.map((g) => `“${g.title}”`).join(', ')} ${live.length === 1 ? 'is' : 'are'} running. End ${live.length === 1 ? 'it' : 'them'} first.`);
  await q.query('update orgs set closing_at = now() where id = $1', [id]);
  await q.query('update games set deleted_at = (select closing_at from orgs where id = $1), deleted_by = $2 where org_id = $1 and deleted_at is null', [id, 'the site administrator, with its organisation']);
  await act(q, by, 'org_change', { orgId: id }, `started deleting the organisation: it goes for good in ${BIN_DAYS} days`);
}

/** Keep it after all: the games that went to the bin with it come back, and no others. */
export async function keepOrg(q: Queryable, id: string, by: Organiser): Promise<void> {
  const o = await read(q, id, true);
  if (!o) throw new ApiError(404, 'No such organisation.');
  if (!o.closing) throw new ApiError(409, 'It isn’t being deleted.');
  await q.query('update games set deleted_at = null, deleted_by = null where org_id = $1 and deleted_at = (select closing_at from orgs where id = $1)', [id]);
  await q.query('update orgs set closing_at = null, delete_asked_at = null, delete_asked_by = null where id = $1', [id]);
  await act(q, by, 'org_change', { orgId: id }, 'kept the organisation after all');
}

/** Nothing is added to an organisation being deleted, or comes back to it a game at a time. */
export async function mustBeOpen(q: Queryable, id: string): Promise<void> {
  const o = await read(q, id);
  if (o?.closing) throw new ApiError(409, `${o.name} is being deleted, so nothing can be added to it.`);
}

/** The organisations whose 30 days are up. Run by the API when it starts and twice a day (main.ts), before the bin is emptied. */
export async function removeClosedOrgs(db: Db): Promise<string[]> {
  const due = `closing_at <= now() - interval '${BIN_DAYS} days'`;
  const gone: string[] = [];
  for (const { id } of (await db.query<{ id: string }>(`select id from orgs where ${due}`)).rows) {
    const name = await db.tx(async (q) => {
      const o = (await q.query<{ name: string }>(`select name from orgs where id = $1 and ${due} for update`, [id])).rows[0];
      if (!o) return null; // kept a moment ago
      // A puzzle copied into another organisation's hunt or Workshop still uses the picture here: hand it over.
      const uses = (from: string, game: string, owner: string, org: string) => `select (regexp_matches(${from}::text, '/api/media/(m_[0-9a-f-]{36})', 'g'))[1] as media, ${game} as game, ${owner} as owner, ${org} as org`;
      await q.query(
        `update media m set game_id = u.game, owner_id = u.owner, org_id = u.org from (
           select distinct on (media) media, game, owner, org from (
             ${uses('d.hunt', 'g.id', 'null::text', 'g.org_id')} from hunt_drafts d join games g on g.id = d.game_id where g.org_id <> $1
             union all ${uses('v.hunt', 'g.id', 'null::text', 'g.org_id')} from hunt_versions v join games g on g.id = v.game_id where g.org_id <> $1
             union all ${uses('w.puzzle', 'null::text', 'w.owner_id', 'w.org_id')} from workshop_puzzles w where w.org_id <> $1
           ) x order by media, game nulls last
         ) u where m.id = u.media and m.org_id = $1`, [id]);
      await q.query('delete from games where org_id = $1', [id]);
      for (const t of ['workshop_puzzles', 'api_keys', 'media']) await q.query(`delete from ${t} where org_id = $1`, [id]);
      await q.query('delete from orgs where id = $1', [id]); // and its people, invites and activity
      await q.query("insert into activity (actor_name, kind, detail) values ('Cluehunt', 'org_change', $1)", [`deleted the organisation “${o.name}” for good`]);
      return o.name;
    });
    if (name) gone.push(name);
  }
  return gone;
}
