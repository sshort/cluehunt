// Organisations, phase 4b: suspending an account, signing out everywhere, and the activity log.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDB } from '../test/fixtures/sedgeford';
import { activityText, type ActivityEntry } from '../src/shared/activity';
import { act } from './activity';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { importDeviceGame } from './games';
import { asOrganiser } from './scope';
import { testDb } from './testdb';

let db: Db;
let app: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};
async function call(method: string, path: string, cookie = '', body?: unknown, key?: string) {
  const res = await app.request(`/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(key ? { authorization: `Bearer ${key}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null, cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}
const login = (n: string) => call('POST', '/auth/login', '', { email: `${n}@example.com`, password: PW });
const said = (r: { json: { entries: ActivityEntry[] } }) => r.json.entries.map((e) => `${e.by} ${activityText(e)}`);

beforeAll(async () => {
  db = await testDb();
  app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(100, 60_000), sendInviteEmail: async () => {}, sendPasswordResetEmail: async () => {} });
  for (const n of ['site', 'ada', 'mel', 'zed']) {
    ids[n] = (await addOrganiser(db, `${n}@example.com`, n, PW)).id;
    cookies[n] = (await login(n)).cookie;
  }
  await db.query("update org_members set role = 'admin' where organiser_id = $1", [ids.ada]);
  await db.query("insert into orgs (id, name) values ('org_zoo', 'Zoo')");
  await db.query("update org_members set org_id = 'org_zoo', role = 'admin' where organiser_id = $1", [ids.zed]);
  await db.tx((q) => importDeviceGame(q, seedDB(), 'mel-hunt', ids.mel));
}, 30_000);
afterAll(() => db.close());

describe('suspending an account', () => {
  it('signs it out, stops its keys and sign-in, leaves its games, and can be undone', async () => {
    const key = (await call('POST', '/auth/api-keys', cookies.mel, { name: 'k' })).json.key;
    expect((await call('GET', '/organiser/games', '', undefined, key)).status).toBe(200);
    for (const who of ['ada', 'mel', 'zed']) expect((await call('PUT', `/auth/accounts/${ids.mel}`, cookies[who], { suspended: true })).status).toBe(403);
    const r = await call('PUT', `/auth/accounts/${ids.mel}`, cookies.site, { suspended: true });
    expect(r.json.accounts.find((a: { id: string }) => a.id === ids.mel).suspended).toBe(true);

    expect((await call('GET', '/auth/me', cookies.mel)).status).toBe(401);
    expect((await call('GET', '/organiser/games', '', undefined, key)).status).toBe(401);
    const refused = await login('mel');
    expect([refused.status, refused.json.error, refused.cookie]).toEqual([400, expect.stringContaining('suspended'), '']);
    // Only someone with the password hears that.
    expect((await call('POST', '/auth/login', '', { email: 'mel@example.com', password: 'wrong wrong wrong' })).status).toBe(401);
    // Players and the organisation carry on.
    expect((await call('GET', '/games/mel-hunt')).status).toBe(200);
    expect((await call('GET', '/organiser/games/mel-hunt', cookies.ada)).status).toBe(200);

    await call('PUT', `/auth/accounts/${ids.mel}`, cookies.site, { suspended: false });
    expect((await call('GET', '/auth/me', cookies.mel)).status).toBe(401); // signed out for good
    expect((await call('GET', '/organiser/games', '', undefined, key)).status).toBe(200);
    cookies.mel = (await login('mel')).cookie;
    expect(cookies.mel).not.toBe('');
  });

  it('can’t be your own, and leaves an administrator who can sign in', async () => {
    expect((await call('PUT', `/auth/accounts/${ids.site}`, cookies.site, { suspended: true })).status).toBe(400);
    await call('PUT', `/auth/accounts/${ids.ada}`, cookies.site, { siteAdmin: true });
    await call('PUT', `/auth/accounts/${ids.ada}`, cookies.site, { suspended: true });
    expect((await call('PUT', `/auth/accounts/${ids.site}`, cookies.site, { siteAdmin: false })).status).toBe(400);
    await call('PUT', `/auth/accounts/${ids.ada}`, cookies.site, { suspended: false, siteAdmin: false });
    cookies.ada = (await login('ada')).cookie;
  });
});

describe('signing out everywhere', () => {
  it('keeps the device you’re on for your own, and ends every one for an administrator', async () => {
    const other = (await login('mel')).cookie;
    expect((await call('POST', '/auth/sign-out-others', cookies.mel, {})).json.signedOut).toBe(1);
    expect((await call('GET', '/auth/me', other)).status).toBe(401);
    expect((await call('GET', '/auth/me', cookies.mel)).status).toBe(200);
    expect((await call('POST', `/auth/accounts/${ids.mel}/sign-out`, cookies.ada, {})).status).toBe(403);
    expect((await call('POST', `/auth/accounts/${ids.mel}/sign-out`, cookies.site, {})).status).toBe(200);
    expect((await call('GET', '/auth/me', cookies.mel)).status).toBe(401);
    cookies.mel = (await login('mel')).cookie;
  });
});

