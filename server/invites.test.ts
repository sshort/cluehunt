// Organisations, phase 4a: invites, organisation roles and guests. Mostly what must not happen: a
// guest reaching the rest of the organisation, an invite used by someone else or twice, an inviter
// learning who has an account, an organisation left with nobody running it.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { testDb } from './testdb';

let db: Db;
let app: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
const sent: { to: string; token: string; place: string; inviter: string }[] = [];
const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};
let failMail = false;

async function call(method: string, path: string, cookie = '', body?: unknown) {
  const res = await app.request(`/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null, cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}
const login = async (email: string) => (await call('POST', '/auth/login', '', { email, password: PW })).cookie;
const D = '/orgs/org_default';
const last = () => sent[sent.length - 1];
const joinNew = (token: string, name: string) => call('POST', '/invites/accept', '', { token, name, password: PW });

beforeAll(async () => {
  db = await testDb();
  app = createApp(db, {
    publicUrl: 'https://hunt.example', limiter: new LoginLimiter(100, 60_000),
    sendInviteEmail: async (to, link, inviter, place) => {
      if (failMail) throw new Error('no mail');
      sent.push({ to, token: new URL(link).searchParams.get('token')!, place, inviter });
    },
  });
  for (const n of ['site', 'ada', 'mel', 'zed']) {
    ids[n] = (await addOrganiser(db, `${n}@example.com`, n, PW)).id; // the first is the site administrator
    cookies[n] = await login(`${n}@example.com`);
  }
  // Zed has an account but is in another organisation.
  await db.query("insert into orgs (id, name) values ('org_zoo', 'Zoo')");
  await db.query("update org_members set org_id = 'org_zoo', role = 'admin' where organiser_id = $1", [ids.zed]);
  await db.query("update org_members set role = 'admin' where organiser_id = $1", [ids.ada]);
  expect((await call('POST', '/organiser/games', cookies.mel, { title: 'Mel Hunt', slug: 'mel-hunt' })).status).toBe(201);
  expect((await call('POST', '/organiser/workshop', cookies.mel, { puzzle: { kind: 'scytale', name: 'Wrap', diameterMm: 8, object: 'a pencil', answer: 'stocks', seed: 'abc' } })).status).toBe(201);
}, 30_000);
afterAll(() => db.close());
beforeEach(() => { sent.length = 0; failMail = false; });

describe('inviting a guest to one game', () => {
  let guest = '';
  it('emails a one-use link, and the new guest gets that game and nothing else', async () => {
    const r = await call('POST', '/organiser/games/mel-hunt/invites', cookies.mel, { email: 'Gil@example.com', role: 'gm' });
    expect([r.status, r.json]).toEqual([201, { invited: 'Gil@example.com', emailed: true }]);
    expect(last()).toMatchObject({ to: 'Gil@example.com', place: 'Mel Hunt', inviter: 'mel' });
    const { token } = last();
    expect((await db.query('select 1 from invites where token_hash = $1', [token])).rows).toEqual([]); // hashed
    expect((await call('POST', '/invites/look', '', { token })).json).toEqual({ email: 'Gil@example.com', role: 'gm', org: 'Cluehunt', game: 'Mel Hunt', inviter: 'mel', hasAccount: false, young: false });
    expect((await call('POST', '/invites/accept', '', { token, name: 'Gil', password: 'x' })).status).toBe(400); // the password rule holds
    const ok = await joinNew(token, 'Gil');
    expect([ok.status, ok.json]).toEqual([200, { slug: 'mel-hunt' }]);
    guest = ok.cookie;
    expect((await joinNew(token, 'Again')).status).toBe(404);

    expect((await call('GET', '/auth/me', guest)).json.organiser).toMatchObject({ name: 'Gil', siteAdmin: false, orgs: [] });
    expect((await call('GET', '/organiser/games', guest)).json.games.map((g: { slug: string; role: string }) => [g.slug, g.role])).toEqual([['mel-hunt', 'gm']]);
    expect((await call('GET', '/organiser/workshop', guest)).json.puzzles).toEqual([]);
  });

  it('refuses a guest anything of their own, which would have put them in an organisation', async () => {
    expect((await call('POST', '/organiser/games', guest, { title: 'Mine' })).status).toBe(403);
    expect((await call('POST', '/organiser/workshop', guest, { puzzle: {} })).status).toBe(403);
    expect((await call('POST', '/auth/api-keys', guest, { name: 'k' })).status).toBe(403);
    expect((await call('GET', '/orgs', guest)).json.orgs).toEqual([]);
    expect((await call('GET', D, guest)).status).toBe(404);
    // Not even as an owner of the game: no copies, no inviting.
    await call('PUT', '/organiser/games/mel-hunt/members', cookies.mel, { email: 'gil@example.com', role: 'owner' });
    expect((await call('POST', '/organiser/games/mel-hunt/copy-as-demo', guest, { slug: 'gil-copy' })).status).toBe(403);
    expect((await call('POST', '/organiser/games/mel-hunt/invites', guest, { email: 'pal@example.com', role: 'gm' })).status).toBe(403);
    expect((await db.query("select 1 from org_members m join organisers o on o.id = m.organiser_id where o.email ilike 'gil@%'")).rows).toEqual([]);
    // The database refuses too, if a route forgets to ask.
    await expect(db.query("insert into workshop_puzzles (id, owner_id, puzzle) select 'lib_g', id, '{}' from organisers where email ilike 'gil@%'")).rejects.toThrow(/not-null/);
  });

  it('adds someone in the organisation at once, with no email', async () => {
    const r = await call('POST', '/organiser/games/mel-hunt/invites', cookies.mel, { email: 'ada@example.com', role: 'editor' });
    expect([r.status, r.json, sent.length]).toEqual([200, { added: true }, 0]);
  });

  it('never says whether an email has an account', async () => {
    const [has, none] = [await call('POST', '/organiser/games/mel-hunt/invites', cookies.mel, { email: 'zed@example.com', role: 'gm' }), await call('POST', '/organiser/games/mel-hunt/invites', cookies.mel, { email: 'nobody@example.com', role: 'gm' })];
    expect([has.status, Object.keys(has.json)]).toEqual([none.status, Object.keys(none.json)]);
    const put = (email: string) => call('PUT', '/organiser/games/mel-hunt/members', cookies.mel, { email, role: 'gm' });
    expect(await put('zed@example.com')).toEqual(await put('nobody@example.com'));
  });

  it('only the invited account can accept, signed in', async () => {
    await call('POST', '/organiser/games/mel-hunt/invites', cookies.mel, { email: 'zed@example.com', role: 'crew' });
    const { token } = last();
    expect((await joinNew(token, 'Not Zed')).status).toBe(401);
    expect((await call('POST', '/invites/accept', cookies.site, { token })).status).toBe(403);
    expect((await call('POST', '/invites/accept', cookies.zed, { token })).json).toEqual({ slug: 'mel-hunt' });
    // Still a guest here, still running their own organisation.
    expect((await call('GET', '/auth/me', cookies.zed)).json.organiser.orgs).toEqual([{ id: 'org_zoo', name: 'Zoo', role: 'admin' }]);
  });

  it('can be sent again (the old link stops), cancelled, and expires', async () => {
    await call('POST', '/organiser/games/mel-hunt/invites', cookies.mel, { email: 'new@example.com', role: 'gm' });
    const first = last().token;
    const find = async () => (await call('GET', '/organiser/games/mel-hunt/invites', cookies.mel)).json.invites.find((i: { email: string }) => i.email === 'new@example.com');
    const inv = await find();
    expect((await call('POST', `/organiser/games/mel-hunt/invites/${inv.id}/resend`, cookies.mel, {})).json.emailed).toBe(true);
    expect((await call('POST', '/invites/look', '', { token: first })).status).toBe(404);
    const second = last().token;
    expect((await call('POST', '/invites/look', '', { token: second })).status).toBe(200);
    await db.query("update invites set expires_at = now() - interval '1 minute' where id = $1", [inv.id]);
    expect((await joinNew(second, 'Late')).status).toBe(404);
    expect((await find()).expired).toBe(true);
    // Another organisation's admin can't touch it, by its id or through their own organisation.
    expect((await call('DELETE', `/orgs/org_zoo/invites/${inv.id}`, cookies.zed)).status).toBe(404);
    expect((await call('DELETE', `${D}/invites/${inv.id}`, cookies.zed)).status).toBe(404);
    expect((await call('DELETE', `/organiser/games/mel-hunt/invites/${inv.id}`, cookies.mel)).status).toBe(200);
    expect(await find()).toBeUndefined();
  });

  it('is only for admins once the organisation says so', async () => {
    expect((await call('PATCH', D, cookies.mel, { guestInvites: false })).status).toBe(404);
    expect((await call('PATCH', D, cookies.ada, { guestInvites: false })).status).toBe(200);
    expect((await call('POST', '/organiser/games/mel-hunt/invites', cookies.mel, { email: 'x1@example.com', role: 'gm' })).status).toBe(403);
    expect((await call('POST', '/organiser/games/mel-hunt/invites', cookies.ada, { email: 'x1@example.com', role: 'gm' })).status).toBe(201);
    await call('PATCH', D, cookies.ada, { guestInvites: true });
  });

  it('gives the link to pass on only to a site administrator when the email fails', async () => {
    failMail = true;
    expect((await call('POST', '/organiser/games/mel-hunt/invites', cookies.mel, { email: 'x2@example.com', role: 'gm' })).json).toEqual({ invited: 'x2@example.com', emailed: false });
    expect((await call('POST', `${D}/invites`, cookies.site, { email: 'x3@example.com', role: 'member' })).json.link).toContain('/account/invite?token=');
  });
});

describe('an organisation’s people', () => {
  it('are managed by its admins and site administrators only', async () => {
    for (const who of ['mel', 'zed']) {
      expect((await call('GET', D, cookies[who])).status).toBe(404);
      expect((await call('POST', `${D}/invites`, cookies[who], { email: 'a@example.com', role: 'member' })).status).toBe(404);
      expect((await call('PUT', `${D}/people/${ids[who]}`, cookies[who], { role: 'admin' })).status).toBe(404);
      expect((await call('DELETE', `${D}/people/${ids.ada}`, cookies[who])).status).toBe(404);
    }
    expect((await call('GET', D)).status).toBe(401);
    const d = (await call('GET', D, cookies.ada)).json;
    expect(d.people.map((p: { name: string; role: string }) => [p.name, p.role])).toEqual([['ada', 'admin'], ['mel', 'member'], ['site', 'member'], ['Gil', 'guest'], ['zed', 'guest']]);
  });

  it('join as members by invite', async () => {
    expect((await call('POST', `${D}/invites`, cookies.ada, { email: 'mel@example.com', role: 'member' })).status).toBe(409);
    expect((await call('POST', `${D}/invites`, cookies.ada, { email: 'may@example.com', role: 'member' })).status).toBe(201);
    const { cookie, json } = await joinNew(last().token, 'May');
    expect(json).toEqual({ slug: null });
    expect((await call('GET', '/auth/me', cookie)).json.organiser.orgs).toEqual([{ id: 'org_default', name: 'Cluehunt', role: 'member' }]);
    expect((await call('POST', '/organiser/games', cookie, { title: 'May Hunt', slug: 'may-hunt' })).status).toBe(201);
  });

  it('always keeps an admin', async () => {
    expect((await call('PUT', `${D}/people/${ids.ada}`, cookies.ada, { role: 'member' })).status).toBe(409);
    expect((await call('DELETE', `${D}/people/${ids.ada}`, cookies.site)).status).toBe(409);
    expect((await call('GET', D, cookies.ada)).json.people[0]).toMatchObject({ name: 'ada', role: 'admin' });
  });

  it('can have several admins, and a site administrator can always put them right, in the open', async () => {
    await db.query("insert into orgs (id, name) values ('org_theirs', 'Theirs')");
    const T = '/orgs/org_theirs';
    const admins = async () => (await call('GET', T, cookies.site)).json.people.filter((p: { role: string }) => p.role === 'admin').map((p: { name: string }) => p.name).sort();
    const role = (who: string, r: string, by: string) => call('PUT', `${T}/people/${ids[who]}`, cookies[by], { role: r });
    try {
      await db.query("insert into org_members (org_id, organiser_id, role) values ('org_theirs', $1, 'admin'), ('org_theirs', $2, 'member')", [ids.ada, ids.mel]);
      expect((await role('mel', 'admin', 'mel')).status).toBe(404); // a member can't
      // Not in it yet: they invite themselves, as an admin, though it has one.
      expect((await call('POST', `${T}/invites`, cookies.site, { email: 'site@example.com', role: 'member' })).status).toBe(201);
      expect((await call('POST', '/invites/accept', cookies.site, { token: last().token })).status).toBe(200);
      expect((await role('site', 'admin', 'site')).status).toBe(200);
      expect(await admins()).toEqual(['ada', 'site']);
      expect((await call('GET', `${T}/activity`, cookies.ada)).json.entries[0]).toMatchObject({ by: 'site', detail: 'made themselves an admin (member before), as site administrator' });
      expect((await role('mel', 'admin', 'site')).status).toBe(200);
      expect(await admins()).toEqual(['ada', 'mel', 'site']);
      // Ada has left: out, and the others carry on.
      expect((await call('DELETE', `${T}/people/${ids.ada}`, cookies.site)).status).toBe(200);
      expect(await admins()).toEqual(['mel', 'site']);
    } finally { await db.query("delete from orgs where id = 'org_theirs'"); }
  });

  it('lose its games, keys and sent invites when removed, but not a game only they own', async () => {
    const key = (await call('POST', '/auth/api-keys', cookies.mel, { name: 'k' })).json.key;
    const asKey = () => app.request('/api/organiser/games', { headers: { authorization: `Bearer ${key}` } });
    expect((await asKey()).status).toBe(200);
    expect((await app.request(`/api${D}`, { headers: { authorization: `Bearer ${key}` } })).status).toBe(401);
    await call('PUT', '/organiser/games/mel-hunt/members', cookies.mel, { email: 'gil@example.com', role: 'gm' });
    const stuck = await call('DELETE', `${D}/people/${ids.mel}`, cookies.ada);
    expect([stuck.status, stuck.json.error]).toEqual([409, expect.stringContaining('Mel Hunt')]);
    await call('PUT', '/organiser/games/mel-hunt/members', cookies.mel, { email: 'ada@example.com', role: 'owner' });
    expect((await call('DELETE', `${D}/people/${ids.mel}`, cookies.ada)).status).toBe(200);
    expect((await call('GET', '/organiser/games/mel-hunt', cookies.mel)).status).toBe(404);
    expect((await asKey()).status).toBe(401);
    expect((await db.query('select 1 from invites where invited_by = $1', [ids.mel])).rows).toEqual([]);
    // A guest's removal takes them off its games only.
    expect((await call('DELETE', `${D}/people/${ids.zed}`, cookies.ada)).status).toBe(200);
    expect((await call('GET', '/organiser/games', cookies.zed)).json.games).toEqual([]);
    expect((await call('GET', '/orgs/org_zoo', cookies.zed)).status).toBe(200);
  });
});

describe('someone in two organisations', () => {
  it('picks where what they make goes, and whose Workshop they see', async () => {
    const pia = (await addOrganiser(db, 'pia@example.com', 'pia', PW)).id;
    await db.query("insert into org_members (org_id, organiser_id, role) values ('org_zoo', $1, 'member')", [pia]);
    const cookie = await login('pia@example.com');
    const as = async (org: string, method: string, path: string, body?: unknown) => {
      const res = await app.request(`/api${path}`, { method, headers: { cookie, 'x-cluehunt-org': org, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
      return { status: res.status, json: await res.json() };
    };
    const orgOf = async (slug: string) => (await db.query<{ org_id: string }>('select org_id from games where slug = $1', [slug])).rows[0].org_id;
    const make = (org: string, slug: string) => as(org, 'POST', '/organiser/games', { title: slug, slug });
    await make('', 'pia-none');
    await make('org_zoo', 'pia-zoo');
    // One they aren't in is ignored, not obeyed.
    await db.query("insert into orgs (id, name) values ('org_far', 'Far')");
    await make('org_far', 'pia-far');
    expect([await orgOf('pia-none'), await orgOf('pia-zoo'), await orgOf('pia-far')]).toEqual(['org_default', 'org_zoo', 'org_default']);
    expect((await as('', 'GET', '/organiser/games')).json.games.map((g: { slug: string; org: string }) => [g.slug, g.org])).toEqual([['pia-none', 'Cluehunt'], ['pia-zoo', 'Zoo'], ['pia-far', 'Cluehunt']]);

    const puzzle = { kind: 'scytale', name: 'Zoo wrap', diameterMm: 8, object: 'a pencil', answer: 'stocks', seed: 'abc' };
    expect((await as('org_zoo', 'POST', '/organiser/workshop', { puzzle })).status).toBe(201);
    const names = async (org: string) => (await as(org, 'GET', '/organiser/workshop')).json.puzzles.map((p: { puzzle: { name: string } }) => p.puzzle.name);
    expect(await names('org_zoo')).toEqual(['Zoo wrap']);
    expect(await names('org_default')).not.toContain('Zoo wrap');
    const id = (await as('org_zoo', 'POST', '/auth/api-keys', { name: 'zoo' })).json.apiKey.id;
    expect((await db.query('select org_id from api_keys where id = $1', [id])).rows).toEqual([{ org_id: 'org_zoo' }]);
  });
});
