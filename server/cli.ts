// Admin commands, run in the API image (`node dist-server/cli.js …`) or locally
// with `npm run cli -- …`. All need DATABASE_URL.
//
//   migrate                                apply schema migrations
//   organiser add <email> [name…]          create an organiser (password from CLUEHUNT_PASSWORD, else generated and printed)
//   organiser password <email>             set a new password the same way; signs them out everywhere
//   seed-sample [owner-email]              load the Sedgeford sample as game "sedgeford" (skipped if it exists)
//   grant <slug> <email> <owner|editor|gm|crew>
import { randomBytes } from 'node:crypto';
import { seedDB } from '../src/shared/seed';
import { SAMPLE_SLUG } from '../src/shared/slug';
import { addOrganiser, ROLES, setPassword, type Role } from './auth';
import { pgDb, type Db } from './db';
import { importDeviceGame, setMember } from './games';
import { migrate } from './migrations';

const USAGE = `usage:
  migrate
  organiser add <email> [name]
  organiser password <email>
  seed-sample [owner-email]
  grant <slug> <email> <${ROLES.join('|')}>`;

function password(): { pw: string; generated: boolean } {
  const given = process.env.CLUEHUNT_PASSWORD;
  return given ? { pw: given, generated: false } : { pw: randomBytes(12).toString('base64url'), generated: true };
}

export async function run(db: Db, args: string[], log: (m: string) => void = console.log): Promise<void> {
  const [cmd, sub, ...rest] = args;
  if (cmd === 'migrate') {
    await migrate(db, log);
  } else if (cmd === 'organiser' && sub === 'add' && rest[0]) {
    const { pw, generated } = password();
    const o = await addOrganiser(db, rest[0], rest.slice(1).join(' '), pw);
    log(`added organiser ${o.email}${generated ? `; password: ${pw}` : ''}`);
  } else if (cmd === 'organiser' && sub === 'password' && rest[0]) {
    const { pw, generated } = password();
    if (!(await setPassword(db, rest[0], pw))) throw new Error(`no organiser ${rest[0]}`);
    log(`password changed for ${rest[0]}${generated ? `; password: ${pw}` : ''}`);
  } else if (cmd === 'seed-sample') {
    const exists = (await db.query('select 1 from games where slug = $1', [SAMPLE_SLUG])).rows.length > 0;
    if (exists) return log(`game "${SAMPLE_SLUG}" already exists; nothing to do`);
    const owner = sub ? (await db.query<{ id: string }>('select id from organisers where lower(email) = lower($1)', [sub])).rows[0]?.id : null;
    if (sub && !owner) throw new Error(`no organiser ${sub}`);
    const g = await db.tx((q) => importDeviceGame(q, seedDB(), SAMPLE_SLUG, owner ?? null));
    log(`loaded the Sedgeford sample as /g/${g.slug}${owner ? ` (owner ${sub})` : ''}`);
  } else if (cmd === 'grant' && sub && rest[0] && ROLES.includes(rest[1] as Role)) {
    await db.tx(async (q) => {
      const game = (await q.query<{ id: string; slug: string; title: string }>('select id, slug, title from games where slug = $1', [sub])).rows[0];
      if (!game) throw new Error(`no game ${sub}`);
      await setMember(q, game, rest[0], rest[1] as Role);
    });
    log(`${rest[0]} is now ${rest[1]} of ${sub}`);
  } else {
    throw new Error(USAGE);
  }
}

// Run when executed directly (not when imported by tests).
if (process.argv[1] && /cli\.(ts|js)$/.test(process.argv[1])) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set');
    process.exit(1);
  }
  const db = pgDb(url);
  run(db, process.argv.slice(2))
    .then(() => db.close())
    .catch(async (err) => {
      console.error(err instanceof Error ? err.message : err);
      await db.close();
      process.exit(1);
    });
}
