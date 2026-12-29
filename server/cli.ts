// Admin commands, run in the API image (`node dist-server/cli.js …`) or locally
// with `npm run cli -- …`. All need DATABASE_URL.
//
//   migrate                                apply schema migrations, then store any pictures
//                                          still carried inside hunts as uploads, and open to
//                                          anyone only the pictures phones are sent
//   organiser add <email> [name…]          bootstrap an organiser and email a one-use password setup link
//   second-step reset <email>              an administrator lost every passkey and recovery code:
//                                          remove them and sign the account out
//   import <hunt-file> <slug> [owner-email] [--publish] [--demo]
//                                          make game <slug> from a hunt file (e.g. hunts/*.hunt.json),
//                                          skipped if it exists; --publish publishes it as version 1;
//                                          --demo marks it a demo game
//   grant <slug> <email> <owner|editor|gm|setup>   (setup is stored as "crew")
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { blankHunt, dbFromPackage } from '../src/shared/games';
import { parseHuntFile } from '../src/shared/io';
import { addOrganiser, createPasswordReset, ROLES, type Role } from './auth';
import { pgDb, type Db } from './db';
import { importDeviceGame, moveInlinePictures, setMember } from './games';
import { migrate } from './migrations';
import { refreshPictureAccess } from './pictureAccess';
import { sendPasswordResetEmail } from './mail';
import { resetSecondStep } from './secondStep';

const USAGE = `usage:
  migrate
  organiser add <email> [name]
  second-step reset <email>
  import <hunt-file> <slug> [owner-email] [--publish] [--demo]
  grant <slug> <email> <owner|editor|gm|setup>`;

export async function run(db: Db, args: string[], log: (m: string) => void = console.log): Promise<void> {
  const [cmd, sub, ...rest] = args;
  if (cmd === 'migrate') {
    await migrate(db, log);
    // Data, not schema: pictures still carried inside hunts become uploads (a no-op once done).
    const n = await moveInlinePictures(db, log);
    if (n) log(`stored ${n} inline picture(s) as uploads`);
    // Which pictures phones load without signing in, by what this image sends them (before it serves).
    await refreshPictureAccess(db, log);
  } else if (cmd === 'organiser' && sub === 'add' && rest[0]) {
    const created = await db.tx(async (q) => {
      const o = await addOrganiser(q, rest[0], rest.slice(1).join(' '), randomBytes(32).toString('base64url'), false, true);
      return { organiser: o, reset: await createPasswordReset(q, o.email) };
    });
    if (!created.reset) throw new Error('Could not create a password setup link.');
    const base = process.env.CLUEHUNT_PUBLIC_URL ?? 'https://hunt.shortcentral.com';
    const link = new URL(`/account/reset?token=${encodeURIComponent(created.reset.token)}`, base).toString();
    await sendPasswordResetEmail(created.organiser.email, link);
    log(`added organiser ${created.organiser.email}; password setup email sent`);
  } else if (cmd === 'second-step' && sub === 'reset' && rest[0]) {
    if (!(await db.tx((q) => resetSecondStep(q, rest[0])))) throw new Error(`no organiser ${rest[0]}`);
    log(`${rest[0]} has no passkeys or recovery codes now, and is signed out. They can sign in with their password and add a passkey.`);
  } else if (cmd === 'import' && sub && rest[0] && !rest[0].startsWith('--')) {
    const slug = rest[0];
    const exists = (await db.query('select 1 from games where slug = $1', [slug])).rows.length > 0;
    if (exists) return log(`game "${slug}" already exists; nothing to do`);
    const email = rest[1] && !rest[1].startsWith('--') ? rest[1] : undefined;
    const owner = email ? (await db.query<{ id: string }>('select id from organisers where lower(email) = lower($1)', [email])).rows[0]?.id : null;
    if (email && !owner) throw new Error(`no organiser ${email}`);
    const demo = rest.includes('--demo');
    const file = parseHuntFile(await readFile(sub, 'utf8'), blankHunt(''));
    if (!file.ok) throw new Error(`${sub}: ${file.error}`);
    for (const w of file.warnings) log(`warning: ${w}`);
    const d = dbFromPackage(file);
    if (rest.includes('--publish')) d.versions = [{ version: 1, publishedAt: d.draftSavedAt, hunt: structuredClone(d.draft) }];
    const g = await db.tx(async (q) => {
      const made = await importDeviceGame(q, d, slug, owner ?? null);
      if (demo) await q.query('update games set demo = true where id = $1', [made.id]);
      return made;
    });
    log(`imported “${file.hunt.title}” (${file.hunt.stops.length} checkpoints) as${demo ? ' demo game' : ''} /g/${g.slug}${d.versions.length ? ', published' : ', not published yet'}${owner ? ` (owner ${email})` : ''}`);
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
