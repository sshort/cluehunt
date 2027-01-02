// API entry point: `node dist-server/main.js` (DATABASE_URL, PORT, CLUEHUNT_PUBLIC_URL).
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { emptyBin } from './bin';
import { pgDb } from './db';
import { clearDemo, ensureDemo } from './demo';
import { removeClosedOrgs } from './orgClose';
import { clearOldReports } from './reports';
import { clearUnusedPictures } from './unusedPictures';
import { eraseOld } from './young';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const db = pgDb(url);
const app = createApp(db, { publicUrl: process.env.CLUEHUNT_PUBLIC_URL });
const port = Number(process.env.PORT ?? 3000);
const server = serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => console.log(`cluehunt api listening on :${port}`));

// Organisations and games deleted over 30 days ago go for good.
const tidy = () => removeClosedOrgs(db).then((names) => { if (names.length) console.log(`cluehunt: ${names.length} organisation(s) deleted for good`); }, (err) => console.error('cluehunt: could not delete closed organisations', err)).then(() => emptyBin(db)).then((n) => { if (n) console.log(`cluehunt: ${n} game(s) left the bin`); }, (err) => console.error('cluehunt: could not empty the bin', err)).then(() => eraseOld(db)).then((n) => { if (n) console.log(`cluehunt: ${n} team(s) and saved results without names now`); }, (err) => console.error('cluehunt: could not erase old names', err)).then(() => clearUnusedPictures(db)).then((n) => { if (n) console.log(`cluehunt: ${n} unused picture(s) deleted`); }, (err) => console.error('cluehunt: could not clear unused pictures', err))
  .then(() => clearOldReports(db)).then((n) => { if (n) console.log(`cluehunt: ${n} old report(s) deleted`); }, (err) => console.error('cluehunt: could not delete old reports', err))
  .then(() => ensureDemo(db)).then(() => clearDemo(db)).then((n) => { if (n) console.log(`cluehunt: ${n} player(s) left the demo`); }, (err) => console.error('cluehunt: could not look after the demo hunt', err));
void tidy();
setInterval(() => void tidy(), 12 * 60 * 60_000).unref();

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    server.close(() => db.close().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
