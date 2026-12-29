// Who a request's queries are for. Every organiser route runs its queries through asOrganiser:
// one transaction whose first statement names the signed-in organiser in a transaction-local
// setting (`cluehunt.organiser_id`), gone at commit or rollback, so a pooled connection never
// carries it into the next request.
//
// Today nothing reads the setting: the app's own checks (games.ts gameFor, workshop.ts) decide
// what an organiser may see. It is the first step towards organisations (docs/BUILD_PLAN.md →
// Organisations): a later phase adds the organisation to this scope, and row-level security in
// the database reads it, so a query the app forgets to check still can't cross organisations.
import type { Db, Queryable } from './db';

export const ORGANISER_SETTING = 'cluehunt.organiser_id';

/** Run `fn` in one transaction scoped to this organiser. */
export function asOrganiser<T>(db: Db, organiserId: string, fn: (q: Queryable) => Promise<T>): Promise<T> {
  return db.tx(async (q) => {
    await q.query('select set_config($1, $2, true)', [ORGANISER_SETTING, organiserId]);
    return fn(q);
  });
}
