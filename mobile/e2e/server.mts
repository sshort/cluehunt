// A hunt server for trying the app in a simulator: the real server code on a throwaway database,
// with one short hunt already started. Run from the repository root: npx tsx mobile/e2e/server.mts
// Key LOVE:
//   1 QR checkpoint outdoors with hot or cold (POL-08) · 2 switches mini-game (SNK-02) · 3 question (DRW-03, answer 7) · 4 cryptex
// Key GAME: every mini-game, one after another. /e2e/unlock?stop=<kind> moves past one as the Games Master would.
// Key LOOK: 1 a Sight (the tower) · 2 a Photo (the boat, with the maze as a wrong one) · 3 cryptex. /e2e/frame is what the
//   simulator's pretend camera sees. It also has the radar (the tower is 150 m north of where run.sh stands), a venue plan, and a
//   time limit that ran out long ago, and /e2e/look?at=tower (or held:boat) points it at something.
import { readFileSync } from 'node:fs';
import { describe } from '../../src/shared/photomatch';
import { draw, FRAME, held, type SceneName } from './scenes';
import { serve } from '@hono/node-server';
import { createApp } from '../../server/app';
import { addOrganiser } from '../../server/auth';
import { ensureDemo } from '../../server/demo';
import { importDeviceGame } from '../../server/games';
import { testDb } from '../../server/testdb';
import { CHALLENGE_KINDS, defaultChallenge } from '../../src/shared/challenges';
import { sampleHuntDB } from '../../test/fixtures/sedgeford';

const db = await testDb();
const owner = await addOrganiser(db, 'owner@example.test', 'Owner', 'simulator-only-password');
const d = sampleHuntDB();
for (const h of [d.draft, ...d.versions.map((v) => v.hunt)]) {
  delete h.phases;
  h.hotColdView = 'meter';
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
// The Sights' fingerprints were made by the website's own engine in a browser, from the pixels scenes.ts draws:
// the app recognising them shows that the two agree.
const prints = JSON.parse(readFileSync(new URL('./scenes.json', import.meta.url), 'utf8')) as Record<SceneName, string[]>;
const photo = (name: SceneName) => ({ sig: describe({ data: draw(name, 400, 400), width: 400, height: 400 }), aspect: 1, thumb: '', label: name });
const l = sampleHuntDB();
for (const h of [l.draft, ...l.versions.map((v) => v.hunt)]) {
  delete h.phases;
  h.title = 'Look around';
  h.starterKey = 'LOOK';
  h.hotColdView = 'radar';
  h.timeLimitMin = 1;
  h.playerPlan = true;
  h.sitePlan = `data:image/png;base64,${readFileSync(new URL('../assets/icon.png', import.meta.url)).toString('base64')}`;
  h.planRooms = [{ name: 'Great Hall', x: 50, y: 35 }];
  const pool = h.stops.find((s) => s.id === 'pool')!;
  const plain = { ...h.stops.find((s) => s.id === 'snooker')!, challenge: undefined, answer: undefined, gps: undefined };
  // An estimate will do for the radar, and doesn't keep the camera shut until the player is near, as a measured place would.
  h.stops = [
    { ...plain, id: 'sight', name: 'The tower', code: 'TWR-10', type: 'Sight', hotCold: { enabled: true, unlockMin: 0, radiusM: 30 }, gps: { ...pool.gps!, lat: 52.9112, lng: 0.553637, acc: 5, by: 'estimate' }, clue: 'Find the tower', sight: { refs: [{ emb: prints.tower[0], zoom: prints.tower.slice(1) }], showGhost: false, threshold: 0.6, radiusM: 25 } },
    { ...plain, id: 'photo', name: 'The boat', code: 'BOT-11', type: 'Photo', clue: 'Find the boat', photo: { target: photo('boat'), decoys: [photo('maze')], strictness: 'normal' } },
    h.stops.find((s) => s.id === 'cryptex')!,
  ];
}
const start = async (from: typeof d, slug: string) => {
  const game = await db.tx((q) => importDeviceGame(q, from, slug, owner.id));
  await db.query(`insert into events (game_id, id, t, kind, session, data) values ($1, $3, $2, 'wave', 'live', '{"n":1}')`, [game.id, Date.now(), `e2e_wave_${slug}`]);
  return game;
};
await start(d, 'simulator');
const games = await start(g, 'every-game');
await start(l, 'look-around');
await ensureDemo(db);
let frame = draw('maze', FRAME.width, FRAME.height);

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
    if (url.pathname === '/e2e/frame') return new Response(Buffer.from(frame));
    if (url.pathname === '/e2e/look') {
      const [name, how] = url.searchParams.get('at')!.split(':').reverse() as [SceneName, string?];
      frame = how === 'held' ? held(name) : draw(name, FRAME.width, FRAME.height);
      return new Response('ok');
    }
    if (url.pathname === '/e2e/unlock') {
      const team = (await db.query<{ team_id: string }>(`select team_id from events where game_id = $1 and kind = 'join' order by seq desc limit 1`, [games.id])).rows[0].team_id;
      const stop = url.searchParams.get('stop');
      await db.query(`insert into events (game_id, id, t, kind, session, team_id, stop_id, data) values ($1, $2, $3, 'gm_unlock', 'live', $4, $5, '{}')`, [games.id, `e2e_${stop}`, Date.now(), team, stop]);
      return new Response('ok');
    }
    return app.fetch(req);
  },
}, () => console.log('ready'));
