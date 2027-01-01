// A hunt server for trying the app in a simulator: the real server code on a throwaway database,
// with one short hunt already started. Run from the repository root: npx tsx mobile/e2e/server.mts
//   1 QR checkpoint outdoors with hot or cold (POL-08) · 2 switches mini-game (SNK-02) · 3 question (DRW-03, answer 7) · 4 cryptex
import { serve } from '@hono/node-server';
import { createApp } from '../../server/app';
import { addOrganiser } from '../../server/auth';
import { importDeviceGame } from '../../server/games';
import { testDb } from '../../server/testdb';
import { sampleHuntDB } from '../../test/fixtures/sedgeford';

const db = await testDb();
const owner = await addOrganiser(db, 'owner@example.test', 'Owner', 'simulator-only-password');
const d = sampleHuntDB();
for (const h of [d.draft, ...d.versions.map((v) => v.hunt)]) {
  delete h.phases;
  h.stops = ['pool', 'snooker', 'drawing', 'cryptex'].map((id) => h.stops.find((s) => s.id === id)!);
  h.stops[0].hotCold = { enabled: true, unlockMin: 0, radiusM: 30 };
  h.stops[0].gps = { ...h.stops[0].gps!, by: 'manual' };
  h.stops[1].type = 'QR';
}
const game = await db.tx((q) => importDeviceGame(q, d, 'simulator', owner.id));
await db.query(`insert into events (game_id, id, t, kind, session, data) values ($1, 'e2e_wave', $2, 'wave', 'live', '{"n":1}')`, [game.id, Date.now()]);

const app = createApp(db, { publicUrl: 'http://localhost:3000' });
serve({
  port: 3000,
  hostname: '127.0.0.1',
  fetch: async (req) => {
    // What the server has been told, for the test to check.
    if (new URL(req.url).pathname === '/e2e/events') {
      return Response.json((await db.query<{ kind: string; stop_id: string | null }>('select kind, stop_id from events order by seq')).rows.map((e) => `${e.kind}:${e.stop_id ?? ''}`));
    }
    return app.fetch(req);
  },
}, () => console.log('ready'));
