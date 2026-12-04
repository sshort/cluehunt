// Admin commands, run in the API image (`node dist-server/cli.js …`) or locally
// with `npm run cli -- …`. All need DATABASE_URL.
//
//   migrate                                apply schema migrations
//   organiser add <email> [name…]          bootstrap an organiser and email a one-use password setup link
//   seed-sample [owner-email] [--demo]     load the Sedgeford example hunt as game "sedgeford" (skipped if it exists);
//                                          --demo adds made-up teams and progress and marks it a demo game
//   grant <slug> <email> <owner|editor|gm|setup>   (setup is stored as "crew")
import { randomBytes } from 'node:crypto';
import { sampleHuntDB, seedDB } from '../src/shared/seed';
import { SAMPLE_SLUG } from '../src/shared/slug';
import { addOrganiser, createPasswordReset, ROLES, type Role } from './auth';
import { pgDb, type Db } from './db';
import { importDeviceGame, setMember } from './games';
import { migrate } from './migrations';
import { sendPasswordResetEmail } from './mail';

const USAGE = `usage:
  migrate
  organiser add <email> [name]
  seed-sample [owner-email] [--demo]
  grant <slug> <email> <owner|editor|gm|setup>`;

export async function run(db: Db, args: string[], log: (m: string) => void = console.log): Promise<void> {
  const [cmd, sub, ...rest] = args;
  if (cmd === 'migrate') {
    await migrate(db, log);
  } else if (cmd === 'organiser' && sub === 'add' && rest[0]) {
    const created = await db.tx(async (q) => {
      const o = await addOrganiser(q, rest[0], rest.slice(1).join(' '), randomBytes(32).toString('base64url'));
      return { organiser: o, reset: await createPasswordReset(q, o.email) };
    });
    if (!created.reset) throw new Error('Could not create a password setup link.');
    const base = process.env.CLUEHUNT_PUBLIC_URL ?? 'https://hunt.shortcentral.com';
    const link = new URL(`/account/reset?token=${encodeURIComponent(created.reset.token)}`, base).toString();
    await sendPasswordResetEmail(created.organiser.email, link);
    log(`added organiser ${created.organiser.email}; password setup email sent`);
  } else if (cmd === 'seed-sample') {
    const exists = (await db.query('select 1 from games where slug = $1', [SAMPLE_SLUG])).rows.length > 0;
    if (exists) return log(`game "${SAMPLE_SLUG}" already exists; nothing to do`);
    const email = sub && !sub.startsWith('--') ? sub : undefined;
    const owner = email ? (await db.query<{ id: string }>('select id from organisers where lower(email) = lower($1)', [email])).rows[0]?.id : null;
    if (email && !owner) throw new Error(`no organiser ${email}`);
    const demo = sub === '--demo' || rest.includes('--demo');
    const g = await db.tx(async (q) => {
      // By default the example hunt only: no made-up teams or progress in a game phones join.
      const made = await importDeviceGame(q, demo ? seedDB() : sampleHuntDB(), SAMPLE_SLUG, owner ?? null);
      if (demo) await q.query('update games set demo = true where id = $1', [made.id]);
      return made;
    });
    log(`loaded the Sedgeford example hunt${demo ? ' with made-up teams, as demo game' : ' as'} /g/${g.slug}${owner ? ` (owner ${email})` : ''}`);
  } else if (cmd === 'grant' && rest[1] === 'setup') {
    return run(db, ['grant', sub, rest[0], 'crew'], log); // the setup role is stored as "crew"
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
