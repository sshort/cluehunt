// Pictures and PDFs nothing uses any more: replaced in a hunt, or uploaded and never kept. They count towards
// an organisation's storage, so they go once nothing has used them for 30 days in a row. Run by the API when
// it starts and twice a day (main.ts).
//
// "Used" means its id is anywhere in the database: every text and JSON column of every table is searched,
// so a new place to put a picture is covered without a change here. Published versions are kept for ever,
// so a picture players have ever been shown never goes.
import type { Db } from './db';

export const UNUSED_DAYS = 30;
const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

export async function clearUnusedPictures(db: Db): Promise<number> {
  return db.tx(async (q) => {
    const columns = (await q.query<{ t: string; c: string }>(
      `select c.table_name as t, c.column_name as c from information_schema.columns c join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
       where c.table_schema = current_schema() and t.table_type = 'BASE TABLE' and c.table_name <> 'media' and c.data_type in ('jsonb', 'json', 'text', 'character varying', 'ARRAY')`)).rows;
    // Without the hunts themselves the search can't be trusted: every picture would look unused.
    if (!columns.some((x) => x.t === 'hunt_drafts' && x.c === 'hunt') || !columns.some((x) => x.t === 'hunt_versions' && x.c === 'hunt')) throw new Error('could not read the hunts');
    const used = new Set<string>();
    for (const { t, c } of columns) {
      for (const r of (await q.query<{ id: string }>(`select distinct (regexp_matches(${quote(c)}::text, 'm_[0-9a-f-]{36}', 'g'))[1] as id from ${quote(t)}`)).rows) used.add(r.id);
    }
    const ids = [...used];
    await q.query('update media set unused_since = null where unused_since is not null and id = any($1)', [ids]);
    await q.query('update media set unused_since = now() where unused_since is null and not (id = any($1))', [ids]);
    return (await q.query(`delete from media where unused_since < now() - interval '${UNUSED_DAYS} days' and not (id = any($1)) returning id`, [ids])).rows.length;
  });
}
