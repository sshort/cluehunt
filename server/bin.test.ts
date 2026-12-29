// The bin (organisations phase 5a): a deleted game is gone for everyone, players included, and comes
// back whole within 30 days, for its owner or its organisation's admin.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDB } from '../test/fixtures/sedgeford';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import { emptyBin } from './bin';
import type { Db } from './db';
import { importDeviceGame } from './games';
import { testDb } from './testdb';

let db: Db;
let app: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};
const mail: string[] = [];
let gameId = '';
async function call(method: string, path: string, cookie = '', body?: unknown, bearer?: string) {
  const res = await app.request(`/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* a picture */ }
  return { status: res.status, json, cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}
const bin = async (who: string) => (await call('GET', '/organiser/bin', cookies[who])).json.games.map((g: { slug: string }) => g.slug);
const del = () => call('DELETE', '/organiser/games/bin-hunt', cookies.olive, { confirm: 'bin-hunt' });

beforeAll(async () => {
  db = await testDb();
  app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(100, 60_000), sendInviteEmail: async (_to, link) => { mail.push(new URL(link).searchParams.get('token')!); } });
  for (const n of ['site', 'olive', 'ed', 'ada', 'zed']) {
    ids[n] = (await addOrganiser(db, `${n}@example.com`, n, PW)).id;
    cookies[n] = (await call('POST', '/auth/login', '', { email: `${n}@example.com`, password: PW })).cookie;
  }
  await db.query("update org_members set role = 'admin' where organiser_id = $1", [ids.ada]);
  await db.query("insert into orgs (id, name) values ('org_zoo', 'Zoo')");
  await db.query("update org_members set org_id = 'org_zoo', role = 'admin' where organiser_id = $1", [ids.zed]);
  gameId = (await db.tx((q) => importDeviceGame(q, seedDB(), 'bin-hunt', ids.olive))).id;
  await call('PUT', '/organiser/games/bin-hunt/members', cookies.olive, { email: 'ed@example.com', role: 'editor' });
}, 30_000);
afterAll(() => db.close());

describe('the bin', () => {
  it('hides a deleted game from everyone, on every way in, and puts it back whole', async () => {
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const pic = (await call('POST', '/organiser/games/bin-hunt/media', cookies.olive, { type: 'image/png', data: PNG })).json.url.replace(/^\/api/, '');
    await db.query("update media set players = true where game_id = $1", [gameId]);
    const phone = (await call('POST', '/play/bin-hunt/join', '', { name: 'Pip', mode: 'solo', starterKey: 'LOVE' })).json.token;
    const tag = (await db.query<{ code: string }>("select s->>'code' as code from hunt_versions v, jsonb_array_elements(v.hunt->'stops') s where v.game_id = $1 and s->>'code' <> '' limit 1", [gameId])).rows[0].code;
    await call('POST', '/organiser/games/bin-hunt/invites', cookies.olive, { email: 'pal@example.com', role: 'gm' });
    const invite = mail[mail.length - 1];
    const ways: [string, () => Promise<{ status: number }>][] = [
      ['its page', () => call('GET', '/games/bin-hunt')],
      ['a phone playing', () => call('GET', '/play/bin-hunt/events?after=0', '', undefined, phone)],
      ['the player preview', () => call('GET', '/play/bin-hunt')],
      ['the starter key', () => call('POST', '/lookup', '', { code: 'LOVE' })],
      ['a tag', () => call('GET', `/tags/${tag}`)],
      ['its picture', () => call('GET', pic)],
      ['the owner', () => call('GET', '/organiser/games/bin-hunt', cookies.olive)],
      ['an editor', () => call('GET', '/organiser/games/bin-hunt', cookies.ed)],
      ['the organisation’s admin', () => call('GET', '/organiser/games/bin-hunt', cookies.ada)],
      ['an invite to it', () => call('POST', '/invites/look', '', { token: invite })],
    ];
    const statuses = async () => { const out: [string, number][] = []; for (const [n, f] of ways) out.push([n, (await f()).status]); return out; };
    const open = ways.map(([n]) => [n, 200]);
    expect(await statuses()).toEqual(open);
    const players = Number((await db.query<{ n: string }>('select count(*) as n from players where game_id = $1', [gameId])).rows[0].n);

    expect((await del()).status).toBe(200);
    expect(await statuses()).toEqual(ways.map(([n]) => [n, 404]));
    expect((await call('POST', '/play/bin-hunt/join', '', { name: 'Late', mode: 'solo', starterKey: 'LOVE' })).status).toBe(404);
    expect((await call('GET', '/organiser/games', cookies.olive)).json.games).toEqual([]);
    // Its link is kept for it.
    expect((await call('GET', '/organiser/slugs/bin-hunt', cookies.olive)).json.ok).toBe(false);

    // Its owner and its organisation's admin can put it back; an editor, another organisation or a site administrator can't.
    expect([await bin('olive'), await bin('ada'), await bin('ed'), await bin('zed'), await bin('site')]).toEqual([['bin-hunt'], ['bin-hunt'], [], [], []]);
    for (const who of ['ed', 'zed', 'site']) {
      expect((await call('POST', `/organiser/bin/${gameId}/restore`, cookies[who], {})).status).toBe(404);
      expect((await call('DELETE', `/organiser/bin/${gameId}`, cookies[who], { confirm: 'bin-hunt' })).status).toBe(404);
    }
    expect((await call('POST', `/organiser/bin/${gameId}/restore`, cookies.olive, {})).json).toEqual({ slug: 'bin-hunt' });
    expect(await statuses()).toEqual(open);
    expect(Number((await db.query<{ n: string }>('select count(*) as n from players where game_id = $1', [gameId])).rows[0].n)).toBe(players);
    expect(await bin('olive')).toEqual([]);
  });

  it('deletes for good only when asked twice, or after 30 days, and says so in the activity log', async () => {
    expect((await call('DELETE', `/organiser/bin/${gameId}`, cookies.olive, { confirm: 'bin-hunt' })).status).toBe(404); // not in the bin
    await del();
    expect(await emptyBin(db)).toBe(0);
    expect((await call('DELETE', `/organiser/bin/${gameId}`, cookies.olive, { confirm: 'other' })).status).toBe(400);
    expect((await call('DELETE', `/organiser/bin/${gameId}`, cookies.olive, { confirm: 'bin-hunt' })).status).toBe(200);
    expect((await call('GET', '/organiser/slugs/bin-hunt', cookies.olive)).json.ok).toBe(true);
    const kinds = (await call('GET', '/orgs/org_default/activity', cookies.ada)).json.entries.slice(0, 4).map((e: { kind: string; game: string }) => e.kind);
    expect(kinds).toEqual(['game_purge', 'game_delete', 'game_restore', 'game_delete']);

    await call('POST', '/organiser/games', cookies.olive, { title: 'Old', slug: 'old-one' });
    await call('DELETE', '/organiser/games/old-one', cookies.olive, { confirm: 'old-one' });
    const old = (await db.query<{ id: string }>("update games set deleted_at = now() - interval '31 days' where slug = 'old-one' returning id")).rows[0].id;
    expect(await bin('olive')).toEqual([]);
    expect((await call('POST', `/organiser/bin/${old}/restore`, cookies.olive, {})).status).toBe(404);
    expect(await emptyBin(db)).toBe(1);
  });
});
