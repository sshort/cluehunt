// API entry point: `node dist-server/main.js` (DATABASE_URL, PORT, CLUEHUNT_PUBLIC_URL).
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { pgDb } from './db';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const db = pgDb(url);
const app = createApp(db, { publicUrl: process.env.CLUEHUNT_PUBLIC_URL });
const port = Number(process.env.PORT ?? 3000);
const server = serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => console.log(`cluehunt api listening on :${port}`));

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    server.close(() => db.close().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
