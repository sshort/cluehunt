// A hunt server for trying the app in a simulator: the real server code on a throwaway database,
// with one short hunt already started. Run from the repository root: npx tsx mobile/e2e/server.mts
// Key LOVE:
//   1 QR checkpoint outdoors with hot or cold (POL-08) · 2 switches mini-game (SNK-02) · 3 question (DRW-03, answer 7) · 4 cryptex
// Key GAME: every mini-game, one after another. /e2e/unlock?stop=<kind> moves past one as the Games Master would.
import { readFileSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { createApp } from '../../server/app';
import { addOrganiser } from '../../server/auth';
import { importDeviceGame } from '../../server/games';
import { testDb } from '../../server/testdb';
import { CHALLENGE_KINDS, defaultChallenge } from '../../src/shared/challenges';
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
const g = sampleHuntDB();
for (const h of [g.draft, ...g.versions.map((v) => v.hunt)]) {
  delete h.phases;
  h.title = 'Every mini-game';
  h.starterKey = 'GAME';
  const plain = h.stops.find((s) => s.id === 'snooker')!;
  const last = h.stops.find((s) => s.id === 'cryptex')!;
  h.stops = [...CHALLENGE_KINDS.map(({ kind }, i) => ({
    ...plain, id: kind, name: kind, code: `GAM-${i + 10}`, type: 'Mini-game' as const, clue: `Try ${kind}`, answer: undefined,
    challenge: {
      ...defaultChallenge(kind),
      ...(kind === 'button' ? { holdSec: 1 } : kind === 'shake' ? { shakes: 4 }
        // A real picture, which the app has to fetch and keep.
        : kind === 'jigsaw' ? { image: `data:image/png;base64,${readFileSync(new URL('../assets/icon.png', import.meta.url)).toString('base64')}` } : {}),
    },
  })), last];
}
const start = async (from: typeof d, slug: string) => {
  const game = await db.tx((q) => importDeviceGame(q, from, slug, owner.id));
  await db.query(`insert into events (game_id, id, t, kind, session, data) values ($1, $3, $2, 'wave', 'live', '{"n":1}')`, [game.id, Date.now(), `e2e_wave_${slug}`]);
  return game;
};
await start(d, 'simulator');
const games = await start(g, 'every-game');

const app = createApp(db, { publicUrl: 'http://localhost:3000' });
serve({
  port: 3000,
  hostname: '127.0.0.1',
  fetch: async (req) => {
    // What the server has been told, for the test to check.
    if (new URL(req.url).pathname === '/e2e/events') {
      return Response.json((await db.query<{ kind: string; stop_id: string | null }>('select kind, stop_id from events order by seq')).rows.map((e) => `${e.kind}:${e.stop_id ?? ''}`));
    }
    const url = new URL(req.url);
    if (url.pathname === '/e2e/unlock') {
      const team = (await db.query<{ team_id: string }>(`select team_id from events where game_id = $1 and kind = 'join' order by seq desc limit 1`, [games.id])).rows[0].team_id;
      const stop = url.searchParams.get('stop');
      await db.query(`insert into events (game_id, id, t, kind, session, team_id, stop_id, data) values ($1, $2, $3, 'gm_unlock', 'live', $4, $5, '{}')`, [games.id, `e2e_${stop}`, Date.now(), team, stop]);
      return new Response('ok');
    }
    return app.fetch(req);
  },
}, () => console.log('ready'));
