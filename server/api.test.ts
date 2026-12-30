import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sampleHuntDB, seedDB, seedHunt } from '../test/fixtures/sedgeford';
import * as E from '../src/shared/engine';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import { run } from './cli';
import type { Db } from './db';
import { cleanHunt, importDeviceGame } from './games';
import { migrate } from './migrations';
import { testDb } from './testdb';

let db: Db;
let app: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
const sent: { to: string; link: string }[] = [];

async function call(method: string, path: string, opts: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(opts.cookie ? { cookie: opts.cookie } : {}), ...opts.headers },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null, setCookie: res.headers.get('set-cookie') ?? '' };
}

async function login(email: string, password = PW): Promise<string> {
  const r = await call('POST', '/auth/login', { body: { email, password } });
  expect(r.status).toBe(200);
  return r.setCookie.split(';')[0];
}

beforeAll(async () => {
  db = await testDb();
  app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(3, 60_000), sendPasswordResetEmail: async (to, link) => { sent.push({ to, link }); } });
  await addOrganiser(db, 'owner@example.com', 'Olive Owner', PW);
  await addOrganiser(db, 'gm@example.com', 'Gemma', PW);
  await addOrganiser(db, 'other@example.com', '', PW);
  await addOrganiser(db, 'testing@example.com', 'Tester', PW);
  // The example hunt with made-up teams and progress, as a demo game.
  const owner = (await db.query<{ id: string }>("select id from organisers where email = 'owner@example.com'")).rows[0].id;
  await db.tx(async (q) => {
    const g = await importDeviceGame(q, seedDB(), 'sedgeford', owner);
    await q.query('update games set demo = true where id = $1', [g.id]);
  });
}, 30_000);
afterAll(() => db.close());

describe('migrations and CLI', () => {
  it('is idempotent', async () => {
    expect(await migrate(db)).toEqual([]);
  });
  it('imports a hunt file as a game, once', async () => {
    const logs: string[] = [];
    await run(db, ['import', 'test/fixtures/sedgeford.hunt.json', 'example-copy', 'gm@example.com', '--publish'], (m) => logs.push(m));
    try {
      expect(logs.at(-1)).toMatch(/imported “The Sedgeford Hunt” \(12 checkpoints\) as \/g\/example-copy, published/);
      await run(db, ['import', 'test/fixtures/sedgeford.hunt.json', 'example-copy'], (m) => logs.push(m));
      expect(logs.at(-1)).toMatch(/already exists/);
      const g = (await db.query<{ id: string; demo: boolean }>("select id, demo from games where slug = 'example-copy'")).rows[0];
      expect(g.demo).toBe(false);
      const n = async (t: string) => (await db.query<{ n: number }>(`select count(*)::int as n from ${t} where game_id = $1`, [g.id])).rows[0].n;
      expect([await n('hunt_versions'), await n('teams'), await n('players'), await n('events')]).toEqual([1, 0, 0, 0]);
      const st = (await db.query<{ setup: unknown[]; kit: unknown[] }>('select setup, kit from game_state where game_id = $1', [g.id])).rows[0];
      expect([st.setup.length, st.kit.length]).toEqual([sampleHuntDB().setup.length, sampleHuntDB().kit.length]);
      await expect(run(db, ['import', 'test/fixtures/sedgeford.hunt.json', 'example-2', 'nobody@example.com'], () => {})).rejects.toThrow(/no organiser/);
    } finally {
      await db.query("delete from games where slug = 'example-copy'"); // not part of the other tests' games
    }
  });
  it('stores a hunt file’s embedded pictures as the game’s uploads', async () => {
    const { mkdtemp, writeFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const hunt = { ...sampleHuntDB().draft, sitePlan: png };
    const path = join(await mkdtemp(join(tmpdir(), 'cluehunt-')), 'pic.hunt.json');
    await writeFile(path, JSON.stringify({ format: 'cluehunt.hunt', version: 2, hunt }));
    await run(db, ['import', path, 'pic-copy', '--publish'], () => {});
    try {
      const g = (await db.query<{ id: string }>("select id from games where slug = 'pic-copy'")).rows[0];
      const draft = (await db.query<{ hunt: { sitePlan: string } }>('select hunt from hunt_drafts where game_id = $1', [g.id])).rows[0].hunt;
      const v1 = (await db.query<{ hunt: { sitePlan: string } }>('select hunt from hunt_versions where game_id = $1', [g.id])).rows[0].hunt;
      expect(draft.sitePlan).toMatch(/^\/api\/media\/m_/);
      expect(v1.sitePlan).toBe(draft.sitePlan); // one upload for the same picture
      // Only organisers use this site plan (the hunt doesn't show players the plan): no one signed in sees it.
      expect((await app.request(draft.sitePlan)).status).toBe(404);
      expect((await db.query<{ content_type: string; players: boolean }>('select content_type, players from media where id = $1', [draft.sitePlan.split('/').pop()])).rows[0]).toEqual({ content_type: 'image/png', players: false });
    } finally {
      await db.query("delete from games where slug = 'pic-copy'");
    }
  });
  it('the plain example hunt has no made-up teams, players or progress', () => {
    const d = sampleHuntDB();
    expect([d.teams.length, d.players.length, d.events.length]).toEqual([0, 0, 0]);
    expect(d.draft.stops.length).toBe(seedDB().draft.stops.length);
    expect(d.setup.every((i) => i.status === 'Not placed')).toBe(true);
  });
  it('rejects a short password and an unknown command', async () => {
    await expect(addOrganiser(db, 'x@example.com', '', 'short')).rejects.toThrow(/at least 15/);
    await expect(run(db, ['nonsense'], () => {})).rejects.toThrow(/usage/);
  });
});

describe('example hunts', () => {
  it('lists the hunt files to start from, to organisers only', async () => {
    expect((await call('GET', '/organiser/examples')).status).toBe(401);
    const cookie = await login('gm@example.com');
    const r = await call('GET', '/organiser/examples', { cookie });
    const names = r.json.examples.map((e: { name: string }) => e.name);
    // Only the two desk hunts ship with the app; the rest live in the cluehunt-hunts repo.
    expect(names).toEqual(expect.arrayContaining(['desk-general-knowledge', 'desk-computer-geeks']));
    const gk = r.json.examples.find((e: { name: string }) => e.name === 'desk-general-knowledge');
    expect(gk).toMatchObject({ title: 'The Online Curiosity Trail', stops: 13 });
    expect(gk.puzzles).toEqual(['Safe dial', 'Cryptex', 'Cracker Snap']);
    const file = await call('GET', '/organiser/examples/desk-general-knowledge', { cookie });
    expect([file.status, file.json.format, file.json.hunt.starterKey]).toEqual([200, 'cluehunt.hunt', 'DESK']);
    expect((await call('GET', '/organiser/examples/..%2Fpackage', { cookie })).status).toBe(404);
  });
});

describe('public lookups', () => {
  it('health', async () => {
    expect((await call('GET', '/health')).json).toEqual({ status: 'ok', db: 'ok' });
  });
  it('a published game by slug, without its stops or answers', async () => {
    const r = await call('GET', '/games/sedgeford');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ slug: 'sedgeford', title: 'The Sedgeford Hunt', venue: 'Sedgeford Hall Estate' });
    expect(JSON.stringify(r.json)).not.toMatch(/stops|answer|clue/);
    expect((await call('GET', '/games/nope')).status).toBe(404);
  });
  it('team code or starter key → game', async () => {
    expect((await call('POST', '/lookup', { body: { code: 'rose 42' } })).json).toEqual({ slug: 'sedgeford', teamCode: 'ROSE-42' });
    expect((await call('POST', '/lookup', { body: { code: 'love' } })).json).toEqual({ slug: 'sedgeford', starterKey: 'LOVE' });
    expect((await call('POST', '/lookup', { body: { code: 'NOPE-1' } })).status).toBe(404);
  });
  it('bot (sample) team codes are not join codes', async () => {
    const bot = seedDB().teams.find((t) => t.bot)!;
    expect((await call('POST', '/lookup', { body: { code: bot.code } })).status).toBe(404);
  });
  it('old tag link → game', async () => {
    expect((await call('GET', '/tags/kit-01')).json).toEqual({ slug: 'sedgeford' });
    expect((await call('GET', '/tags/ZZZ-99')).status).toBe(404);
  });
});

describe('organiser sign-in', () => {
  it('pairs a TV through an authenticated phone, once, before expiry', async () => {
    const started = await call('POST', '/auth/remote', { body: {} });
    expect(started.status).toBe(201);
    const { id, verifier, displayCode } = started.json;
    expect(displayCode).toMatch(/^\d{6}$/);
    expect((await call('GET', `/auth/remote/${id}`)).json.displayCode).toBe(displayCode);
    expect((await call('POST', `/auth/remote/${id}/approve`, { body: {} })).status).toBe(401);
    expect((await call('POST', `/auth/remote/${id}/claim`, { body: { verifier: 'wrong' } })).json.status).toBe('expired');
    expect((await call('POST', `/auth/remote/${id}/claim`, { body: { verifier } })).json.status).toBe('pending');
    const phone = await login('owner@example.com');
    expect((await call('POST', `/auth/remote/${id}/approve`, { body: {}, cookie: phone })).status).toBe(200);
    expect((await call('POST', `/auth/remote/${id}/approve`, { body: {}, cookie: phone })).status).toBe(409);
    const claimed = await call('POST', `/auth/remote/${id}/claim`, { body: { verifier } });
    expect(claimed.json.status).toBe('approved');
    expect(claimed.setCookie).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    expect((await call('GET', '/auth/me', { cookie: claimed.setCookie.split(';')[0] })).json.organiser.email).toBe('owner@example.com');
    expect((await call('POST', `/auth/remote/${id}/claim`, { body: { verifier } })).json.status).toBe('expired');
    const second = (await call('POST', '/auth/remote', { body: {} })).json;
    await db.query("update remote_sign_ins set expires_at = now() - interval '1 second' where id = $1", [second.id]);
    expect((await call('POST', `/auth/remote/${second.id}/approve`, { body: {}, cookie: phone })).status).toBe(409);
    expect((await call('POST', `/auth/remote/${second.id}/claim`, { body: { verifier: second.verifier } })).json.status).toBe('expired');
  });
  it('sets an HttpOnly, Secure session cookie scoped to /api', async () => {
    const r = await call('POST', '/auth/login', { body: { email: 'OWNER@example.com', password: PW } });
    expect(r.status).toBe(200);
    expect(r.json.organiser).toMatchObject({ email: 'owner@example.com', name: 'Olive Owner' });
    expect(r.setCookie).toMatch(/cluehunt_session=.+; Max-Age=2592000; Path=\/api; HttpOnly; Secure; SameSite=Lax/);
    const cookie = r.setCookie.split(';')[0];
    expect((await call('GET', '/auth/me', { cookie })).json.organiser.email).toBe('owner@example.com');
    await call('POST', '/auth/logout', { cookie });
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(401);
  });
  it('refuses wrong passwords, then throttles', async () => {
    const as = (password: string) => call('POST', '/auth/login', { body: { email: 'nobody@example.com', password }, headers: { 'x-cluehunt-client-ip': '10.0.0.9' } });
    for (let i = 0; i < 3; i++) expect((await as('wrong password!')).status).toBe(401);
    expect((await as(PW)).status).toBe(429);
    // Another address and account aren't affected
    expect((await call('POST', '/auth/login', { body: { email: 'gm@example.com', password: PW }, headers: { 'x-cluehunt-client-ip': '10.0.0.10' } })).status).toBe(200);
  });
  it('ignores caller-supplied forwarding headers for throttling', async () => {
    const limited = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(2, 60_000) });
    const attempt = (fake: string) => limited.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': fake, 'x-forwarded-for': fake, 'x-cluehunt-client-ip': '10.0.0.11' },
      body: JSON.stringify({ email: 'nobody@example.com', password: 'wrong password' }),
    });
    expect((await attempt('1.1.1.1')).status).toBe(401);
    expect((await attempt('2.2.2.2')).status).toBe(401);
    expect((await attempt('3.3.3.3')).status).toBe(429);
  });
  it('organiser routes need a session', async () => {
    expect((await call('GET', '/organiser/games')).status).toBe(401);
  });
  it('blocks cross-site requests and non-JSON bodies', async () => {
    const login = JSON.stringify({ email: 'owner@example.com', password: PW });
    const post = (headers: Record<string, string>) => Promise.resolve(app.request('/api/auth/login', { method: 'POST', headers, body: login })).then((r) => r.status);
    expect(await post({ 'content-type': 'application/json', origin: 'https://evil.example' })).toBe(403);
    expect(await post({ 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' })).toBe(403);
    expect(await post({ 'content-type': 'text/plain' })).toBe(400);
    expect(await post({ 'content-type': 'application/json', origin: 'https://hunt.example', 'sec-fetch-site': 'same-origin' })).toBe(200);
  });
});

describe('accounts (site administrators)', () => {
  it('lets an administrator add accounts, emailed a setup link, and set their role', async () => {
    const owner = await login('owner@example.com'); // the first account: the site administrator
    const other = await login('other@example.com');
    expect((await call('GET', '/auth/accounts', { cookie: other })).status).toBe(403);
    expect((await call('POST', '/auth/accounts', { cookie: other, body: { email: 'x@example.com' } })).status).toBe(403);
    expect((await call('GET', '/auth/accounts')).status).toBe(401);

    const list = (await call('GET', '/auth/accounts', { cookie: owner })).json.accounts as { email: string; siteAdmin: boolean }[];
    expect(list.find((a) => a.email === 'owner@example.com')?.siteAdmin).toBe(true);

    expect((await call('POST', '/auth/accounts', { cookie: owner, body: { email: 'not an email' } })).status).toBe(400);
    expect((await call('POST', '/auth/accounts', { cookie: owner, body: { email: 'GM@example.com' } })).json.error).toMatch(/already an account/);

    const made = await call('POST', '/auth/accounts', { cookie: owner, body: { email: 'second-admin@example.com', name: 'Sam', siteAdmin: true } });
    expect(made.status).toBe(201);
    expect(made.json).toMatchObject({ emailed: true, organiser: { email: 'second-admin@example.com', name: 'Sam', siteAdmin: true } });
    expect(made.json.setupLink).toBeUndefined();
    const link = sent.at(-1)!;
    expect(link.to).toBe('second-admin@example.com');
    const token = new URL(link.link).searchParams.get('token')!;
    expect((await call('POST', '/auth/reset-password', { body: { token, password: PW } })).status).toBe(200);
    const sam = await login('second-admin@example.com');
    expect((await call('GET', '/auth/accounts', { cookie: sam })).status).toBe(200);

    // Roles: Sam steps down; the last administrator can't.
    const all = (await call('GET', '/auth/accounts', { cookie: owner })).json.accounts as { email: string; id: string }[];
    const id = (email: string) => all.find((a) => a.email === email)!.id;
    const down = await call('PUT', `/auth/accounts/${id('second-admin@example.com')}`, { cookie: owner, body: { siteAdmin: false } });
    expect(down.status).toBe(200);
    expect((await call('GET', '/auth/accounts', { cookie: sam })).status).toBe(403);
    const last = await call('PUT', `/auth/accounts/${id('owner@example.com')}`, { cookie: owner, body: { siteAdmin: false } });
    expect(last.status).toBe(400);
    expect(last.json.error).toMatch(/at least one administrator/);
    expect((await call('PUT', `/auth/accounts/${id('other@example.com')}`, { cookie: owner, body: { siteAdmin: 'yes' } })).status).toBe(400);
  });

  it('hands the administrator the setup link when the email can’t be sent', async () => {
    const failing = createApp(db, { publicUrl: 'https://hunt.example', sendPasswordResetEmail: async () => { throw new Error('no mail'); } });
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const owner = await login('owner@example.com');
      const r = await failing.request('/api/auth/accounts', { method: 'POST', headers: { 'content-type': 'application/json', cookie: owner }, body: JSON.stringify({ email: 'nomail@example.com' }) });
      expect(r.status).toBe(201);
      const out = await r.json();
      expect(out.emailed).toBe(false);
      expect(out.setupLink).toMatch(/^https:\/\/hunt\.example\/account\/reset\?token=/);
      expect(out.organiser.siteAdmin).toBe(false);
    } finally {
      errorLog.mockRestore();
    }
  });
});