describe('the activity log', () => {
  it('records what people do to games, once each', async () => {
    const G = '/organiser/games/mel-hunt';
    expect((await call('POST', `${G}/publish`, cookies.mel, {})).status).toBe(201);
    await call('POST', `${G}/invites`, cookies.mel, { email: 'pat@example.com', role: 'gm' });
    await call('POST', `${G}/invites`, cookies.mel, { email: 'site@example.com', role: 'crew' });
    const wave = { events: [{ id: 'w1', t: Date.now(), kind: 'wave', session: 'live', data: { n: 1 } }], sentAt: Date.now() };
    for (let i = 0; i < 2; i++) expect((await call('POST', `${G}/events`, cookies.mel, wave)).status).toBe(200); // a retry
    const end = { events: [{ id: 'e1', t: Date.now() + 5, kind: 'end', session: 'live' }, { id: 'x1', t: Date.now(), kind: 'end', session: 'test' }], sentAt: Date.now() + 5 };
    expect((await call('POST', `${G}/events`, cookies.mel, end)).json.stored).toBe(2);
    expect((await call('POST', '/organiser/games', cookies.mel, { title: 'Brief', slug: 'brief' })).status).toBe(201);
    expect((await call('DELETE', '/organiser/games/brief', cookies.mel, { confirm: 'wrong' })).status).toBe(400); // refused: not logged
    expect((await call('DELETE', '/organiser/games/brief', cookies.mel, { confirm: 'brief' })).status).toBe(200);

    const title = (await call('GET', G, cookies.mel)).json.draft.title;
    expect(said(await call('GET', '/orgs/org_default/activity', cookies.ada)).slice(0, 7)).toEqual([
      'mel deleted “Brief”', 'mel made “Brief”', `mel ended “${title}”`, `mel started “${title}”`,
      `mel gave site@example.com the role Setup on “${title}”`, `mel invited pat@example.com as Games Master to “${title}”`, expect.stringMatching(/^mel published “.*”, version \d+$/),
    ]);
  });

  it('is only for that organisation’s admins; the whole site’s for site administrators', async () => {
    for (const who of ['mel', 'zed']) expect((await call('GET', '/orgs/org_default/activity', cookies[who])).status).toBe(404);
    for (const who of ['ada', 'mel', 'zed']) expect((await call('GET', '/auth/activity', cookies[who])).status).toBe(403);
    expect((await call('GET', '/orgs/org_zoo/activity', cookies.zed)).json.entries).toEqual([]);
    const all = said(await call('GET', '/auth/activity', cookies.site));
    expect(all).toContain('site suspended mel@example.com');
    expect(all).toContain('mel deleted “Brief”');
    // Account changes belong to no organisation, so its admins don't see them.
    expect(said(await call('GET', '/orgs/org_default/activity', cookies.ada)).join()).not.toMatch(/suspended/);
  });

  it('comes a page at a time and forgets after 12 months', async () => {
    await db.query("insert into activity (org_id, actor_name, kind, detail) select 'org_zoo', 'zed', 'org_change', 'n' || n from generate_series(1, 130) n");
    await db.query("insert into activity (org_id, actor_name, kind, at) values ('org_zoo', 'old', 'org_change', now() - interval '13 months')");
    const first = (await call('GET', '/orgs/org_zoo/activity', cookies.zed)).json;
    const rest = (await call('GET', `/orgs/org_zoo/activity?before=${first.entries[99].id}`, cookies.zed)).json;
    expect([first.entries.length, first.more, rest.entries.length, rest.more]).toEqual([100, true, 30, false]);
  });

  it('can only be added to by an organiser route, and only as themselves', async () => {
    const mel = { id: ids.mel, name: 'mel', email: 'mel@example.com' };
    await asOrganiser(db, ids.mel, async (q) => {
      expect((await q.query('select 1 from activity')).rows).toEqual([]);
      expect((await q.query("update activity set detail = 'changed' returning id")).rows).toEqual([]);
      expect((await q.query('delete from activity returning id')).rows).toEqual([]);
      await act(q, mel, 'org_change', { orgId: 'org_default' }, 'fine');
    }, true);
    await expect(asOrganiser(db, ids.zed, (q) => act(q, mel, 'org_change', { orgId: 'org_default' }, 'not me'), true)).rejects.toThrow(/row-level security/);
  });
});
