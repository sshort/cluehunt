// Who a request's queries are for. Every organiser route runs its queries through asOrganiser:
// one transaction whose first statements name the signed-in organiser (`cluehunt.organiser_id`) and,
// for an API key, the one organisation it works for (`cluehunt.key_org`). Both are transaction-local,
// gone at commit or rollback, so a pooled connection never carries them into the next request.
//
// The app's own checks (games.ts gameFor, workshop.ts) decide what an organiser may see. With the
// database lock on (phase 3, CLUEHUNT_RLS=on) the transaction also switches to the
// cluehunt_organiser role, which row-level security binds (migration 022): a query the app forgets
// to check still can't reach another organisation's games, teams, events, pictures or Workshop.
// Everything else (players' phones, sign-in, admin lists, migrations) stays on the database login,
// which owns the tables and so isn't bound.
import type { Who } from './access';
import type { Db, Queryable } from './db';

export const ORGANISER_SETTING = 'cluehunt.organiser_id';
export const KEY_ORG_SETTING = 'cluehunt.key_org';
export const ORGANISER_ROLE = 'cluehunt_organiser';

/** Run `fn` in one transaction scoped to this organiser; with `lock`, as the role the database lock binds. */
export function asOrganiser<T>(db: Db, who: string | Who, fn: (q: Queryable) => Promise<T>, lock = false): Promise<T> {
  const w = typeof who === 'string' ? { id: who } : who;
  return db.tx(async (q) => {
    await q.query('select set_config($1, $2, true), set_config($3, $4, true)', [ORGANISER_SETTING, w.id, KEY_ORG_SETTING, w.keyOrg ?? '']);
    if (lock) await q.query(`set local role ${ORGANISER_ROLE}`);
    return fn(q);
  });
}

/**
 * Whether organiser routes use the lock. Wanted (CLUEHUNT_RLS=on) is not enough: this database login
 * needs the role, its grants and the right to switch to it (migrate() sets those up where the login
 * may). Checked on the first organiser request: if the login can't, the app says why and runs without
 * the lock rather than failing every organiser request. A failed connection is asked again next time.
 */
export function lockSwitch(db: Db, wanted: boolean, log: (m: string) => void = console.error): () => Promise<boolean> {
  let known: boolean | null = wanted ? null : false;
  return async () => {
    if (known !== null) return known;
    try {
      await db.tx(async (q) => {
        await q.query(`set local role ${ORGANISER_ROLE}`);
        await q.query('select count(*) from games');
      });
      known = true;
      log('cluehunt: database lock on for organiser routes');
    } catch (err) {
      const code = (err as { code?: string }).code;
      // 42501 insufficient privilege, 22023 / 42704 no such role: this login can't, so stop asking.
      if (code === '42501' || code === '22023' || code === '42704') {
        known = false;
        log(`cluehunt: CLUEHUNT_RLS=on, but this database login can't use the lock, so it stays off: ${(err as Error).message}`);
      } else throw err;
    }
    return known ?? false;
  };
}