describe('site settings: shared messages', () => {
  it('lets anyone read them, only site administrators change them, and goes back to the built-in ones', async () => {
    const first = await call('GET', '/site/messages');
    expect(first.status).toBe(200);
    expect(first.json.builtIn).toBe(true);
    expect(first.json.standard.some((m: { label: string }) => m.label === 'Try a hint')).toBe(true);
    expect(first.json.help.before).toContain('I can’t join or find my team');

    const owner = await login('owner@example.com');
    const other = await login('other@example.com');
    const mine = { standard: [{ id: 'dinner', for: 'all', label: 'Dinner', text: '  Dinner is   served. ' }, { id: 'x', for: 'team', label: 'Blank', text: ' ' }], help: { ...first.json.help, during: ['We’re lost'] } };
    expect((await call('PUT', '/site/messages', { cookie: other, body: mine })).status).toBe(403);
    expect((await call('PUT', '/site/messages', { body: mine })).status).toBe(403);

    const saved = await call('PUT', '/site/messages', { cookie: owner, body: mine });
    expect(saved.json).toMatchObject({ builtIn: false, standard: [{ id: 'dinner', for: 'all', label: 'Dinner', text: 'Dinner is served.' }], help: { during: ['We’re lost'] } });
    expect((await call('GET', '/site/messages')).json.standard).toHaveLength(1);

    const back = await call('PUT', '/site/messages', { cookie: owner, body: { reset: true } });
    expect(back.json).toMatchObject({ builtIn: true });
    expect((await call('GET', '/site/messages')).json).toEqual(first.json);
  });
});

describe('site settings: who runs the site', () => {
  it('starts blank, is public, and only site administrators change it', async () => {
    const first = await call('GET', '/site/privacy');
    expect(first.json).toMatchObject({ operatorName: '', contactEmail: '' });
    const owner = await login('owner@example.com');
    const other = await login('other@example.com');
    const mine = { operatorName: ' The Hunt Club ', contactEmail: 'hunts@example.com', deletionNote: 'We remove everything a month after each hunt.' };
    expect((await call('PUT', '/site/privacy', { body: mine })).status).toBe(401);
    expect((await call('PUT', '/site/privacy', { cookie: other, body: mine })).status).toBe(403);
    expect((await call('PUT', '/site/privacy', { cookie: owner, body: { ...mine, contactEmail: 'nope' } })).status).toBe(400);
    expect((await call('PUT', '/site/privacy', { cookie: owner, body: { ...mine, operatorName: ' ' } })).status).toBe(400);
    expect((await call('PUT', '/site/privacy', { cookie: owner, body: mine })).json).toEqual({ ...mine, operatorName: 'The Hunt Club' });
    expect((await call('GET', '/site/privacy')).json.contactEmail).toBe('hunts@example.com');
  });
});

describe('organiser password self-service', () => {
  it('lets only the site administrator edit the password rule', async () => {
    const owner = await login('owner@example.com');
    const other = await login('other@example.com');
    expect((await call('GET', '/auth/password-policy')).json).toEqual({ minLength: 15, maxLength: 200, requireLower: false, requireUpper: false, requireNumber: false, requireSymbol: false });
    expect((await call('PUT', '/auth/password-policy', { cookie: other, body: { minLength: 4 } })).status).toBe(403);
    expect((await call('PUT', '/auth/password-policy', { cookie: owner, body: { minLength: 3 } })).status).toBe(400);
    expect((await call('PUT', '/auth/password-policy', { cookie: owner, body: { minLength: 4 } })).json.minLength).toBe(4);
    expect((await call('GET', '/auth/password-policy')).json.minLength).toBe(4);
  });

  it('emails a one-use reset link without revealing whether an account exists', async () => {
    const oldSession = await login('testing@example.com');
    const unknown = await call('POST', '/auth/forgot-password', { body: { email: 'missing@example.com' } });
    const known = await call('POST', '/auth/forgot-password', { body: { email: 'testing@example.com' } });
    expect(known.json).toEqual(unknown.json);
    const link = sent.at(-1);
    expect(link?.to).toBe('testing@example.com');
    const token = new URL(link!.link).searchParams.get('token')!;
    expect(new URL(link!.link).origin).toBe('https://hunt.example');
    expect((await call('POST', '/auth/reset-password', { body: { token, password: 'easy' } })).status).toBe(200);
    expect((await call('POST', '/auth/reset-password', { body: { token, password: 'again' } })).status).toBe(400);
    expect((await call('GET', '/auth/me', { cookie: oldSession })).status).toBe(401);
    expect((await call('POST', '/auth/login', { body: { email: 'testing@example.com', password: 'easy' } })).status).toBe(200);
  });

  it('reports a delivery failure and permits a fresh reset request', async () => {
    const failed = createApp(db, {
      publicUrl: 'https://hunt.example',
      sendPasswordResetEmail: async () => { throw new Error('provider rejected email'); },
    });
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await failed.request('/api/auth/forgot-password', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'testing@example.com' }),
      });
      expect(response.status).toBe(503);
      expect((await response.json()).error).toMatch(/Could not send/);
      expect(errorLog).toHaveBeenCalledWith('Could not deliver password reset email', expect.any(Error));
      expect((await call('POST', '/auth/forgot-password', { body: { email: 'testing@example.com' } })).status).toBe(200);
    } finally {
      errorLog.mockRestore();
    }
  });

  it('keeps recent reset links valid until one resets the password', async () => {
    await addOrganiser(db, 'multi-reset@example.com', 'Reset Tester', PW);
    const before = sent.length;
    expect((await call('POST', '/auth/forgot-password', { body: { email: 'multi-reset@example.com' } })).status).toBe(200);
    expect((await call('POST', '/auth/forgot-password', { body: { email: 'multi-reset@example.com' } })).status).toBe(200);
    const first = new URL(sent[before].link).searchParams.get('token')!;
    const second = new URL(sent[before + 1].link).searchParams.get('token')!;
    expect((await call('POST', '/auth/reset-password', { body: { token: first, password: 'replacement password' } })).status).toBe(200);
    expect((await call('POST', '/auth/reset-password', { body: { token: second, password: 'another replacement password' } })).status).toBe(400);
    expect((await call('POST', '/auth/login', { body: { email: 'multi-reset@example.com', password: 'replacement password' } })).status).toBe(200);
  });

  it('changes the password and rotates sessions', async () => {
    const oldSession = await login('testing@example.com', 'easy');
    expect((await call('POST', '/auth/change-password', { cookie: oldSession, body: { currentPassword: 'wrong', newPassword: 'longer replacement password' } })).status).toBe(401);
    const changed = await call('POST', '/auth/change-password', { cookie: oldSession, body: { currentPassword: 'easy', newPassword: 'longer replacement password' } });
    expect(changed.status).toBe(200);
    expect((await call('GET', '/auth/me', { cookie: oldSession })).status).toBe(401);
    expect((await call('GET', '/auth/me', { cookie: changed.setCookie.split(';')[0] })).status).toBe(200);
    const owner = await login('owner@example.com');
    expect((await call('PUT', '/auth/password-policy', { cookie: owner, body: { minLength: 15 } })).status).toBe(200);
  });

  it('enforces the character classes the administrator switches on', async () => {
    const owner = await login('owner@example.com');
    const rule = await call('PUT', '/auth/password-policy', { cookie: owner, body: { minLength: 10, requireUpper: true, requireNumber: true, requireSymbol: true } });
    expect(rule.json).toEqual({ minLength: 10, maxLength: 200, requireLower: false, requireUpper: true, requireNumber: true, requireSymbol: true });
    // Left out of a later save, the classes stay as they were.
    expect((await call('PUT', '/auth/password-policy', { cookie: owner, body: { minLength: 12 } })).json.requireSymbol).toBe(true);

    const session = await login('testing@example.com', 'longer replacement password');
    const weak = await call('POST', '/auth/change-password', { cookie: session, body: { currentPassword: 'longer replacement password', newPassword: 'all lowercase words' } });
    expect(weak.status).toBe(400);
    expect(weak.json.error).toBe('The password needs an uppercase letter and a number.'); // the spaces are its symbols
    const strong = await call('POST', '/auth/change-password', { cookie: session, body: { currentPassword: 'longer replacement password', newPassword: 'Plenty-of-chars 42' } });
    expect(strong.status).toBe(200);

    // Accounts an administrator adds still get a setup link: their placeholder isn't checked.
    expect((await call('POST', '/auth/accounts', { cookie: owner, body: { email: 'strict@example.com' } })).status).toBe(201);
    const token = new URL(sent.at(-1)!.link).searchParams.get('token')!;
    expect((await call('POST', '/auth/reset-password', { body: { token, password: 'weakpassword1' } })).json.error).toMatch(/uppercase letter and a symbol/);
    expect((await call('POST', '/auth/reset-password', { body: { token, password: 'Strong enough 1' } })).status).toBe(200);

    expect((await call('PUT', '/auth/password-policy', { cookie: owner, body: { minLength: 15, requireUpper: false, requireNumber: false, requireSymbol: false } })).status).toBe(200);
  });
});

