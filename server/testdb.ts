// Tests run against PGlite: real Postgres, in-process, a fresh database per test file.
// Organiser routes run with the database lock on (row-level security, migration 022), as production
// does with CLUEHUNT_RLS=on, so every API test also checks the lock lets organisers do their work.
process.env.CLUEHUNT_RLS ??= 'on';
import { PGlite } from '@electric-sql/pglite';
import type { Db } from './db';
import { migrate } from './migrations';

export async function testDb(): Promise<Db> {
  const pg = new PGlite();
  const db: Db = {
    query: (sql, params) => pg.query(sql, params) as never,
    exec: async (sql) => void (await pg.exec(sql)),
    tx: (fn) => pg.transaction((t) => fn({ query: (sql, params) => t.query(sql, params) as never, exec: async (sql) => void (await t.exec(sql)) })),
    close: () => pg.close(),
  };
  await migrate(db);
  return db;
}
