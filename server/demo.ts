// The demo hunt: always open, and playable from a desk with nothing printed. For anyone trying Cluehunt, and for
// Apple's and Google's reviewers, who can't get past the app's first screen without a hunt. It's in an organisation of
// its own with nobody in it, and players never see each other: they're strangers, and nobody is running it.
import { randomUUID } from 'node:crypto';
import { featuresOf } from '../src/shared/features';
import { blankHunt, newStop, rehearsalFor, setupFor } from '../src/shared/games';
import { sameJson } from '../src/shared/sameJson';
import { uniqueSlug } from '../src/shared/slug';
import type { DB, Hunt, Stop } from '../src/shared/types';
import type { Db } from './db';
import { cleanHunt, importDeviceGame } from './games';

export const DEMO_ORG = 'org_demo';
/** Typed on "Join a hunt", or behind "Try a demo hunt". */
export const DEMO_KEY = 'DEMO';

export function demoHunt(): Hunt {
  const h = blankHunt('The Demo Hunt');
  const stop = (n: number, fields: Partial<Stop>): Stop => newStop({
    id: `demo-${n}`, code: `DEMO-${n}`, location: 'Anywhere', findMe: 'Anywhere', zone: 'At your desk', estMin: 2, hotCold: { enabled: false, unlockMin: 0, radiusM: 30 }, ...fields,
  });
  const features = { ...featuresOf(h), qr: true, hints: true, answers: true, hotCold: true, leaderboard: true, starterKey: true, teams: false, cryptex: false, phases: false, nfc: false, staff: false, cache: false, photo: false, sight: false, ar: false };
  return cleanHunt({
    ...h, features, starterKey: DEMO_KEY, venue: 'Play at your desk', date: '', windowStart: '', windowEnd: '', prize: 'You finished the demo. Well played!',
    stops: [
      stop(1, { type: 'Clue', name: 'A riddle', clue: 'Welcome! This short hunt shows how Cluehunt works, and you can play it all from your chair. Nobody is running it, so messages to the Games Master won’t be answered.\n\nYour first clue: what has hands, but can’t clap?', answer: { prompt: 'What is it?', value: 'clock|a clock|watch|a watch', match: 'list' }, hints: ['It’s often on a wall.', 'It tells you something.', 'A clock.'] }),
      stop(2, { type: 'Mini-game', name: 'Three numbers', clue: 'Open the safe. Its numbers are the hours in a day, the days in a week, then the months in a year.', challenge: { kind: 'dial', title: 'The demo safe', prompt: 'Hours in a day, days in a week, months in a year.', target: [24, 7, 12], clicks: true }, hints: ['The first number is bigger than 20.', 'The second is 7.', '24, 7, 12.'] }),
      stop(3, { type: 'QR', name: 'The poster', clue: 'On a real hunt there’d be a poster here with a code to scan. For the demo, go to Scan and type DEMO-3.\n\nWe’ve pretended the poster is at Big Ben in London, so the Hot / Cold tab says how far away you are. There’s no need to go!', hotCold: { enabled: true, unlockMin: 0, radiusM: 30 }, gps: { lat: 51.50073, lng: -0.12463, by: 'map' }, hints: ['You don’t have to go anywhere.', 'Open the Scan tab.', 'Type DEMO-3.'] }),
      stop(4, { type: 'Mini-game', name: 'The last lock', clue: 'One lock left. The word is what everyone on a hunt is looking for. It starts with T and ends with E.', challenge: { kind: 'cryptex', title: 'The demo cryptex', prompt: 'Eight letters: what is everyone looking for?', word: 'TREASURE' }, hints: ['Pirates bury it.', 'T R E A _ _ _ E', 'TREASURE.'] }),
    ],
  }, h.title).hunt;
}

/** Make the demo if it isn't there, bring it up to date, and open it again if anything closed it. */
export async function ensureDemo(db: Db): Promise<void> {
  const hunt = JSON.parse(JSON.stringify(demoHunt())) as Hunt;
  await db.tx(async (q) => {
    await q.query('select pg_advisory_xact_lock(727101)');
    await q.query("insert into orgs (id, name) values ($1, 'Cluehunt demo') on conflict (id) do nothing", [DEMO_ORG]);
    let id = (await q.query<{ id: string }>('select id from games where org_id = $1 and deleted_at is null order by created_at limit 1', [DEMO_ORG])).rows[0]?.id;
    if (!id) {
      const taken = (await q.query<{ slug: string }>('select slug from games')).rows.map((r) => r.slug);
      const d: DB = { schema: 1, draft: hunt, draftSavedAt: Date.now(), versions: [{ version: 1, publishedAt: Date.now(), hunt }], teams: [], players: [], events: [], scheduled: [], setup: setupFor(hunt), kit: [], rehearsal: rehearsalFor(hunt), rehearsalNotes: [] };
      id = (await importDeviceGame(q, d, uniqueSlug('demo', taken), null, DEMO_ORG)).id;
    } else {
      const last = (await q.query<{ version: number; hunt: Hunt }>('select version, hunt from hunt_versions where game_id = $1 order by version desc limit 1', [id])).rows[0];
      if (!sameJson(last.hunt, hunt)) {
        await q.query('insert into hunt_versions (game_id, version, hunt) values ($1, $2, $3)', [id, last.version + 1, JSON.stringify(hunt)]);
        await q.query('update hunt_drafts set hunt = $2, saved_at = now() where game_id = $1', [id, JSON.stringify(hunt)]);
      }
    }
    await q.query("delete from events where game_id = $1 and session = 'live' and kind in ('pause', 'resume', 'end', 'unend', 'reveal', 'day')", [id]);
    await q.query(`insert into events (game_id, id, t, kind, session, data) select $1, $2, $3, 'wave', 'live', '{"n":1}' where not exists (select 1 from events where game_id = $1 and kind = 'wave' and session = 'live')`, [id, `e_${randomUUID()}`, Date.now()]);
  });
}

/** Yesterday's players go, with everything they did. */
export async function clearDemo(db: Db): Promise<number> {
  return db.tx(async (q) => {
    const old = (await q.query<{ game_id: string; id: string }>(
      `select t.game_id, t.id from teams t join games g on g.id = t.game_id where g.org_id = $1
         and not exists (select 1 from players p where p.game_id = t.game_id and p.team_id = t.id and p.created_at > now() - interval '1 day') for update of t`, [DEMO_ORG])).rows;
    for (const t of old) for (const [table, col] of [['events', 'team_id'], ['players', 'team_id'], ['teams', 'id']]) await q.query(`delete from ${table} where game_id = $1 and ${col} = $2`, [t.game_id, t.id]);
    await q.query("delete from run_log l using games g where g.id = l.game_id and g.org_id = $1 and l.at < now() - interval '1 day'", [DEMO_ORG]);
    return old.length;
  });
}