describe('organiser games', () => {
  let owner: string;
  let other: string;
  beforeAll(async () => {
    owner = await login('owner@example.com');
    other = await login('other@example.com');
  });

  it('lists my games with my role', async () => {
    const r = await call('GET', '/organiser/games', { cookie: owner });
    expect(r.json.games).toHaveLength(1);
    expect(r.json.games[0]).toMatchObject({ slug: 'sedgeford', role: 'owner', version: expect.any(Number) });
    // Where its live run is, for the games lists: the demo's sample run has started.
    expect(r.json.games[0].run).toMatchObject({ status: 'live', teams: expect.any(Number), players: expect.any(Number), startedAt: expect.any(Number) });
    expect(r.json.games[0].run.teams).toBeGreaterThan(0);
    expect((await call('GET', '/organiser/games', { cookie: other })).json.games).toEqual([]);
  });

  it('hides other people’s games', async () => {
    expect((await call('GET', '/organiser/games/sedgeford', { cookie: other })).status).toBe(404);
  });

  it('creates a game, suggesting a free slug, and refuses a taken one', async () => {
    const a = await call('POST', '/organiser/games', { cookie: other, body: { title: 'The Garden Party Hunt' } });
    expect(a.status).toBe(201);
    expect(a.json.slug).toBe('garden-party');
    const b = await call('POST', '/organiser/games', { cookie: other, body: { title: 'The Garden Party Hunt' } });
    expect(b.json.slug).toBe('garden-party-2');
    expect((await call('POST', '/organiser/games', { cookie: other, body: { title: 'X', slug: 'sedgeford' } })).status).toBe(409);
    expect((await call('GET', '/organiser/slugs/sedgeford', { cookie: other })).json).toMatchObject({ ok: false });
    expect((await call('GET', '/organiser/slugs/brand-new', { cookie: other })).json).toEqual({ ok: true, problem: null });
  });

  it('saves the draft, detects a conflicting save, publishes, then locks the slug', async () => {
    const d = (await call('GET', '/organiser/games/garden-party', { cookie: other })).json;
    expect(d.versions).toEqual([]);
    const hunt = { ...d.draft, title: 'Garden Party', venue: 'The Lawn' };
    const saved = await call('PUT', '/organiser/games/garden-party/draft', { cookie: other, body: { hunt, baseSavedAt: d.savedAt } });
    expect(saved.status).toBe(200);
    const stale = await call('PUT', '/organiser/games/garden-party/draft', { cookie: other, body: { hunt, baseSavedAt: d.savedAt } });
    expect(stale.status).toBe(409);
    expect((await call('PUT', '/organiser/games/garden-party/draft', { cookie: other, body: { hunt: { stops: [] } } })).status).toBe(400);

    expect((await call('GET', '/games/garden-party')).status).toBe(404); // not published yet
    expect((await call('PATCH', '/organiser/games/garden-party', { cookie: other, body: { slug: 'lawn-party' } })).status).toBe(200);
    expect((await call('POST', '/organiser/games/lawn-party/publish', { cookie: other })).json.version).toBe(1);
    expect((await call('GET', '/games/lawn-party')).json).toMatchObject({ title: 'Garden Party', venue: 'The Lawn', version: 1 });
    // A published game's link can change too: the old one stops working.
    expect((await call('PATCH', '/organiser/games/lawn-party', { cookie: other, body: { slug: 'garden-do' } })).status).toBe(200);
    expect((await call('GET', '/games/lawn-party')).status).toBe(404);
    expect((await call('GET', '/games/garden-do')).json).toMatchObject({ title: 'Garden Party', version: 1 });
    const list = (await call('GET', '/organiser/games', { cookie: other })).json.games;
    expect(list.find((g: { slug: string }) => g.slug === 'garden-do').title).toBe('Garden Party');
  });

  it('tags: owners and editors set them, everyone on the game sees them, players never do', async () => {
    const tagsOf = async (cookie: string, slug = 'sedgeford') => (await call('GET', '/organiser/games', { cookie })).json.games.find((g: { slug: string }) => g.slug === slug)?.tags;
    const put = (cookie: string, tags: unknown) => call('PUT', '/organiser/games/sedgeford/tags', { cookie, body: { tags } });
    expect(await tagsOf(owner)).toEqual([]);
    expect((await put(owner, [' #Christmas ', 'christmas', 'Big  house'])).json).toEqual({ tags: ['Christmas', 'Big house'] });
    expect(await tagsOf(owner)).toEqual(['Christmas', 'Big house']);
    expect((await put(owner, 'Christmas')).status).toBe(400);
    expect((await put(owner, ['x'.repeat(31)])).status).toBe(400);
    expect((await put(other, ['Mine'])).status).toBe(404);
    const gm = await login('gm@example.com');
    await call('PUT', '/organiser/games/sedgeford/members', { cookie: owner, body: { email: 'gm@example.com', role: 'gm' } });
    expect(await tagsOf(gm)).toEqual(['Christmas', 'Big house']);
    expect((await put(gm, [])).status).toBe(403);
    for (const path of ['/games/sedgeford', '/play/sedgeford']) expect(JSON.stringify((await call('GET', path)).json)).not.toContain('Big house');
    expect(await tagsOf(owner)).toEqual(['Christmas', 'Big house']);
    expect((await put(owner, [])).json).toEqual({ tags: [] });
  });

  it('roles: a games master can read but not edit; the last owner stays', async () => {
    expect((await call('PUT', '/organiser/games/sedgeford/members', { cookie: owner, body: { email: 'gm@example.com', role: 'gm' } })).status).toBe(200);
    const gm = await login('gm@example.com');
    const d = await call('GET', '/organiser/games/sedgeford', { cookie: gm });
    expect(d.json.game.role).toBe('gm');
    expect((await call('PUT', '/organiser/games/sedgeford/draft', { cookie: gm, body: { hunt: d.json.draft } })).status).toBe(403);
    expect((await call('POST', '/organiser/games/sedgeford/publish', { cookie: gm })).status).toBe(403);
    expect((await call('PUT', '/organiser/games/sedgeford/members', { cookie: owner, body: { email: 'owner@example.com', role: 'editor' } })).status).toBe(409);
    expect((await call('GET', '/organiser/games/sedgeford', { cookie: owner })).json.game.role).toBe('owner');
  });

  it('deletes a game (to the bin, bin.test.ts): owner only, after confirming its link', async () => {
    const gm = await login('gm@example.com');
    expect((await call('DELETE', '/organiser/games/sedgeford', { cookie: gm, body: { confirm: 'sedgeford' } })).status).toBe(403);
    expect((await call('DELETE', '/organiser/games/garden-party-2', { cookie: other, body: { confirm: 'garden-party' } })).status).toBe(400);
    expect((await call('DELETE', '/organiser/games/garden-party-2', { cookie: other })).status).toBe(400);
    const pic = await call('POST', '/organiser/games/garden-party-2/media', { cookie: other, body: { type: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' } });
    expect(pic.status).toBe(201);
    expect((await call('DELETE', '/organiser/games/garden-party-2', { cookie: other, body: { confirm: 'garden-party-2' } })).status).toBe(200);
    expect((await call('GET', '/organiser/games/garden-party-2', { cookie: other })).status).toBe(404);
    expect((await call('GET', pic.json.url.replace(/^\/api/, ''))).status).toBe(404); // its pictures went too
    expect((await call('GET', '/organiser/slugs/garden-party-2', { cookie: other })).json.ok).toBe(false); // kept while it's in the bin
    expect((await call('GET', '/organiser/games/sedgeford', { cookie: owner })).status).toBe(200);
  });
});

describe('play', () => {
  const sample = seedDB();
  it('a phone loads the published hunt and the live session', async () => {
    const r = await call('GET', '/play/sedgeford');
    expect(r.status).toBe(200);
    expect(r.json.hunt.stops).toEqual([]);
    expect(r.json.hunt.starterKey).toBe('');
    expect(sample.versions.at(-1)!.hunt.sitePlan).toBeTruthy();
    expect(r.json.hunt.sitePlan).toBeUndefined(); // organisers only
    expect(r.json.hunt.needs).toEqual(E.deviceNeeds(sample.versions.at(-1)!.hunt)); // what the join page asks the phone to allow
    const joined = await call('POST', '/play/sedgeford/join', { body: { name: 'Reader', mode: 'solo', starterKey: 'LOVE' } });
    const full = await call('GET', '/play/sedgeford', { headers: { authorization: `Bearer ${joined.json.token}` } });
    expect(full.json.hunt.stops.length).toBe(sample.versions.at(-1)!.hunt.stops.length);
    expect(full.json.hunt.sitePlan).toBeUndefined();
    expect(full.json.teams.length).toBeGreaterThan(0);
    expect(full.json.cursor).toBeGreaterThan(0);
    expect(full.json.teams.filter((t: { code: string }) => !!t.code)).toHaveLength(1);
    expect((await call('GET', '/play/garden-party')).status).toBe(404); // never published
  });

  it('two phones join the same team and see each other’s events', async () => {
    const team = sample.teams.find((t) => !t.bot && t.session === 'live')!;
    const a = await call('POST', '/play/sedgeford/join', { body: { name: 'Pat', mode: 'team', teamCode: team.code.toLowerCase(), starterKey: 'love' } });
    expect(a.status).toBe(201);
    expect(a.json.team.id).toBe(team.id);
    const auth = { authorization: `Bearer ${a.json.token}` };
    const before = (await call('GET', '/play/sedgeford', { headers: auth })).json.cursor;
    const b = await call('POST', '/play/sedgeford/join', { body: { name: 'Sam', mode: 'team', teamCode: team.code, starterKey: 'LOVE' } });
    expect(b.json.player.teamId).toBe(team.id);

    const ev = { id: 'e_phone_a_1', t: Date.now(), kind: 'found', session: 'live', teamId: team.id, playerId: a.json.player.id, stopId: sample.draft.stops[0].id, data: { code: sample.draft.stops[0].code } };
    const send = (events: unknown[], token = a.json.token) => call('POST', '/play/sedgeford/events', { body: { events }, headers: { authorization: `Bearer ${token}` } });
    expect((await send([ev])).json).toEqual({ stored: 1 });
    expect((await send([ev])).json).toEqual({ stored: 0 }); // a retry stores it once

    const seen = (await call('GET', `/play/sedgeford/events?after=${before}`, { headers: auth })).json;
    expect(seen.events.map((e: { kind: string }) => e.kind)).toEqual(['join', 'found']);
    expect(seen.players.map((p: { name: string }) => p.name)).toEqual(expect.arrayContaining(['Pat', 'Sam']));
    expect((await call('GET', `/play/sedgeford/events?after=${seen.cursor}`, { headers: auth })).json.events).toEqual([]);
  });

  it('solo players get their own team; bad joins are refused', async () => {
    const solo = await call('POST', '/play/sedgeford/join', { body: { name: 'Lone', mode: 'solo', starterKey: 'LOVE' } });
    expect(solo.json.team).toMatchObject({ name: 'Lone', code: expect.stringMatching(/^SOLO-/), session: 'live' });
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'X', mode: 'solo', starterKey: 'NOPE' } })).status).toBe(400);
    expect((await call('POST', '/play/sedgeford/join', { body: { name: '', mode: 'solo', starterKey: 'LOVE' } })).status).toBe(400);
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'X', mode: 'team', teamCode: 'ZZZ-0', starterKey: 'LOVE' } })).status).toBe(400);
    const bot = sample.teams.find((t) => t.bot)!;
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'X', mode: 'team', teamCode: bot.code, starterKey: 'LOVE' } })).status).toBe(400);
  });

  it('a solo player carries on from a new phone with their own code, keeping their progress', async () => {
    const first = (await call('POST', '/play/sedgeford/join', { body: { name: 'Roamer', mode: 'solo', starterKey: 'LOVE' } })).json;
    const stop = sample.draft.stops[0];
    const found = { id: 'e_roamer_found', t: Date.now(), kind: 'found', session: 'live', teamId: first.team.id, playerId: first.player.id, stopId: stop.id, data: { code: stop.code } };
    expect((await call('POST', '/play/sedgeford/events', { body: { events: [found] }, headers: { authorization: `Bearer ${first.token}` } })).status).toBe(200);

    // New browser: no starter key, the code typed loosely, any name.
    const again = await call('POST', '/play/sedgeford/join', { body: { name: 'roamer', mode: 'rejoin', teamCode: first.team.code.toLowerCase().replace('-', ' ') } });
    expect(again.status).toBe(201);
    expect(again.json.player.id).toBe(first.player.id);
    expect(again.json.team.id).toBe(first.team.id);
    const snap = (await call('GET', '/play/sedgeford', { headers: { authorization: `Bearer ${again.json.token}` } })).json;
    expect(snap.events.some((e: { id: string }) => e.id === 'e_roamer_found')).toBe(true);
    expect(snap.players.filter((p: { teamId: string }) => p.teamId === first.team.id)).toHaveLength(1);
    // The old phone's token is replaced.
    expect((await call('GET', '/play/sedgeford', { headers: { authorization: `Bearer ${first.token}` } })).status).toBe(403);
  });

  it('a team player rejoins with the team code and no starter key; bad codes are refused', async () => {
    const team = sample.teams.find((t) => !t.bot && t.session === 'live')!;
    const r = await call('POST', '/play/sedgeford/join', { body: { name: 'Back again', mode: 'rejoin', teamCode: team.code } });
    expect(r.status).toBe(201);
    expect(r.json.team.id).toBe(team.id);
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'X', mode: 'rejoin', teamCode: 'SOLO-000000' } })).status).toBe(400);
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'X', mode: 'rejoin', teamCode: '' } })).status).toBe(400);
    const bot = sample.teams.find((t) => t.bot)!;
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'X', mode: 'rejoin', teamCode: bot.code } })).status).toBe(400);
  });

  it('sends phones a sealed hunt: no answers, digits or combination; a GM unlock carries its digit', async () => {
    const joined = (await call('POST', '/play/sedgeford/join', { body: { name: 'Snoop', mode: 'solo', starterKey: 'LOVE' } })).json;
    const headers = { authorization: `Bearer ${joined.token}` };
    const snap = (await call('GET', '/play/sedgeford', { headers })).json;
    const hunt = snap.hunt;
    expect(hunt.seal).toMatchObject({ salt: expect.any(String), combo: expect.stringMatching(/^[0-9a-f]{64}$/) });
    for (const s of hunt.stops) {
      expect(s.digit).toBeUndefined();
      if (s.answer) expect(s.answer).toMatchObject({ value: '', hashes: [expect.stringMatching(/^[0-9a-f]{64}$/)] });
    }
    // Hashes, ids and the salt are random and may hold any four digits: look outside them.
    expect(JSON.stringify(hunt).replaceAll(hunt.seal.salt, '').replace(/[0-9a-f-]{16,}/g, '')).not.toContain('7319');
    // The organiser still sees the real hunt.
    const owner = await login('owner@example.com');
    const full = (await call('GET', '/organiser/games/sedgeford', { cookie: owner })).json;
    expect(full.draft.stops.some((s: { digit?: number }) => s.digit !== undefined)).toBe(true);
    // A GM unlock of a digit stop tells this team's phone the digit (and no one else's).
    const digitStop = sample.draft.stops.find((s) => s.digit !== undefined)!;
    const unlock = { id: 'e_gm_unlock_digit', t: Date.now(), kind: 'gm_unlock', session: 'live', teamId: joined.team.id, stopId: digitStop.id, data: { reason: 'test' } };
    expect((await call('POST', '/organiser/games/sedgeford/events', { cookie: owner, body: { events: [unlock] } })).status).toBe(200);
    const mine = (await call('GET', `/play/sedgeford/events?after=${snap.cursor}`, { headers })).json.events;
    expect(mine.find((e: { id: string }) => e.id === unlock.id).data.digit).toBe(digitStop.digit);
    const other = (await call('POST', '/play/sedgeford/join', { body: { name: 'Other', mode: 'solo', starterKey: 'LOVE' } })).json;
    const theirs = (await call('GET', `/play/sedgeford/events?after=${snap.cursor}`, { headers: { authorization: `Bearer ${other.token}` } })).json.events;
    expect(theirs.find((e: { id: string }) => e.id === unlock.id).data).toBeUndefined();
  });

  it('checks phase windows at the phone’s time, within a limited grace', async () => {
    const owner = await login('owner@example.com');
    const H = 3_600_000;
    const local = (t: number) => {
      const d = new Date(t);
      const p = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
    };
    const now = Date.now();
    const hunt = seedHunt(now);
    // Stop 1 was open from 10 h ago until 4 h ago, and is closed now.
    hunt.phases = [{ id: 'early', name: 'Early', start: local(now - 10 * H), end: local(now - 4 * H), beforeMsg: '', betweenMsg: '', afterMsg: '' }];
    hunt.stops = hunt.stops.map((s, i) => ({ ...s, phaseId: i === 0 ? 'early' : undefined, challenge: i === 0 ? undefined : s.challenge }));
    const made = await call('POST', '/organiser/games', { cookie: owner, body: { title: 'Phase Check', slug: 'phase-check', hunt } });
    expect(made.status).toBe(201);
    expect((await call('POST', '/organiser/games/phase-check/publish', { cookie: owner })).status).toBe(201);
    expect((await call('POST', '/organiser/games/phase-check/events', { cookie: owner, body: { events: [{ id: 'e_pc_wave', t: now - 9 * H, kind: 'wave', session: 'live', data: { n: 1 } }] } })).status).toBe(200);
    const joined = (await call('POST', '/play/phase-check/join', { body: { name: 'Late', mode: 'solo', starterKey: hunt.starterKey } })).json;
    const stop = hunt.stops[0];
    const found = (id: string, t: number) => ({ id, t, kind: 'found', session: 'live', teamId: joined.team.id, playerId: joined.player.id, stopId: stop.id, data: { code: stop.code } });
    const send = async (e: unknown) => (await call('POST', '/play/phase-check/events', { body: { events: [e] }, headers: { authorization: `Bearer ${joined.token}` } })).json;
    // Now: closed. Recorded 5 h ago: really open, but further back than the grace allows.
    expect(await send(found('e_pc_now', now))).toEqual({ stored: 0, rejected: ['e_pc_now'] });
    expect(await send(found('e_pc_old', now - 5 * H))).toEqual({ stored: 0, rejected: ['e_pc_old'] });
    // A phone that came back from a dead spot within the grace still counts.
    const hunt2 = { ...hunt, phases: [{ ...hunt.phases![0], end: local(now - H) }] };
    const d = (await call('GET', '/organiser/games/phase-check', { cookie: owner })).json;
    expect((await call('PUT', '/organiser/games/phase-check/draft', { cookie: owner, body: { hunt: hunt2, baseSavedAt: d.savedAt } })).status).toBe(200);
    expect((await call('POST', '/organiser/games/phase-check/publish', { cookie: owner })).status).toBe(201);
    expect(await send(found('e_pc_dead_spot', now - 2 * H))).toEqual({ stored: 1 });
  });

  it('holds a checked checkpoint for the Games Master, and shares points with every phone', async () => {
    const owner = await login('owner@example.com');
    const hunt = seedHunt();
    hunt.phases = [];
    const stop = { ...hunt.stops[0], gmCheck: true, challenge: undefined, answer: undefined };
    hunt.stops = [stop, ...hunt.stops.slice(1)];
    expect((await call('POST', '/organiser/games', { cookie: owner, body: { title: 'GM Check', slug: 'gm-check', hunt } })).status).toBe(201);
    expect((await call('POST', '/organiser/games/gm-check/publish', { cookie: owner })).status).toBe(201);
    const gmEvents = (events: unknown[]) => call('POST', '/organiser/games/gm-check/events', { cookie: owner, body: { events } });
    expect((await gmEvents([{ id: 'e_gc_wave', t: Date.now(), kind: 'wave', session: 'live', data: { n: 1 } }])).status).toBe(200);
    const a = (await call('POST', '/play/gm-check/join', { body: { name: 'Ann', mode: 'solo', starterKey: hunt.starterKey } })).json;
    const b = (await call('POST', '/play/gm-check/join', { body: { name: 'Bob', mode: 'solo', starterKey: hunt.starterKey } })).json;
    const base = { session: 'live', teamId: a.team.id, playerId: a.player.id, stopId: stop.id };
    const send = async (events: unknown[]) => (await call('POST', '/play/gm-check/events', { body: { events }, headers: { authorization: `Bearer ${a.token}` } })).json;
    expect(await send([{ ...base, id: 'e_gc_found', t: Date.now(), kind: 'found', data: { code: stop.code } }, { ...base, id: 'e_gc_solved', t: Date.now(), kind: 'solved' }])).toEqual({ stored: 2 });
    // Waiting: a second solve isn't taken, and a phone can't approve itself.
    expect(await send([{ ...base, id: 'e_gc_solved2', t: Date.now(), kind: 'solved' }])).toEqual({ stored: 0, rejected: ['e_gc_solved2'] });
    expect((await call('POST', '/play/gm-check/events', { body: { events: [{ ...base, id: 'e_gc_self', t: Date.now(), kind: 'gm_approve' }] }, headers: { authorization: `Bearer ${a.token}` } })).status).toBe(400);
    const next = hunt.stops[1];
    expect(await send([{ ...base, stopId: next.id, id: 'e_gc_early', t: Date.now(), kind: 'found', data: { code: next.code } }])).toEqual({ stored: 0, rejected: ['e_gc_early'] });
    // Points must be a whole number for a team.
    expect((await gmEvents([{ id: 'e_gc_bad', t: Date.now(), kind: 'gm_points', session: 'live', teamId: a.team.id, data: { pts: 2.5 } }])).status).toBe(400);
    expect((await gmEvents([{ id: 'e_gc_noteam', t: Date.now(), kind: 'gm_points', session: 'live', data: { pts: 5 } }])).status).toBe(400);
    expect((await gmEvents([
      { id: 'e_gc_approve', t: Date.now(), kind: 'gm_approve', session: 'live', teamId: a.team.id, stopId: stop.id },
      { id: 'e_gc_pts', t: Date.now(), kind: 'gm_points', session: 'live', teamId: a.team.id, data: { pts: 7, reason: 'Tidy desk' } },
    ])).status).toBe(200);
    // The team's own phone sees the reason; another team's sees the approval and the points, not why.
    const mine = (await call('GET', '/play/gm-check/events?after=0', { headers: { authorization: `Bearer ${a.token}` } })).json.events;
    expect(mine.find((e: { id: string }) => e.id === 'e_gc_pts').data).toEqual({ pts: 7, reason: 'Tidy desk' });
    const theirs = (await call('GET', '/play/gm-check/events?after=0', { headers: { authorization: `Bearer ${b.token}` } })).json.events;
    expect(theirs.find((e: { id: string }) => e.id === 'e_gc_pts').data).toEqual({ pts: 7 });
    expect(theirs.some((e: { id: string }) => e.id === 'e_gc_approve')).toBe(true);
    // Moved on: the next checkpoint's found is accepted.
    expect(await send([{ ...base, stopId: next.id, id: 'e_gc_next', t: Date.now(), kind: 'found', data: { code: next.code } }])).toEqual({ stored: 1 });
  });

  it('fetches web pictures only for editors, only public https addresses', async () => {
    const owner = await login('owner@example.com');
    const ask = (url: string, cookie?: string) => call('POST', '/organiser/games/sedgeford/web-picture', { cookie, body: { url } });
    expect((await ask('https://example.com/a.jpg')).status).toBe(401);
    const gm = await login('gm@example.com');
    expect((await ask('https://example.com/a.jpg', gm)).status).toBe(403);
    for (const bad of ['http://example.com/a.jpg', 'file:///etc/passwd', 'https://127.0.0.1/a.jpg', 'https://[::1]/a.jpg', 'https://10.0.0.5/a.jpg', 'https://169.254.169.254/latest', 'https://user:pw@example.com/a.jpg', 'https://example.com:8443/a.jpg', 'https://localhost/a.jpg', 'not a url']) {
      const r = await ask(bad, owner);
      expect([r.status, bad]).toEqual([400, bad]);
    }
  });

  it('stores pictures for editors and serves them to organisers who can open the game, cached forever', async () => {
    const owner = await login('owner@example.com');
    // A 1×1 PNG.
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const up = await call('POST', '/organiser/games/sedgeford/media', { cookie: owner, body: { type: 'image/png', data: png } });
    expect(up.status).toBe(201);
    expect(up.json.url).toMatch(/^\/api\/media\/m_[0-9a-f-]{36}$/);
    // Not in a published version yet, so not for players: organisers who can open the game only.
    expect((await app.request(up.json.url)).status).toBe(404);
    expect((await app.request(up.json.url, { headers: { cookie: await login('other@example.com') } })).status).toBe(404);
    const res = await app.request(up.json.url, { headers: { cookie: owner } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    expect(Buffer.from(await res.arrayBuffer()).toString('base64')).toBe(png);
    // Wrong type, a lie about the type, too big, not signed in, not an editor, unknown id.
    expect((await call('POST', '/organiser/games/sedgeford/media', { cookie: owner, body: { type: 'image/gif', data: png } })).status).toBe(400);
    expect((await call('POST', '/organiser/games/sedgeford/media', { cookie: owner, body: { type: 'image/jpeg', data: png } })).status).toBe(400);
    expect((await call('POST', '/organiser/games/sedgeford/media', { cookie: owner, body: { type: 'image/png', data: Buffer.alloc(1_600_000, 1).toString('base64') } })).status).toBe(400);
    expect((await call('POST', '/organiser/games/sedgeford/media', { body: { type: 'image/png', data: png } })).status).toBe(401);
    const gm = await login('gm@example.com');
    expect((await call('POST', '/organiser/games/sedgeford/media', { cookie: gm, body: { type: 'image/png', data: png } })).status).toBe(403);
    expect((await app.request('/api/media/m_00000000-0000-0000-0000-000000000000')).status).toBe(404);
    expect((await app.request('/api/media/..%2Fetc%2Fpasswd')).status).toBe(404);
  });

  it('stores a PDF printable, and keeps one that comes inside a saved draft as an upload', async () => {
    const owner = await login('owner@example.com');
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n').toString('base64');
    const up = await call('POST', '/organiser/games/sedgeford/media', { cookie: owner, body: { type: 'application/pdf', data: pdf } });
    expect(up.status).toBe(201);
    const res = await app.request(up.json.url, { headers: { cookie: owner } });
    expect([res.status, res.headers.get('content-type')]).toEqual([200, 'application/pdf']);
    // A picture can't claim to be a PDF, nor a PDF a picture; a PDF over 5 MB is refused.
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    expect((await call('POST', '/organiser/games/sedgeford/media', { cookie: owner, body: { type: 'application/pdf', data: png } })).status).toBe(400);
    expect((await call('POST', '/organiser/games/sedgeford/media', { cookie: owner, body: { type: 'image/png', data: pdf } })).status).toBe(400);
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5_100_000, 32)]).toString('base64');
    expect((await call('POST', '/organiser/games/sedgeford/media', { cookie: owner, body: { type: 'application/pdf', data: big } })).status).toBe(400);

    // A hunt file's printable carries its PDF and page inline: saving stores both as uploads.
    const d = await call('GET', '/organiser/games/sedgeford', { cookie: owner });
    const hunt = { ...d.json.draft, printables: [{ label: 'How to play', path: `data:application/pdf;base64,${pdf}`, fileName: 'how-to-play.pdf', pack: 'player', perTeam: true, pages: [{ src: `data:image/png;base64,${png}`, w: 148, h: 210 }] }] };
    const saved = await call('PUT', '/organiser/games/sedgeford/draft', { cookie: owner, body: { hunt, baseSavedAt: d.json.savedAt } });
    expect(saved.status).toBe(200);
    const after = (await call('GET', '/organiser/games/sedgeford', { cookie: owner })).json.draft.printables[0];
    expect(after).toMatchObject({ label: 'How to play', fileName: 'how-to-play.pdf', pack: 'player', perTeam: true, pages: [{ w: 148, h: 210 }] });
    expect(after.path).toMatch(/^\/api\/media\/m_/);
    expect(after.pages[0].src).toMatch(/^\/api\/media\/m_/);
    expect((await app.request(after.path, { headers: { cookie: owner } })).headers.get('content-type')).toBe('application/pdf');
  });

  it('streams a change notice to organiser devices when a phone writes', async () => {
    const gm = await login('gm@example.com');
    const ac = new AbortController();
    const res = await app.request('/api/organiser/games/sedgeford/stream', { headers: { cookie: gm }, signal: ac.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    expect(res.headers.get('cache-control')).not.toBe('no-store');
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let got = '';
    const until = async (word: string) => {
      const stop = Date.now() + 3000;
      while (!got.includes(word) && Date.now() < stop) got += dec.decode((await reader.read()).value ?? new Uint8Array());
      return got.includes(word);
    };
    expect(await until('event: hello')).toBe(true);
    expect(got).not.toContain('event: change');
    // A phone joins: the console hears about it.
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'Streamer', mode: 'solo', starterKey: 'LOVE' } })).status).toBe(201);
    expect(await until('event: change')).toBe(true);
    ac.abort();
    await reader.cancel().catch(() => {});
    // Signed out, or not a member: no stream.
    expect((await call('GET', '/organiser/games/sedgeford/stream')).status).toBe(401);
  });

  it('a phone may only record its own team’s player events', async () => {
    const me = (await call('POST', '/play/sedgeford/join', { body: { name: 'Eve', mode: 'solo', starterKey: 'LOVE' } })).json;
    const base = { t: Date.now(), session: 'live', teamId: me.team.id, playerId: me.player.id };
    const send = (events: unknown[], token: string | null = me.token) =>
      call('POST', '/play/sedgeford/events', { body: { events }, headers: token ? { authorization: `Bearer ${token}` } : {} });
    expect((await send([{ ...base, id: 'e_eve_1', kind: 'hint' }], null)).status).toBe(403);
    expect((await send([{ ...base, id: 'e_eve_1', kind: 'hint' }], 'forged')).status).toBe(403);
    expect((await send([{ ...base, id: 'e_eve_1', kind: 'gm_unlock' }])).status).toBe(400);
    expect((await send([{ ...base, id: 'e_eve_1', kind: 'hint', teamId: sample.teams[0].id }])).status).toBe(400);
    expect((await send([{ ...base, id: 'e_eve_1', kind: 'hint', data: { x: 'y'.repeat(5000) } }])).status).toBe(400);
    expect((await send([{ ...base, id: 'e_eve_1', kind: 'hint' }])).json).toEqual({ stored: 1 });
  });

  it('checks progress on the server and revokes a phone token on leave', async () => {
    const joined = (await call('POST', '/play/sedgeford/join', { body: { name: 'Verifier', mode: 'solo', starterKey: 'LOVE' } })).json;
    const headers = { authorization: `Bearer ${joined.token}` };
    const stop = sample.draft.stops[0];
    const base = { t: 1, session: 'live', teamId: joined.team.id, playerId: joined.player.id, stopId: stop.id };
    const send = (event: unknown) => call('POST', '/play/sedgeford/events', { body: { events: [event] }, headers });
    expect((await send({ ...base, id: 'e_forged_solve', kind: 'solved' })).json).toEqual({ stored: 0, rejected: ['e_forged_solve'] });
    expect((await send({ ...base, id: 'e_wrong_code', kind: 'found', data: { code: 'BAD-00' } })).json).toEqual({ stored: 0, rejected: ['e_wrong_code'] });
    expect((await send({ ...base, id: 'e_valid_found', kind: 'found', data: { code: stop.code } })).status).toBe(200);
    expect((await send({ ...base, id: 'e_valid_solved', kind: 'solved' })).status).toBe(200);
    const own = await call('GET', '/play/sedgeford', { headers });
    expect(own.json.events.find((e: { id: string }) => e.id === 'e_valid_solved').t).toBeGreaterThan(1);
    expect((await call('POST', '/play/sedgeford/leave', { headers })).status).toBe(200);
    expect((await call('GET', '/play/sedgeford', { headers })).status).toBe(403);
    expect((await send({ ...base, id: 'e_after_leave', kind: 'hint' })).status).toBe(403);
  });

  it('keeps other teams’ codes, help requests and messages private', async () => {
    const a = (await call('POST', '/play/sedgeford/join', { body: { name: 'Alpha', mode: 'solo', starterKey: 'LOVE' } })).json;
    const b = (await call('POST', '/play/sedgeford/join', { body: { name: 'Beta', mode: 'solo', starterKey: 'LOVE' } })).json;
    const event = { id: 'e_private_help', t: Date.now(), kind: 'help', session: 'live', teamId: a.team.id, playerId: a.player.id, data: { text: 'Private request' } };
    expect((await call('POST', '/play/sedgeford/events', { headers: { authorization: `Bearer ${a.token}` }, body: { events: [event] } })).status).toBe(200);
    const other = await call('GET', '/play/sedgeford', { headers: { authorization: `Bearer ${b.token}` } });
    expect(other.json.teams.find((t: { id: string }) => t.id === a.team.id).code).toBe('');
    expect(other.json.events.some((e: { id: string }) => e.id === event.id)).toBe(false);
    expect((await call('GET', '/play/sedgeford/events')).status).toBe(403);
  });

  it('keeps team positions only when the hunt shares them, at most one a team every 40 s, and from other teams', async () => {
    const a = (await call('POST', '/play/sedgeford/join', { body: { name: 'Walker', mode: 'solo', starterKey: 'LOVE' } })).json;
    const b = (await call('POST', '/play/sedgeford/join', { body: { name: 'Watcher', mode: 'solo', starterKey: 'LOVE' } })).json;
    const where = (id: string) => ({ id, t: Date.now(), kind: 'where', session: 'live', teamId: a.team.id, playerId: a.player.id, data: { lat: 52.94, lng: 0.55, acc: 9, extra: 'dropped' } });
    const send = async (id: string) => (await call('POST', '/play/sedgeford/events', { headers: { authorization: `Bearer ${a.token}` }, body: { events: [where(id)] } })).json;
    expect(await send('e_where_off')).toEqual({ stored: 0, rejected: ['e_where_off'] });
    await db.query(`update hunt_versions set hunt = jsonb_set(hunt, '{trackTeams}', 'true') where game_id = (select id from games where slug = 'sedgeford')`);
    expect(await send('e_where_1')).toEqual({ stored: 1 });
    expect(await send('e_where_2')).toEqual({ stored: 0, rejected: ['e_where_2'] }); // too soon after the last
    const own = (await call('GET', '/play/sedgeford', { headers: { authorization: `Bearer ${a.token}` } })).json;
    expect(own.events.find((e: { id: string }) => e.id === 'e_where_1').data).toEqual({ lat: 52.94, lng: 0.55, acc: 9 });
    const other = (await call('GET', '/play/sedgeford', { headers: { authorization: `Bearer ${b.token}` } })).json;
    expect(other.events.some((e: { id: string }) => e.id === 'e_where_1')).toBe(false);
    await db.query(`update hunt_versions set hunt = hunt - 'trackTeams' where game_id = (select id from games where slug = 'sedgeford')`);
  });

  it('lets a Games Master revoke a player token', async () => {
    const joined = (await call('POST', '/play/sedgeford/join', { body: { name: 'Revoke me', mode: 'solo', starterKey: 'LOVE' } })).json;
    const owner = await login('owner@example.com');
    expect((await call('POST', `/organiser/games/sedgeford/players/${joined.player.id}/revoke`, { cookie: owner })).status).toBe(200);
    expect((await call('GET', '/play/sedgeford', { headers: { authorization: `Bearer ${joined.token}` } })).status).toBe(403);
  });

  it('asks before a second solo player with the same name, and carries on by name or SOLO code', async () => {
    const first = (await call('POST', '/play/sedgeford/join', { body: { name: 'Twin Steve', mode: 'solo', starterKey: 'LOVE' } })).json;
    const again = await call('POST', '/play/sedgeford/join', { body: { name: ' twin steve ', mode: 'solo', starterKey: 'LOVE' } });
    expect(again.status).toBe(409);
    expect(again.json.error).toMatch(/already playing/);
    // A wrong starter key is refused first, so names can't be probed without it.
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'Twin Steve', mode: 'solo', starterKey: 'NOPE' } })).status).toBe(400);
    const back = (await call('POST', '/play/sedgeford/join', { body: { name: 'Twin Steve', mode: 'rejoin', teamCode: first.team.code } })).json;
    expect([back.player.id, back.team.id]).toEqual([first.player.id, first.team.id]);
    // "That's me": the name and starter key carry on as the same player, no SOLO code needed; the old phone is signed out.
    const me = await call('POST', '/play/sedgeford/join', { body: { name: 'twin steve', mode: 'solo', starterKey: 'LOVE', carryOn: true } });
    expect(me.status).toBe(201);
    expect([me.json.player.id, me.json.team.id]).toEqual([first.player.id, first.team.id]);
    expect((await call('GET', '/play/sedgeford', { headers: { authorization: `Bearer ${back.token}` } })).status).toBe(403);
    expect((await call('GET', '/play/sedgeford', { headers: { authorization: `Bearer ${me.json.token}` } })).status).toBe(200);
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'Twin Steve', mode: 'solo', starterKey: 'NOPE', carryOn: true } })).status).toBe(400);
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'Nobody Yet', mode: 'solo', starterKey: 'LOVE', carryOn: true } })).status).toBe(400);
    const other = await call('POST', '/play/sedgeford/join', { body: { name: 'Twin Steve', mode: 'solo', starterKey: 'LOVE', newPlayer: true } });
    expect(other.status).toBe(201);
    expect(other.json.team.id).not.toBe(first.team.id);
  });

  it('lets a Games Master remove a duplicate player and their empty solo team', async () => {
    const owner = await login('owner@example.com');
    const dup = (await call('POST', '/play/sedgeford/join', { body: { name: 'Duplicate', mode: 'solo', starterKey: 'LOVE' } })).json;
    const headers = { authorization: `Bearer ${dup.token}` };
    await call('POST', '/play/sedgeford/events', { headers, body: { events: [{ id: 'e_dup_hint', t: Date.now(), kind: 'hint', session: 'live', teamId: dup.team.id, playerId: dup.player.id, stopId: sample.draft.stops[0].id }] } });
    const r = await call('POST', `/organiser/games/sedgeford/players/${dup.player.id}/remove`, { cookie: owner });
    expect(r.json).toEqual({ ok: true, teamRemoved: true });
    expect((await call('GET', '/play/sedgeford', { headers })).status).toBe(403);
    const sync = (await call('GET', '/organiser/games/sedgeford/sync?after=0', { cookie: owner })).json;
    expect(sync.teams.some((t: { id: string }) => t.id === dup.team.id)).toBe(false);
    expect(sync.players.some((p: { id: string }) => p.id === dup.player.id)).toBe(false);
    expect(sync.events.some((e: { teamId?: string }) => e.teamId === dup.team.id)).toBe(false);
    expect((await call('POST', `/organiser/games/sedgeford/players/${dup.player.id}/remove`, { cookie: owner })).status).toBe(404);
    // A real team keeps its progress when one of its players goes.
    const team = { id: 't_keepers', name: 'Keepers', code: 'KEEPERS-TEAM-01', wave: 1, session: 'live' };
    expect((await call('PUT', '/organiser/games/sedgeford/teams', { cookie: owner, body: { teams: [team] } })).status).toBe(200);
    const mate = (await call('POST', '/play/sedgeford/join', { body: { name: 'Mate', mode: 'team', teamCode: team.code, starterKey: 'LOVE' } })).json;
    expect((await call('POST', `/organiser/games/sedgeford/players/${mate.player.id}/remove`, { cookie: owner })).json).toEqual({ ok: true, teamRemoved: false });
  });
});

