// The second sign-in step (organisations phase 5d): once an administrator has a passkey, their
// password alone opens no administrator powers. The passkey here is software, with real signatures.
import { createHash, createSign, generateKeyPairSync, randomBytes, type KeyObject } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { addOrganiser, createApiKey, LoginLimiter } from './auth';
import { run } from './cli';
import type { Db } from './db';
import { testDb } from './testdb';

const ORIGIN = 'https://hunt.example';
const PW = 'correct horse battery';
let db: Db;
let app: ReturnType<typeof createApp>;
const ids: Record<string, string> = {};

async function call(method: string, path: string, cookie = '', body?: unknown) {
  const res = await app.request(`/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null), cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}
const login = async (n: string) => (await call('POST', '/auth/login', '', { email: `${n}@example.com`, password: PW })).cookie;
const state = async (cookie: string) => { const o = (await call('GET', '/auth/me', cookie)).json.organiser; return [o.siteAdmin, o.secondStep]; };

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest();
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
/** A software passkey. `verify: false` is one that didn't ask for a fingerprint, face or PIN. */
class Passkey {
  id = randomBytes(16);
  count = 0;
  private key: KeyObject;
  private cose: Uint8Array;
  constructor() {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwk = publicKey.export({ format: 'jwk' });
    this.key = privateKey;
    this.cose = isoCBOR.encode(new Map<number, number | Uint8Array>([[1, 2], [3, -7], [-1, 1], [-2, new Uint8Array(Buffer.from(jwk.x!, 'base64url'))], [-3, new Uint8Array(Buffer.from(jwk.y!, 'base64url'))]]) as never);
  }
  private wrap(response: object) { const id = this.id.toString('base64url'); return { id, rawId: id, type: 'public-key', clientExtensionResults: {}, response }; }
  private client(type: string, challenge: string, origin: string) { return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false })); }
  create(o: { challenge: string }, { origin = ORIGIN, verify = true } = {}) {
    const auth = Buffer.concat([sha('hunt.example'), Buffer.from([verify ? 0x45 : 0x41]), u32(this.count), Buffer.alloc(16), Buffer.from([0, this.id.length]), this.id, this.cose]);
    const attestationObject = Buffer.from(isoCBOR.encode(new Map<string, unknown>([['fmt', 'none'], ['attStmt', new Map()], ['authData', new Uint8Array(auth)]]) as never));
    return this.wrap({ clientDataJSON: this.client('webauthn.create', o.challenge, origin).toString('base64url'), attestationObject: attestationObject.toString('base64url'), transports: ['internal'] });
  }
  get(o: { challenge: string }, { origin = ORIGIN, verify = true, count = ++this.count } = {}) {
    const auth = Buffer.concat([sha('hunt.example'), Buffer.from([verify ? 0x05 : 0x01]), u32(count)]);
    const client = this.client('webauthn.get', o.challenge, origin);
    const signature = createSign('sha256').update(Buffer.concat([auth, sha(client)])).sign(this.key);
    return this.wrap({ clientDataJSON: client.toString('base64url'), authenticatorData: auth.toString('base64url'), signature: signature.toString('base64url') });
  }
}
const S = '/auth/second-step';
const add = async (cookie: string, key = new Passkey(), password: string | undefined = PW) => {
  const o = await call('POST', `${S}/passkeys/options`, cookie, { password });
  if (o.status !== 200) return { key, ...o };
  return { key, ...(await call('POST', `${S}/passkeys`, cookie, { response: key.create(o.json), name: 'Laptop' })) };
};
const options = async (cookie: string) => (await call('POST', `${S}/options`, cookie, {})).json;
const confirm = async (cookie: string, response: unknown) => (await call('POST', `${S}/confirm`, cookie, { response })).status;

beforeAll(async () => {
  db = await testDb();
  for (const n of ['site', 'olive']) ids[n] = (await addOrganiser(db, `${n}@example.com`, n, PW)).id;
}, 30_000);
afterAll(() => db.close());
beforeEach(async () => {
  app = createApp(db, { publicUrl: ORIGIN, limiter: new LoginLimiter(5, 60_000), supportVisits: true });
  for (const t of ['passkeys', 'recovery_codes', 'sessions', 'activity']) await db.query(`delete from ${t}`);
});

describe('the second sign-in step', () => {
  it('changes nothing for an administrator without a passkey, except that support visits need one', async () => {
    const c = await login('site');
    expect(await state(c)).toEqual([true, 'none']);
    expect((await call('GET', '/auth/accounts', c)).status).toBe(200);
    const v = await call('GET', '/auth/games/any/visit', c);
    expect([v.status, v.json.error]).toEqual([403, 'Support visits need a passkey. Add one under Your account.']);
  });

  it('is for site administrators only', async () => {
    const c = await login('olive');
    expect(await state(c)).toEqual([false, undefined]);
    for (const [m, p, b] of [['GET', ''], ['POST', '/passkeys/options', { password: PW }], ['POST', '/passkeys', {}], ['DELETE', '/passkeys/x'], ['POST', '/codes', {}], ['POST', '/options', {}], ['POST', '/confirm', {}]] as [string, string, unknown?][]) {
      expect([p, (await call(m, S + p, c, b)).status]).toEqual([p, 403]);
      expect([p, (await call(m, S + p, '', b)).status]).toEqual([p, 401]);
    }
  });

  it('asks for the password before the first passkey, then gives ten codes once', async () => {
    const c = await login('site');
    expect((await add(c, undefined, 'wrong')).status).toBe(400);
    const made = await add(c);
    expect(made.status).toBe(201);
    expect(made.json.codes).toHaveLength(10);
    expect(made.json.codes[0]).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    expect(await state(c)).toEqual([true, 'done']);
    const info = (await call('GET', S, c)).json;
    expect(info).toMatchObject({ state: 'done', codesLeft: 10, passkeys: [{ name: 'Laptop', lastUsedAt: null }] });
    expect(JSON.stringify(info)).not.toContain(made.json.codes[0]);
    expect((await db.query<{ code_hash: string }>('select code_hash from recovery_codes')).rows.map((r) => r.code_hash).join()).not.toContain(made.json.codes[0]);
    const second = await add(c, undefined, undefined); // confirmed already: no password, no new codes
    expect([second.status, second.json]).toEqual([201, {}]);
  });

  it('keeps administrator powers shut to a password alone, and to other sign-ins already open', async () => {
    const open = await login('site');
    const c = await login('site');
    const { key } = await add(c);
    const fresh = await call('POST', '/auth/login', '', { email: 'site@example.com', password: PW });
    expect(fresh.json.organiser).toMatchObject({ siteAdmin: false, secondStep: 'needed' });
    for (const cookie of [open, fresh.cookie]) {
      expect(await state(cookie)).toEqual([false, 'needed']);
      for (const [m, p, b] of [['GET', '/auth/accounts'], ['GET', '/auth/orgs'], ['GET', '/auth/games'], ['GET', '/auth/activity'], ['PUT', `/auth/accounts/${ids.olive}`, { siteAdmin: true }], ['PUT', '/auth/password-policy', { minLength: 4 }], ['PUT', '/site/messages', { reset: true }], ['GET', '/auth/games/any/visit'],
        ['POST', `${S}/passkeys/options`, { password: PW }], ['DELETE', `${S}/passkeys/${key.id.toString('base64url')}`], ['POST', `${S}/codes`, {}]] as [string, string, unknown?][]) {
        expect([m, p, (await call(m, p, cookie, b)).status]).toEqual([m, p, 403]);
      }
      expect((await call('GET', '/organiser/games', cookie)).status).toBe(200); // their own games are open
    }
    expect(await confirm(fresh.cookie, key.get(await options(fresh.cookie)))).toBe(200);
    expect(await state(fresh.cookie)).toEqual([true, 'done']);
    expect((await call('GET', '/auth/accounts', fresh.cookie)).status).toBe(200);
    expect(await state(open)).toEqual([false, 'needed']); // confirmed for that sign-in only
  });

  it('refuses a passkey that isn’t theirs, is replayed, from another site, without a fingerprint or PIN, or copied', async () => {
    const { key } = await add(await login('site'));
    const c = await login('site');
    expect(await confirm(c, new Passkey().get(await options(c)))).toBe(400);
    const imposter = new Passkey(); imposter.id = key.id; // the right name, the wrong key
    expect(await confirm(c, imposter.get(await options(c)))).toBe(400);
    expect(await confirm(c, key.get(await options(c), { origin: 'https://hunt.example.evil' }))).toBe(400);
    expect(await confirm(c, key.get(await options(c), { verify: false }))).toBe(400);
    expect(await confirm(c, key.get({ challenge: randomBytes(32).toString('base64url') }))).toBe(400);
    await options(c);
    await db.query("update sessions set challenge_until = now() - interval '1 second'");
    expect(await confirm(c, key.get({ challenge: 'x' }))).toBe(400);
    expect(await state(c)).toEqual([false, 'needed']);

    const good = key.get(await options(c), { count: 9 });
    const elsewhere = await login('site');
    await options(elsewhere);
    expect(await confirm(elsewhere, good)).toBe(400); // another sign-in's challenge
    expect(await confirm(c, good)).toBe(200);
    expect(await confirm(c, good)).toBe(400); // used up
    expect(await confirm(elsewhere, key.get(await options(elsewhere), { count: 3 }))).toBe(400); // a copy that fell behind
    expect(await state(elsewhere)).toEqual([false, 'needed']);
  });

  it('won’t add a passkey with the challenge for confirming one, or without a fingerprint or PIN', async () => {
    const c = await login('site');
    const o = await call('POST', `${S}/passkeys/options`, c, { password: PW });
    expect((await call('POST', `${S}/passkeys`, c, { response: new Passkey().create(o.json, { verify: false }) })).status).toBe(400);
    const { key } = await add(c);
    const locked = await login('site');
    expect((await call('POST', `${S}/passkeys`, locked, { response: new Passkey().create(await options(locked)) })).status).toBe(400);
    expect((await add(c, key, undefined)).status).toBe(400); // the same one twice
    expect((await db.query('select 1 from passkeys')).rows).toHaveLength(1);
  });

  it('takes each recovery code once, however it’s typed, and limits guesses', async () => {
    const { json } = await add(await login('site'));
    const c = await login('site');
    const typed = json.codes[0].toLowerCase().replaceAll('-', ' ');
    expect((await call('POST', `${S}/confirm`, c, { code: typed })).status).toBe(200);
    expect(await state(c)).toEqual([true, 'done']);
    expect((await call('GET', S, c)).json.codesLeft).toBe(9);
    const again = await login('site');
    for (let i = 0; i < 5; i++) expect((await call('POST', `${S}/confirm`, again, { code: typed })).status).toBe(400);
    expect((await call('POST', `${S}/confirm`, again, { code: json.codes[1] })).status).toBe(429);
    const fresh = (await call('POST', `${S}/codes`, c, {})).json.codes;
    expect(fresh).toHaveLength(10);
    app = createApp(db, { publicUrl: ORIGIN });
    expect((await call('POST', `${S}/confirm`, again, { code: json.codes[1] })).status).toBe(400); // replaced
    expect((await call('POST', `${S}/confirm`, again, { code: fresh[0] })).status).toBe(200);
  });

  it('lasts twelve hours, and ends when the password changes', async () => {
    const c = await login('site');
    await add(c);
    await db.query("update sessions set second_step_at = now() - interval '11 hours'");
    expect(await state(c)).toEqual([true, 'done']);
    await db.query("update sessions set second_step_at = now() - interval '13 hours'");
    expect(await state(c)).toEqual([false, 'needed']);
    await db.query('update sessions set second_step_at = now()');
    const changed = await call('POST', '/auth/change-password', c, { currentPassword: PW, newPassword: PW });
    expect(changed.status).toBe(200);
    expect(await state(changed.cookie)).toEqual([false, 'needed']);
  });

  it('is off again when the last passkey goes, and notes each change in the site’s activity', async () => {
    const c = await login('site');
    const { key } = await add(c);
    expect((await call('DELETE', `${S}/passkeys/nope`, c)).status).toBe(404);
    expect((await call('DELETE', `${S}/passkeys/${key.id.toString('base64url')}`, c)).status).toBe(200);
    expect(await state(c)).toEqual([true, 'none']);
    expect((await call('GET', S, c)).json).toEqual({ state: 'none', passkeys: [], codesLeft: 0 });
    const kinds = (await call('GET', '/auth/activity', c)).json.entries.map((e: { kind: string; org: string | null }) => [e.kind, e.org]);
    expect(kinds).toEqual([['passkey_remove', null], ['passkey_add', null]]);
  });

  it('gives API keys no administrator powers, and can be reset from the command line', async () => {
    const c = await login('site');
    await add(c);
    const { key } = await createApiKey(db, ids.site, 'Script');
    const viaKey = await app.request('/api/auth/accounts', { headers: { authorization: `Bearer ${key}` } });
    expect(viaKey.status).toBe(401);
    await expect(run(db, ['second-step', 'reset', 'nobody@example.com'], () => {})).rejects.toThrow('no organiser');
    await run(db, ['second-step', 'reset', 'SITE@example.com'], () => {});
    expect((await call('GET', '/auth/me', c)).status).toBe(401);
    expect(await state(await login('site'))).toEqual([true, 'none']);
  });
});