describe('organiser devices sync', () => {
  let owner: string;
  let crew: string;
  const sample = seedDB();
  beforeAll(async () => {
    owner = await login('owner@example.com');
    await call('PUT', '/organiser/games/sedgeford/members', { cookie: owner, body: { email: 'other@example.com', role: 'crew' } });
    crew = await login('other@example.com');
  });

  it('first sync sends everything; later ones only what changed', async () => {
    const full = (await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json;
    expect(full.game.role).toBe('owner');
    expect(full.draft.title).toBe('The Sedgeford Hunt');
    expect(full.latest.version).toBe(1);
    expect(full.state.setup.length).toBe(sample.setup.length);
    expect(full.teams.length).toBeGreaterThanOrEqual(sample.teams.length);
    const q = `after=${full.cursor}&savedAt=${encodeURIComponent(full.savedAt)}&version=1&stateAt=${encodeURIComponent(full.stateAt)}`;
    const again = (await call('GET', `/organiser/games/sedgeford/sync?${q}`, { cookie: owner })).json;
    expect(again.draft).toBeUndefined();
    expect(again.latest).toBeUndefined();
    expect(again.state).toBeUndefined();
    expect(again.events).toEqual([]);
  });

  it('the setup role (crew) updates setup items, the kit list and stop locations, but nothing else', async () => {
    const before = (await call('GET', '/organiser/games/sedgeford/sync', { cookie: crew })).json;
    const item = { ...before.state.setup[0], status: 'Placed', placedAt: 1 };
    const other = before.state.setup[1];
    expect((await call('PUT', '/organiser/games/sedgeford/state', { cookie: crew, body: { setup: [item] } })).status).toBe(200);
    const kit = before.state.kit.map((k: { packed: boolean }) => ({ ...k, packed: true }));
    expect((await call('PUT', '/organiser/games/sedgeford/state', { cookie: crew, body: { kit } })).status).toBe(200);
    expect((await call('PUT', '/organiser/games/sedgeford/state', { cookie: crew, body: { rehearsal: [] } })).status).toBe(403);
    const after = (await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json;
    expect(after.stateAt).not.toBe(before.stateAt);
    expect(after.state.setup[0]).toMatchObject({ id: item.id, status: 'Placed' });
    expect(after.state.setup[1]).toEqual(other); // merged by item, not replaced

    const stop = before.draft.stops[0].id;
    const r = await call('PUT', `/organiser/games/sedgeford/stops/${stop}/gps`, { cookie: crew, body: { gps: { lat: 52.9, lng: 0.6, acc: 4, by: 'setup' } } });
    expect(r.status).toBe(200);
    expect(r.json.savedAt).not.toBe(before.savedAt);
    const d = (await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json.draft;
    expect(d.stops[0].gps).toMatchObject({ lat: 52.9, by: 'setup' });
    expect((await call('PUT', '/organiser/games/sedgeford/draft', { cookie: crew, body: { hunt: d } })).status).toBe(403);
    expect((await call('PUT', '/organiser/games/sedgeford/teams', { cookie: crew, body: { teams: [] } })).status).toBe(403);
  });

  it('teams, Games Master events and clearing test data', async () => {
    expect((await call('PUT', '/organiser/games/sedgeford/teams', { cookie: owner, body: { teams: [{ id: 't_weak_live', name: 'Weak', code: 'WEAK-01', wave: 1, session: 'live' }] } })).status).toBe(400);
    expect((await call('PUT', '/organiser/games/sedgeford/teams', { cookie: owner, body: { teams: [{ id: 't_strong_live', name: 'Strong', code: 'STRG-ABCDEFGH', wave: 1, session: 'live' }] } })).status).toBe(200);
    const t = { id: 't_test_a', name: 'Test team A', code: 'TEST-A-ABCD-EFGH', wave: 1, session: 'test' };
    // Phones join test teams too, so their codes are as long as live ones.
    expect((await call('PUT', '/organiser/games/sedgeford/teams', { cookie: owner, body: { teams: [{ ...t, code: 'TEST-A1' }] } })).status).toBe(400);
    expect((await call('PUT', '/organiser/games/sedgeford/teams', { cookie: owner, body: { teams: [t] } })).status).toBe(200);
    expect((await call('PUT', '/organiser/games/sedgeford/teams', { cookie: owner, body: { teams: [{ ...t, id: 't_dup', code: 'test a abcd efgh' }] } })).status).toBe(409);
    const evs = [
      { id: 'e_wave_test', t: Date.now(), kind: 'wave', session: 'test', data: { n: 1, teams: 1 } },
      { id: 'e_gm_msg', t: Date.now(), kind: 'gm_message', session: 'test', teamId: t.id, data: { text: 'hi' } },
    ];
    expect((await call('POST', '/organiser/games/sedgeford/events', { cookie: owner, body: { events: evs } })).json).toEqual({ stored: 2 });
    expect((await call('POST', '/organiser/games/sedgeford/events', { cookie: owner, body: { events: [{ ...evs[0], id: 'e_bad', kind: 'nonsense' }] } })).status).toBe(400);
    expect((await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json.testEventIds).toEqual(expect.arrayContaining(['e_wave_test', 'e_gm_msg']));
    expect((await call('POST', '/organiser/games/sedgeford/clear-test', { cookie: owner })).status).toBe(200);
    const after = (await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json;
    expect(after.testEventIds).toEqual([]);
    expect(after.teams.some((x: { id: string }) => x.id === t.id)).toBe(false);
  });

  it('a tester’s phone plays a dry run in the test session, apart from live play', async () => {
    const code = 'TEST-B-JKLM-NPQR';
    expect((await call('PUT', '/organiser/games/sedgeford/teams', { cookie: owner, body: { teams: [{ id: 't_dry_b', name: 'Test team B', code, wave: 1, session: 'test' }] } })).status).toBe(200);
    expect((await call('POST', '/organiser/games/sedgeford/events', { cookie: owner, body: { events: [{ id: 'e_dry_wave', t: Date.now(), kind: 'wave', session: 'test', data: { n: 1, teams: 1 } }] } })).status).toBe(200);
    const joined = await call('POST', '/play/sedgeford/join', { body: { name: 'Tess Tester', mode: 'team', teamCode: 'test b jklm npqr', starterKey: 'LOVE' } });
    expect(joined.status).toBe(201);
    expect(joined.json.team).toMatchObject({ id: 't_dry_b', session: 'test' });
    expect(joined.json.event.session).toBe('test');
    const auth = { authorization: `Bearer ${joined.json.token}` };
    // The tester sees the test session only.
    const snap = (await call('GET', '/play/sedgeford', { headers: auth })).json;
    expect(snap.teams.length).toBeGreaterThan(0);
    expect(snap.teams.every((x: { session: string }) => x.session === 'test')).toBe(true);
    expect(snap.events.every((e: { session: string }) => e.session === 'test')).toBe(true);
    expect(snap.events.some((e: { id: string }) => e.id === 'e_dry_wave')).toBe(true);
    // Progress is checked in the test session, with phase times ignored.
    const stop = snap.hunt.stops[0];
    const found = { id: 'e_dry_found', t: Date.now(), kind: 'found', session: 'test', teamId: 't_dry_b', playerId: joined.json.player.id, stopId: stop.id, data: { code: stop.code } };
    expect((await call('POST', '/play/sedgeford/events', { headers: auth, body: { events: [found] } })).json).toEqual({ stored: 1 });
    expect((await call('POST', '/play/sedgeford/events', { headers: auth, body: { events: [{ ...found, id: 'e_dry_live', session: 'live' }] } })).status).toBe(400);
    // Live phones and the Games Master's live view never see it; the dry-run view does.
    const live = await call('POST', '/play/sedgeford/join', { body: { name: 'Lola Live', mode: 'solo', starterKey: 'LOVE' } });
    const liveSnap = (await call('GET', '/play/sedgeford', { headers: { authorization: `Bearer ${live.json.token}` } })).json;
    expect(liveSnap.teams.some((x: { id: string }) => x.id === 't_dry_b')).toBe(false);
    expect(liveSnap.events.some((e: { id: string }) => e.id === 'e_dry_found')).toBe(false);
    expect((await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json.testEventIds).toEqual(expect.arrayContaining(['e_dry_found']));
    // A tester carries on from another phone with the team code, no starter key.
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'Tess again', mode: 'rejoin', teamCode: code } })).json.team.session).toBe('test');
    // An old short test code (from before this rule) can't be joined.
    await db.query("insert into teams (game_id, id, name, code, wave, session) select id, 't_short', 'Short', 'TEST-S1', 1, 'test' from games where slug = 'sedgeford'");
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'Guess', mode: 'team', teamCode: 'TEST-S1', starterKey: 'LOVE' } })).status).toBe(400);
    // Clearing test data removes the testers: their phones are signed out of the hunt.
    expect((await call('POST', '/organiser/games/sedgeford/clear-test', { cookie: owner })).status).toBe(200);
    expect((await call('GET', '/play/sedgeford', { headers: auth })).status).toBe(403);
    expect((await call('GET', '/play/sedgeford', { headers: { authorization: `Bearer ${live.json.token}` } })).status).toBe(200);
  });

  it('the owner clears the live session before the event; organiser devices learn of it', async () => {
    const phone = await call('POST', '/play/sedgeford/join', { body: { name: 'Early Bird', mode: 'solo', starterKey: 'LOVE' } });
    const before = (await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json;
    expect(before.teams.some((t: { session: string }) => t.session === 'live')).toBe(true);
    expect(before.game.demo).toBe(true); // seed-sample --demo makes a demo game
    // Keep the made-up progress as its own demo game first.
    const copy = await call('POST', '/organiser/games/sedgeford/copy-as-demo', { cookie: owner, body: { slug: 'sedgeford-demo' } });
    expect(copy.status).toBe(201);
    const demo = (await call('GET', '/organiser/games/sedgeford-demo/sync', { cookie: owner })).json;
    expect(demo.game).toMatchObject({ demo: true, title: 'The Sedgeford Hunt (demo)', role: 'owner' });
    expect(demo.teams.length).toBe(before.teams.length);
    expect(demo.events.length).toBe(before.events.length);
    expect(demo.teams.every((t: { code: string }) => t.code.startsWith('DEMO-'))).toBe(true); // real join codes stay with the real game
    expect((await call('POST', '/organiser/games/sedgeford/copy-as-demo', { cookie: owner, body: { slug: 'sedgeford-demo' } })).status).toBe(409);
    const gm = await login('gm@example.com');
    expect((await call('POST', '/organiser/games/sedgeford/copy-as-demo', { cookie: gm, body: { slug: 'gm-demo' } })).status).toBe(403);
    expect((await call('POST', '/organiser/games/sedgeford/reset-live', { cookie: gm })).status).toBe(403);
    const r = await call('POST', '/organiser/games/sedgeford/reset-live', { cookie: owner });
    expect(r.status).toBe(200);
    expect(r.json.teams).toBeGreaterThan(0);
    const after = (await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json;
    expect(after.liveEpoch).toBe((before.liveEpoch ?? 0) + 1);
    expect(after.teams.filter((t: { session: string }) => t.session === 'live')).toEqual([]);
    expect(after.events.filter((e: { session: string }) => e.session === 'live')).toEqual([]);
    expect(after.latest ?? after.versions.length).toBeTruthy(); // the published hunt stays
    expect((await call('GET', '/play/sedgeford', { headers: { authorization: `Bearer ${phone.json.token}` } })).status).toBe(403);
    expect((await call('POST', '/play/sedgeford/join', { body: { name: 'First Real Guest', mode: 'solo', starterKey: 'LOVE' } })).status).toBe(201);
    // The demo kept everything.
    expect((await call('GET', '/organiser/games/sedgeford-demo/sync', { cookie: owner })).json.events.length).toBe(demo.events.length);
  });

  it('keeps a team’s map piece; a Games Master may change it', async () => {
    const gm = await login('gm@example.com');
    const team = { id: 't_piece', name: 'Pieces', code: 'PIECE-TEAM-0001', wave: 1, session: 'live' };
    expect((await call('PUT', '/organiser/games/sedgeford/teams', { cookie: owner, body: { teams: [team] } })).status).toBe(200);
    const plain = (await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json.teams.find((t: { id: string }) => t.id === 't_piece');
    expect(plain).not.toHaveProperty('icon');
    expect((await call('PUT', '/organiser/games/sedgeford/teams', { cookie: gm, body: { teams: [{ ...team, icon: '🦖' }] } })).status).toBe(200);
    expect((await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json.teams.find((t: { id: string }) => t.id === 't_piece').icon).toBe('🦖');
    expect((await call('PUT', '/organiser/games/sedgeford/teams', { cookie: gm, body: { teams: [{ ...team, icon: 'not an emoji' }] } })).status).toBe(400);
    expect((await call('PUT', '/organiser/games/sedgeford/teams', { cookie: gm, body: { teams: [team] } })).status).toBe(200); // back to picked for it
    expect((await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json.teams.find((t: { id: string }) => t.id === 't_piece')).not.toHaveProperty('icon');
  });

  it('keeps a run’s results when the next run starts; a Games Master may do it once the hunt has ended', async () => {
    await call('POST', '/play/sedgeford/join', { body: { name: 'Run One Guest', mode: 'solo', starterKey: 'LOVE' } });
    const gm = await login('gm@example.com');
    const results = { title: 'The Sedgeford Hunt', stops: 8, startedAt: 1, endedAt: 2, teams: [{ name: 'Owls', players: ['Ann'], score: 640, solved: 8, finished: true, finishedAt: 2, hintsUsed: 1 }] };
    // Not ended yet: only the owner may clear.
    expect((await call('POST', '/organiser/games/sedgeford/reset-live', { cookie: gm, body: { results } })).status).toBe(403);
    await db.query("insert into events (game_id, id, t, kind, session) select id, 'e_end_run1', 3, 'end', 'live' from games where slug = 'sedgeford'");
    const r = await call('POST', '/organiser/games/sedgeford/reset-live', { cookie: gm, body: { results } });
    expect(r.status).toBe(200);
    expect(r.json.run).toBe(1);
    const sync = (await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json;
    expect(sync.teams.filter((t: { session: string }) => t.session === 'live')).toEqual([]);
    expect(sync.events.filter((e: { session: string }) => e.session === 'live')).toEqual([]); // the end goes too: the next run can start
    const runs = (await call('GET', '/organiser/games/sedgeford/runs', { cookie: gm })).json.runs;
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ run: 1, results: { teams: [{ name: 'Owls', score: 640 }] } });
    // Not ended again, so the Games Master can't clear the new run, and nobody can clear without keeping results but the owner.
    expect((await call('POST', '/organiser/games/sedgeford/reset-live', { cookie: gm, body: { results } })).status).toBe(403);
    expect((await call('POST', '/organiser/games/sedgeford/reset-live', { cookie: gm })).status).toBe(403);
    expect((await call('POST', '/organiser/games/sedgeford/reset-live', { cookie: owner, body: { results: [1] } })).status).toBe(400);
    expect((await call('POST', '/organiser/games/sedgeford/reset-live', { cookie: owner, body: { results } })).json.run).toBe(2);
  });

  it('an End hunt still on its way when the run is cleared doesn’t end the next run', async () => {
    const clearedAt = Date.now();
    const lateEnd = { id: 'e_late_end', t: clearedAt - 2000, kind: 'end', session: 'live' }; // pressed just before Start a new run
    const results = { title: 'x', stops: 1, startedAt: null, endedAt: clearedAt, teams: [] };
    expect((await call('POST', '/organiser/games/sedgeford/reset-live', { cookie: owner, body: { results, clearedAt } })).status).toBe(200);
    expect((await call('POST', '/organiser/games/sedgeford/events', { cookie: owner, body: { events: [lateEnd] } })).json).toEqual({ stored: 0 });
    // The next run's own hunt-wide events are kept.
    const wave = { id: 'e_next_wave', t: clearedAt + 1000, kind: 'wave', session: 'live', data: { wave: 1 } };
    expect((await call('POST', '/organiser/games/sedgeford/events', { cookie: owner, body: { events: [wave] } })).json).toEqual({ stored: 1 });
    const kinds = (await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json.events.filter((e: { session: string }) => e.session === 'live').map((e: { kind: string }) => e.kind);
    expect(kinds).toEqual(['wave']);
  });

  describe('ending a hunt', () => {
    const slug = 'end-check';
    const hunt = seedHunt();
    const [first, second] = hunt.stops;
    let owner2 = '';
    let n = 0;
    const org = (events: unknown[], extra: object = {}) => call('POST', `/organiser/games/${slug}/events`, { cookie: owner2, body: { events, ...extra } });
    const ev = (kind: string, t: number, data?: object) => ({ id: `e_ec_${kind}_${n++}`, t, kind, session: 'live', ...(data ? { data } : {}) });
    const events = async () => (await call('GET', `/organiser/games/${slug}/sync`, { cookie: owner2 })).json.events as import('../src/shared/types').HuntEvent[];
    const ended = async () => E.sessionState(await events(), 'live').ended;
    const join = async (name: string) => {
      const p = (await call('POST', `/play/${slug}/join`, { body: { name, mode: 'solo', starterKey: hunt.starterKey } })).json;
      const headers = { authorization: `Bearer ${p.token}` };
      const at = (stop: typeof first, kind: string, t: number) => ({ id: `e_ec_${name}_${kind}_${n++}`, t, kind, session: 'live', teamId: p.team.id, playerId: p.player.id, stopId: stop.id, ...(kind === 'found' ? { data: { code: stop.code } } : {}) });
      return { headers, at, send: async (list: unknown[]) => (await call('POST', `/play/${slug}/events`, { body: { events: list }, headers })).json };
    };

    beforeAll(async () => {
      owner2 = await login('owner@example.com');
      const id = (await db.query<{ id: string }>("select id from organisers where email = 'owner@example.com'")).rows[0].id;
      hunt.stops = hunt.stops.map((s) => ({ ...s, type: 'QR', phaseId: undefined, answer: undefined, challenge: undefined, gmCheck: undefined })) as typeof hunt.stops;
      await db.tx((q) => importDeviceGame(q, { ...sampleHuntDB(), draft: hunt, versions: [{ version: 1, publishedAt: Date.now(), hunt }], teams: [], players: [], events: [] }, slug, id));
    });
    afterAll(async () => { await db.query('delete from games where slug = $1', [slug]); });

    it('drops an End hunt pressed before the latest start, or that waited too long, but not a fresh one', async () => {
      const now = Date.now();
      expect((await org([ev('wave', now - 5 * 60_000, { n: 1 })])).json).toEqual({ stored: 1 });
      const days = ev('end', now - 5 * 86_400_000);
      expect((await org([days], { sentAt: now })).json).toEqual({ stored: 0, dropped: [days.id] });
      const before = ev('end', now - 6 * 60_000);
      expect((await org([before], { sentAt: now })).json).toEqual({ stored: 0, dropped: [before.id] });
      expect(await ended()).toBe(false);
      // A device whose clock is an hour slow can still end the hunt: its own clock says it was just pressed.
      const slow = ev('end', now - 3_600_000);
      expect((await org([slow], { sentAt: slow.t + 500 })).json).toEqual({ stored: 1 });
      expect((await org([slow], { sentAt: slow.t + 3_600_000 })).json).toEqual({ stored: 0 }); // a retry isn't taken for a late one
      expect(await ended()).toBe(true);
    });

    it('undoes an End hunt, and says who pressed what to organisers only', async () => {
      const p = await join('Ann');
      const undoes = (await events()).filter((e) => e.kind === 'end').map((e) => e.id);
      expect((await org([ev('unend', Date.now(), { undoes, by: 'Someone else' })])).status).toBe(200);
      const all = await events();
      expect(E.sessionState(all, 'live').ended).toBe(false);
      expect(all.find((e) => e.kind === 'unend')!.data).toEqual({ undoes, by: 'Olive Owner' });
      const mine = (await call('GET', `/play/${slug}/events?after=0`, { headers: p.headers })).json.events as { kind: string; data?: object }[];
      expect(mine.find((e) => e.kind === 'unend')!.data).toEqual({ undoes });
      expect(JSON.stringify(mine)).not.toContain('Olive');
      const status = async () => (await call('GET', '/organiser/games', { cookie: owner2 })).json.games.find((g: { slug: string }) => g.slug === slug).run.status;
      expect(await status()).toBe('live');
      await org([ev('end', Date.now())], { sentAt: Date.now() }); // it can be ended again
      expect([await status(), await ended()]).toEqual(['ended', true]);
    });

    it('logs who did what on which device, and what was ignored or refused, through a new run', async () => {
      const log = async () => (await call('GET', `/organiser/games/${slug}/log`, { cookie: owner2 })).json.log as import('../src/shared/runLog').RunLogEntry[];
      const now = Date.now();
      const before = (await log()).length;
      await org([ev('end', now - 3_600_000)], { sentAt: now, device: 'iPad · Safari · K7QF' });
      expect((await log())[0]).toMatchObject({ kind: 'command', data: { action: 'end', result: 'too late', by: 'Olive Owner', device: 'iPad · Safari · K7QF', waitedMs: 3_600_000 } });
      const p = await join('Cat');
      const endedAt = (await events()).filter((e) => e.kind === 'end').at(-1)!.t;
      const [found, solved] = [p.at(first, 'found', endedAt - 600_000), p.at(first, 'solved', endedAt - 600_000)];
      await p.send([found, solved, p.at(second, 'found', now + 60_000), p.at(second, 'solved', now + 60_000)]);
      const [refused, late] = await log();
      expect(late).toMatchObject({ kind: 'late', data: { player: 'Cat', checkpoints: [expect.stringContaining(first.name)] } });
      expect(refused).toMatchObject({ kind: 'refused', data: { player: 'Cat', reason: 'It was solved after the hunt ended.', checkpoints: [expect.stringContaining(second.name)] } });
      await p.send([found, solved]); // a retry adds nothing
      expect(await log()).toHaveLength(before + 3);
      // Players and other organisers can't read it.
      expect((await call('GET', `/organiser/games/${slug}/log`, { headers: p.headers })).status).toBe(401);
      expect((await call('GET', `/organiser/games/${slug}/log`, { cookie: await login('other@example.com') })).status).toBe(404);
    });

    it('keeps progress a phone made without signal before the hunt ended, not after', async () => {
      const p = await join('Bob');
      const end = (await events()).filter((e) => e.kind === 'end').at(-1)!.t;
      expect(await p.send([p.at(first, 'found', end - 60_000), p.at(first, 'solved', end - 50_000)])).toEqual({ stored: 2 });
      const late = [p.at(second, 'found', end + 1000), p.at(second, 'solved', end + 2000)];
      expect(await p.send(late)).toEqual({ stored: 0, rejected: late.map((e) => e.id) });
      // The log outlives the run.
      expect((await call('POST', `/organiser/games/${slug}/reset-live`, { cookie: owner2, body: { device: 'Mac · Safari · AB12' } })).status).toBe(200);
      const log = (await call('GET', `/organiser/games/${slug}/log`, { cookie: owner2 })).json.log;
      expect(log[0]).toMatchObject({ kind: 'new_run', data: { by: 'Olive Owner', device: 'Mac · Safari · AB12' } });
      expect(log.length).toBeGreaterThan(4);
    });
  });

  it('keeps the Games Master’s event day through a new run, checked, and shows it before joining', async () => {
    const day = { id: 'e_day_1', t: Date.now(), kind: 'day', session: 'live', data: { hosts: 'Sam & Alex', date: 'Sat 19 December', windowStart: '18:30', windowEnd: 'soon', hideTopAfter: '', timeLimitMin: 5000, extra: 'x' } };
    expect((await call('POST', '/organiser/games/sedgeford/events', { cookie: owner, body: { events: [{ ...day, id: 'e_day_test', session: 'test' }] } })).status).toBe(400);
    expect((await call('POST', '/organiser/games/sedgeford/events', { cookie: owner, body: { events: [day] } })).json).toEqual({ stored: 1 });
    const results = { title: 'x', stops: 1, startedAt: null, endedAt: Date.now(), teams: [] };
    expect((await call('POST', '/organiser/games/sedgeford/reset-live', { cookie: owner, body: { results } })).status).toBe(200);
    const kept = (await call('GET', '/organiser/games/sedgeford/sync', { cookie: owner })).json.events.filter((e: { session: string }) => e.session === 'live');
    expect(kept.map((e: { kind: string }) => e.kind)).toEqual(['day']);
    // Bad times are dropped, the length capped, unknown fields gone.
    expect(kept[0].data).toEqual({ hosts: 'Sam & Alex', date: 'Sat 19 December', windowStart: '18:30', windowEnd: '', hideTopAfter: '', timeLimitMin: 1440, waves: false });
    const preview = (await call('GET', '/play/sedgeford')).json.hunt;
    expect([preview.couple, preview.date, preview.timeLimitMin]).toEqual(['Sam & Alex', 'Sat 19 December', 1440]);
    await db.query("delete from events where kind = 'day'");
  });

  it('moves a device game to the server', async () => {
    const d = seedDB();
    d.draft.title = 'Moved Hunt';
    expect((await call('POST', '/organiser/import', { cookie: owner, body: { slug: 'weak-import', game: d } })).status).toBe(400);
    d.teams.filter((t) => t.session === 'live' && !t.bot).forEach((t) => { t.code = 'SAFE-ABCDEFGH'; });
    const r = await call('POST', '/organiser/import', { cookie: owner, body: { slug: 'moved', game: d } });
    expect(r.status).toBe(201);
    const synced = (await call('GET', '/organiser/games/moved/sync', { cookie: owner })).json;
    expect(synced.draft.title).toBe('Moved Hunt');
    expect(synced.versions.length).toBe(d.versions.length);
    expect(synced.state.setup.length).toBe(d.setup.length);
    expect((await call('POST', '/organiser/import', { cookie: owner, body: { slug: 'moved', game: d } })).status).toBe(409);
    expect((await call('POST', '/organiser/import', { cookie: owner, body: { slug: 'broken', game: { draft: { stops: 'no' } } } })).status).toBe(400);
  });
});

describe('hunt validation', () => {
  it('the sample hunt passes through unchanged', () => {
    const h = seedHunt(0);
    const { hunt, warnings } = cleanHunt(h);
    expect(warnings).toEqual([]);
    expect(hunt).toEqual(h);
  });

  it('keeps venues as data: any zone names, a drawn plan, no built-in venue', () => {
    const h = seedHunt(0);
    expect(h.sitePlan).toMatch(/^data:image\/svg\+xml,/);
    h.stops[0].zone = 'Upstairs landing';
    expect(cleanHunt(h).hunt.stops[0].zone).toBe('Upstairs landing');
    expect(cleanHunt({ ...h, sitePlan: 'builtin:sedgeford' }).hunt.sitePlan).toBeUndefined();
    expect(cleanHunt({ ...h, sitePlan: 'data:image/svg+xml,<svg onload="x()">' }).hunt.sitePlan).toBeUndefined();
  });
});

describe('Removing a team', () => {
  it('takes the team and its players out before its wave, but not once it is playing', async () => {
    const d = sampleHuntDB();
    d.draft.features = { ...d.draft.features, teams: true };
    d.teams = d.teams.filter((t) => t.session !== 'live');
    d.players = d.players.filter((p) => d.teams.some((t) => t.id === p.teamId));
    d.events = d.events.filter((e) => e.session !== 'live');
    d.versions = [{ version: 1, publishedAt: Date.now(), hunt: structuredClone(d.draft) }];
    const owner = (await db.query<{ id: string }>("select id from organisers where email = 'owner@example.com'")).rows[0].id;
    await db.tx((q) => importDeviceGame(q, d, 'remove-team-test', owner));
    try {
      const cookie = await login('owner@example.com');
      const teams = [1, 2].map((w) => ({ id: `team-${w}`, name: `Team ${w}`, code: `TEAM-REMOVE${w}234`, wave: w, session: 'live' }));
      expect((await call('PUT', '/organiser/games/remove-team-test/teams', { cookie, body: { teams } })).status).toBe(200);
      const join = (code: string) => call('POST', '/play/remove-team-test/join', { body: { name: 'Ana', mode: 'team', teamCode: code, starterKey: d.draft.starterKey } });
      const ana = await join(teams[0].code);
      expect(ana.status).toBe(201);
      expect((await join(teams[1].code)).status).toBe(201);
      const wave = { id: 'wave-1-remove', t: Date.now(), kind: 'wave', session: 'live', data: { n: 1, teams: 1 } };
      expect((await call('POST', '/organiser/games/remove-team-test/events', { cookie, body: { events: [wave] } })).status).toBe(200);
      expect((await call('DELETE', '/organiser/games/remove-team-test/teams/team-1', { cookie })).status).toBe(409);
      const removed = await call('DELETE', '/organiser/games/remove-team-test/teams/team-2', { cookie });
      expect(removed.json).toEqual({ ok: true, players: 1 });
      const sync = (await call('GET', '/organiser/games/remove-team-test/sync', { cookie })).json;
      expect(sync.teams.map((t: { id: string }) => t.id)).toEqual(['team-1']);
      expect(sync.players).toHaveLength(1);
      expect(sync.events.some((e: { teamId?: string }) => e.teamId === 'team-2')).toBe(false);
      expect((await call('DELETE', '/organiser/games/remove-team-test/teams/team-2', { cookie })).status).toBe(404);
    } finally {
      await db.query("delete from games where slug = 'remove-team-test'");
    }
  });
});

describe('Printed join codes', () => {
  it('makes a live team when the first player joins with a printed code, and again after a new run', async () => {
    const d = sampleHuntDB();
    d.draft.features = { ...d.draft.features, teams: true };
    d.draft.joinCodes = [{ label: 'Table 1', code: 'TABL-PRINTED12' }, { label: 'Red', code: 'REDX-PRINTED34', clueSetId: 'red' }, { label: 'Red 2', code: 'BLUE-PRINTED56', clueSetId: 'red' }];
    d.draft.clueSets = [{ id: 'red', name: 'Red', overrides: {} }];
    d.teams = d.teams.filter((t) => t.session !== 'live');
    d.players = d.players.filter((p) => d.teams.some((t) => t.id === p.teamId));
    d.events = d.events.filter((e) => e.session !== 'live');
    d.versions = [{ version: 1, publishedAt: Date.now(), hunt: structuredClone(d.draft) }];
    const owner = (await db.query<{ id: string }>("select id from organisers where email = 'owner@example.com'")).rows[0].id;
    await db.tx((q) => importDeviceGame(q, d, 'printed-code-test', owner));
    try {
      const cookie = await login('owner@example.com');
      const liveTeams = async () => ((await call('GET', '/organiser/games/printed-code-test/sync', { cookie })).json.teams as { name: string; code: string; session: string }[]).filter((t) => t.session === 'live');
      expect(await liveTeams()).toEqual([]);
      expect((await call('POST', '/lookup', { body: { code: 'tabl printed12' } })).json).toEqual({ slug: 'printed-code-test', teamCode: 'TABL-PRINTED12' });
      expect((await call('GET', '/play/printed-code-test')).json.hunt.joinCodes).toBeUndefined();
      const join = (name: string) => call('POST', '/play/printed-code-test/join', { body: { name, mode: 'team', teamCode: 'TABL-PRINTED12', starterKey: d.draft.starterKey } });
      const ana = await join('Ana');
      expect(ana.status).toBe(201);
      const bea = await join('Bea');
      expect(bea.json.team.id).toBe(ana.json.team.id);
      expect(await liveTeams()).toMatchObject([{ name: 'Table 1', code: 'TABL-PRINTED12' }]);
      expect((await liveTeams())[0]).not.toHaveProperty('clueSetId'); // the Games Master assigns it
      // A code tied to a Builder team: its team plays Red's clues straight away.
      const red = await call('POST', '/play/printed-code-test/join', { body: { name: 'Rae', mode: 'team', teamCode: 'REDX-PRINTED34', starterKey: d.draft.starterKey } });
      expect(red.status).toBe(201);
      expect((await liveTeams()).find((t) => t.code === 'REDX-PRINTED34')).toMatchObject({ name: 'Red', clueSetId: 'red' });
      expect((await call('GET', '/play/printed-code-test', { headers: { authorization: `Bearer ${ana.json.token}` } })).json.hunt.joinCodes).toBeUndefined();
      const runBefore = (await call('GET', '/play/printed-code-test')).json.hunt.liveRun;
      expect(typeof runBefore).toBe('number');
      expect((await call('POST', '/organiser/games/printed-code-test/reset-live', { cookie })).status).toBe(200);
      // A new run: phones see a new run number, so an old sign-in isn't offered as Carry on.
      expect((await call('GET', '/play/printed-code-test')).json.hunt.liveRun).toBe(runBefore + 1);
      expect((await call('GET', '/play/printed-code-test', { headers: { authorization: `Bearer ${ana.json.token}` } })).status).toBe(403);
      expect(await liveTeams()).toEqual([]);
      expect((await join('Cal')).status).toBe(201);
      expect(await liveTeams()).toHaveLength(1);
      // Once the hunt has started, a printed code's team waits for the next wave; with waves off
      // (the default) it joins the running one and starts as it joins.
      const post = (events: unknown[]) => call('POST', '/organiser/games/printed-code-test/events', { cookie, body: { events } });
      const joinAs = (name: string, teamCode: string) => call('POST', '/play/printed-code-test/join', { body: { name, mode: 'team', teamCode, starterKey: d.draft.starterKey } });
      const waveOf = async (code: string) => ((await call('GET', '/organiser/games/printed-code-test/sync', { cookie })).json.teams as { code: string; wave: number }[]).find((t) => t.code === code)?.wave;
      for (const wavesOn of [false, true]) {
        expect((await call('POST', '/organiser/games/printed-code-test/reset-live', { cookie })).status).toBe(200);
        if (wavesOn) expect((await post([{ id: 'e_day', t: Date.now(), kind: 'day', session: 'live', data: { waves: true } }])).status).toBe(200);
        expect((await joinAs('Rae', 'REDX-PRINTED34')).status).toBe(201);
        expect((await post([{ id: `e_w_${wavesOn}`, t: Date.now(), kind: 'wave', session: 'live', data: { n: 1, teams: 1 } }])).status).toBe(200);
        expect((await joinAs('Bo', 'BLUE-PRINTED56')).status).toBe(201);
        expect(await waveOf('BLUE-PRINTED56')).toBe(wavesOn ? 2 : 1);
      }
    } finally {
      await db.query("delete from games where slug = 'printed-code-test'");
    }
  });
});

describe('Sharing a game', () => {
  it('lists who can open it, lets owners add, change and remove people, and keeps an owner', async () => {
    const owner = await login('owner@example.com');
    expect((await call('POST', '/organiser/games', { cookie: owner, body: { title: 'Shared', slug: 'shared-game' } })).status).toBe(201);
    expect((await call('PUT', '/organiser/games/shared-game/members', { cookie: owner, body: { email: 'gm@example.com', role: 'editor' } })).status).toBe(200);
    const list = await call('GET', '/organiser/games/shared-game/members', { cookie: owner });
    expect(list.json.members.map((m: { email: string; role: string }) => `${m.email}:${m.role}`)).toEqual(['owner@example.com:owner', 'gm@example.com:editor']);
    const tester = list.json.members.find((m: { email: string }) => m.email === 'gm@example.com');
    // An editor sees the list but can't change it.
    const editor = await login('gm@example.com');
    expect((await call('GET', '/organiser/games/shared-game/members', { cookie: editor })).json.members).toHaveLength(2);
    expect((await call('DELETE', `/organiser/games/shared-game/members/${tester.id}`, { cookie: editor })).status).toBe(403);
    // The only owner can't leave; once someone else owns it, they can.
    expect((await call('DELETE', `/organiser/games/shared-game/members/${list.json.you}`, { cookie: owner })).status).toBe(409);
    expect((await call('DELETE', `/organiser/games/shared-game/members/${tester.id}`, { cookie: owner })).status).toBe(200);
    expect((await call('GET', '/organiser/games/shared-game/members', { cookie: editor })).status).toBe(404);
    expect((await call('DELETE', `/organiser/games/shared-game/members/${tester.id}`, { cookie: owner })).status).toBe(404);
  });
});

describe('Publishing updates the setup list', () => {
  it('adds checkpoints added after the game was made', async () => {
    const cookie = await login('owner@example.com');
    const made = await call('POST', '/organiser/games', { cookie, body: { title: 'Setup grows', slug: 'setup-grows' } });
    expect(made.status).toBe(201);
    const g = (await call('GET', '/organiser/games/setup-grows', { cookie })).json;
    const id = (await db.query<{ id: string }>("select id from games where slug = 'setup-grows'")).rows[0].id;
    const st = async () => (await db.query<{ setup: { stopId: string }[]; rehearsal: unknown[] }>('select setup, rehearsal from game_state where game_id = $1', [id])).rows[0];
    expect((await st()).setup).toHaveLength(2);
    const hunt = structuredClone(g.draft);
    hunt.stops.splice(1, 0, { ...structuredClone(hunt.stops[0]), id: 'extra-1', code: 'EXTRA1', name: 'Extra one' }, { ...structuredClone(hunt.stops[0]), id: 'extra-2', code: 'EXTRA2', name: 'Extra two' });
    expect((await call('PUT', '/organiser/games/setup-grows/draft', { cookie, body: { hunt, baseSavedAt: g.savedAt } })).status).toBe(200);
    expect((await call('POST', '/organiser/games/setup-grows/publish', { cookie })).status).toBe(201);
    const after = await st();
    expect(after.setup.map((i) => i.stopId)).toEqual(hunt.stops.map((s: { id: string }) => s.id));
    expect(after.rehearsal.length).toBeGreaterThan(4);
  });
});

describe('Builder teams', () => {
  it('serves each live team its Builder team’s content, lets the Games Master move players before the wave, and checks the right answer', async () => {
    const d = sampleHuntDB();
    d.draft.features = { ...d.draft.features, teams: true };
    d.draft.stops[0].type = 'Clue';
    d.draft.stops[0].phaseId = undefined;
    d.draft.stops[0].clue = 'Shared question';
    d.draft.stops[0].answer = { value: 'DEFAULT', match: 'exact', prompt: 'Shared prompt?' };
    // An older file's join code on a Builder team is ignored: it doesn't join anyone.
    d.draft.clueSets = [{ id: 'set-a', name: 'Holly', code: 'SET-HOLLY123456', overrides: {
      [d.draft.stops[0].id]: { clue: 'Holly question', answer: { value: 'HOLLY', match: 'exact', prompt: 'Holly prompt?' } },
    } } as never];
    d.versions = [{ version: 1, publishedAt: Date.now(), hunt: structuredClone(d.draft) }];
    const owner = (await db.query<{ id: string }>("select id from organisers where email = 'owner@example.com'")).rows[0].id;
    await db.tx((q) => importDeviceGame(q, d, 'clue-set-test', owner));
    try {
      expect((await call('POST', '/lookup', { body: { code: 'SET-HOLLY123456' } })).status).toBe(404);
      expect((await call('GET', '/play/clue-set-test')).json.hunt.clueSets).toBeUndefined();
      const cookie = await login('owner@example.com');
      const red = { id: 'red-team', name: 'Red table', code: 'REDX-TEAM12345', wave: 1, session: 'live' };
      const blue = { id: 'blue-team', name: 'Blue table', code: 'BLUE-TEAM12345', wave: 1, session: 'live' };
      expect((await call('PUT', '/organiser/games/clue-set-test/teams', { cookie, body: { teams: [red, blue] } })).status).toBe(200);
      // No code: Cal joins solo and waits for the Games Master to put them in a team.
      expect((await call('GET', '/play/clue-set-test')).json.hunt.assignsTeams).toBe(true);
      const solo = await call('POST', '/play/clue-set-test/join', { body: { name: 'Cal', mode: 'solo', starterKey: d.draft.starterKey } });
      expect(solo.status).toBe(201);
      expect(solo.json.team.wave).toBe(1);
      const joined = await call('POST', '/play/clue-set-test/join', { body: { name: 'Ana', mode: 'team', teamCode: red.code, starterKey: d.draft.starterKey } });
      expect(joined.status).toBe(201);
      const auth = { authorization: `Bearer ${joined.json.token}` };
      expect((await call('GET', '/play/clue-set-test', { headers: auth })).json.hunt.stops[0].clue).toBe('Shared question');
      const blueJoined = await call('POST', '/play/clue-set-test/join', { body: { name: 'Bea', mode: 'team', teamCode: blue.code, starterKey: d.draft.starterKey } });
      expect(blueJoined.status).toBe(201);
      const waveEvent = { id: 'wave-clue-set-test', t: Date.now(), kind: 'wave', session: 'live', data: { n: 1, teams: 2 } };
      expect((await call('POST', '/organiser/games/clue-set-test/events', { cookie, body: { events: [waveEvent] } })).status).toBe(409);
      expect((await call('PUT', '/organiser/games/clue-set-test/teams', { cookie, body: { teams: [{ ...red, clueSetId: 'set-a' }, { ...blue, clueSetId: 'set-a' }] } })).status).toBe(200);
      expect((await call('POST', '/organiser/games/clue-set-test/events', { cookie, body: { events: [waveEvent] } })).status).toBe(409); // Cal still has no team
      expect((await call('POST', `/organiser/games/clue-set-test/players/${solo.json.player.id}/move`, { cookie, body: { teamId: blue.id } })).json).toEqual({ ok: true, teamRemoved: true });
      const snapshot = await call('GET', '/play/clue-set-test', { headers: auth });
      expect(snapshot.json.hunt.stops[0].clue).toBe('Holly question');
      expect(snapshot.json.hunt.stops[0].answer).toMatchObject({ prompt: 'Holly prompt?', value: '' });
      expect(snapshot.json.hunt.clueSets).toBeUndefined();
      // Move Bea from Blue to Red before the wave: her join goes with her.
      const moved = await call('POST', `/organiser/games/clue-set-test/players/${blueJoined.json.player.id}/move`, { cookie, body: { teamId: red.id } });
      expect(moved.status).toBe(200);
      const sync = (await call('GET', '/organiser/games/clue-set-test/sync', { cookie })).json;
      expect(sync.players.find((p: { id: string }) => p.id === blueJoined.json.player.id).teamId).toBe(red.id);
      expect(sync.events.find((e: { kind: string; playerId?: string }) => e.kind === 'join' && e.playerId === blueJoined.json.player.id).teamId).toBe(red.id);
      expect((await call('POST', `/organiser/games/clue-set-test/players/${blueJoined.json.player.id}/move`, { cookie, body: { teamId: 'nope' } })).status).toBe(404);
      const wave = await call('POST', '/organiser/games/clue-set-test/events', { cookie, body: { events: [waveEvent] } });
      expect(wave.status).toBe(200);
      // Joining solo after the start: Dee waits in the next wave, then joins a team already playing.
      const late = await call('POST', '/play/clue-set-test/join', { body: { name: 'Dee', mode: 'solo', starterKey: d.draft.starterKey } });
      expect(late.json.team.wave).toBe(2);
      expect((await call('POST', `/organiser/games/clue-set-test/players/${late.json.player.id}/move`, { cookie, body: { teamId: red.id } })).status).toBe(200);
      expect((await call('GET', '/play/clue-set-test', { headers: { authorization: `Bearer ${late.json.token}` } })).json.hunt.stops[0].clue).toBe('Holly question');
      expect((await call('PUT', '/organiser/games/clue-set-test/teams', { cookie, body: { teams: [red] } })).status).toBe(409);
      expect((await call('POST', `/organiser/games/clue-set-test/players/${blueJoined.json.player.id}/move`, { cookie, body: { teamId: blue.id } })).status).toBe(409);
      const event = (id: string, input: string) => ({ id, t: Date.now(), kind: 'solved', session: 'live', teamId: red.id, playerId: joined.json.player.id, stopId: d.draft.stops[0].id, data: { input } });
      const wrong = await call('POST', '/play/clue-set-test/events', { headers: auth, body: { events: [event('wrong-default-answer', 'DEFAULT')] } });
      expect(wrong.json.rejected).toContain('wrong-default-answer');
      const right = await call('POST', '/play/clue-set-test/events', { headers: auth, body: { events: [event('right-holly-answer', 'HOLLY')] } });
      expect(right.json.stored).toBe(1);
      // Publishing looks only at the design: removing the Builder team a playing team uses is allowed,
      // and that team plays the defaults from then on.
      const g = (await call('GET', '/organiser/games/clue-set-test', { cookie })).json;
      const hunt = { ...g.draft, clueSets: undefined };
      expect((await call('PUT', '/organiser/games/clue-set-test/draft', { cookie, body: { hunt, baseSavedAt: g.savedAt } })).status).toBe(200);
      expect((await call('POST', '/organiser/games/clue-set-test/publish', { cookie })).status).toBe(201);
      expect((await call('GET', '/play/clue-set-test', { headers: auth })).json.hunt.stops[0].clue).toBe('Shared question');
    } finally {
      await db.query("delete from games where slug = 'clue-set-test'");
    }
  });
});

describe('API keys and export', () => {
  // A 1×1 PNG.
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  it('a key lists and exports games read-only, pictures inside; revoked, it stops', async () => {
    const owner = await login('owner@example.com');
    expect((await call('POST', '/auth/api-keys', { body: { name: 'laptop' } })).status).toBe(401);
    const made = await call('POST', '/auth/api-keys', { cookie: owner, body: { name: 'Laptop export' } });
    expect(made.status).toBe(201);
    const key = made.json.key as string;
    expect(key).toMatch(/^chk_/);
    const listed = await call('GET', '/auth/api-keys', { cookie: owner });
    expect(listed.json.keys).toHaveLength(1);
    expect(JSON.stringify(listed.json)).not.toContain(key);
    const auth = { authorization: `Bearer ${key}` };

    // A picture in the draft travels inside the file.
    const pic = await call('POST', '/organiser/games/sedgeford/media', { cookie: owner, body: { type: 'image/png', data: PNG } });
    expect(pic.status).toBe(201);
    await db.query(`update hunt_drafts set hunt = jsonb_set(hunt, '{sitePlan}', to_jsonb($1::text)) where game_id = (select id from games where slug = 'sedgeford')`, [pic.json.url]);

    const games = await call('GET', '/organiser/games', { headers: auth });
    expect(games.status).toBe(200);
    expect(games.json.games.map((g: { slug: string }) => g.slug)).toContain('sedgeford');
    const exported = await call('GET', '/organiser/games/sedgeford/export', { headers: auth });
    expect(exported.status).toBe(200);
    expect(exported.json).toMatchObject({ format: 'cluehunt.hunt', hunt: { title: 'The Sedgeford Hunt', sitePlan: pic.json.url } });
    expect(exported.json.setup.length).toBeGreaterThan(0);
    expect(exported.json.media[pic.json.url]).toBe(`data:image/png;base64,${PNG}`);
    expect((await call('GET', '/organiser/games/sedgeford/export?setup=0', { headers: auth })).json.setup).toBeUndefined();

    // Read-only, and only its owner's games; it can't manage keys.
    expect(listed.json.keys[0].canEdit).toBe(false);
    expect((await call('PUT', '/organiser/games/sedgeford/draft', { headers: auth, body: { hunt: seedHunt() } })).status).toBe(403);
    expect((await call('POST', '/organiser/games', { headers: auth, body: { title: 'Nope' } })).status).toBe(403);
    expect((await call('GET', '/auth/api-keys', { headers: auth })).status).toBe(401);
    await addOrganiser(db, 'stranger@example.com', 'Stranger', PW);
    const other = await login('stranger@example.com');
    const otherKey = (await call('POST', '/auth/api-keys', { cookie: other, body: { name: 'x' } })).json.key;
    expect((await call('GET', '/organiser/games/sedgeford/export', { headers: { authorization: `Bearer ${otherKey}` } })).status).toBe(404);

    expect((await call('DELETE', `/auth/api-keys/${listed.json.keys[0].id}`, { cookie: owner })).status).toBe(200);
    expect((await call('GET', '/organiser/games', { headers: auth })).status).toBe(401);
    expect((await call('GET', '/organiser/games', { headers: { authorization: 'Bearer chk_nonsense' } })).status).toBe(401);
  });

  it('a key made to save hunts saves drafts, makes games and stores pictures, and nothing else', async () => {
    const owner = await login('owner@example.com');
    const made = await call('POST', '/auth/api-keys', { cookie: owner, body: { name: 'Push hunts', canEdit: true } });
    expect(made.status).toBe(201);
    expect(made.json.apiKey.canEdit).toBe(true);
    const auth = { authorization: `Bearer ${made.json.key}` };

    // Save a draft, with a conflict check like the Builder's.
    const before = (await call('GET', '/organiser/games/sedgeford', { headers: auth })).json;
    const hunt = { ...before.draft, title: 'The Sedgeford Hunt (pushed)' };
    const saved = await call('PUT', '/organiser/games/sedgeford/draft', { headers: auth, body: { hunt, baseSavedAt: before.savedAt } });
    expect(saved.status).toBe(200);
    expect((await call('GET', '/organiser/games/sedgeford', { cookie: owner })).json.draft.title).toBe('The Sedgeford Hunt (pushed)');
    expect((await call('PUT', '/organiser/games/sedgeford/draft', { headers: auth, body: { hunt, baseSavedAt: before.savedAt } })).status).toBe(409);
    expect((await call('POST', '/organiser/games/sedgeford/media', { headers: auth, body: { type: 'image/png', data: PNG } })).status).toBe(201);
    expect((await call('POST', '/organiser/games', { headers: auth, body: { title: 'Pushed game', slug: 'pushed-game' } })).status).toBe(201);

    // Never publish, delete, change the link or people, or touch the live game.
    for (const [method, path, body] of [
      ['POST', '/organiser/games/sedgeford/publish', {}],
      ['DELETE', '/organiser/games/pushed-game', undefined],
      ['PATCH', '/organiser/games/pushed-game', { slug: 'other' }],
      ['PUT', '/organiser/games/pushed-game/tags', { tags: ['x'] }],
      ['PUT', '/organiser/games/sedgeford/members', { email: 'x@example.com', role: 'editor' }],
      ['PUT', '/organiser/games/sedgeford/state', { rehearsalNotes: 'x' }],
      ['POST', '/organiser/games/sedgeford/events', { events: [] }],
      ['POST', '/organiser/games/sedgeford/reset-live', {}],
      ['POST', '/organiser/workshop', { puzzle: {} }],
    ] as const) {
      expect((await call(method, path, { headers: auth, ...(body ? { body } : {}) })).status, `${method} ${path}`).toBe(403);
    }
    expect((await call('GET', '/auth/api-keys', { headers: auth })).status).toBe(401);

    // Only games its owner can edit.
    await addOrganiser(db, 'stranger2@example.com', 'Stranger', PW);
    const other = await login('stranger2@example.com');
    const otherKey = (await call('POST', '/auth/api-keys', { cookie: other, body: { name: 'x', canEdit: true } })).json.key;
    expect((await call('PUT', '/organiser/games/sedgeford/draft', { headers: { authorization: `Bearer ${otherKey}` }, body: { hunt } })).status).toBe(404);
  });
});
