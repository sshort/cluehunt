// Site administrators' second sign-in step (organisations phase 5d): a passkey (fingerprint, face or
// device PIN), or a one-use recovery code. Signing in works as before, with a password. What a second
// step opens is the administrator's powers: until this sign-in has confirmed one, auth.ts
// sessionOrganiser says `siteAdmin: false`, so every administrator check refuses by itself.
//
// An administrator with no passkey keeps their powers (nobody is locked out by an update), except
// support visits, which need one.
import { randomBytes, randomUUID } from 'node:crypto';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import type { PasskeyInfo, SecondStepInfo } from '../src/shared/api';
import { act } from './activity';
import { tokenHash, verifyPassword, type Organiser } from './auth';
import type { Db, Queryable } from './db';
import { ApiError } from './games';

export const RECOVERY_CODES = 10;
export const MAX_PASSKEYS = 10;
type Purpose = 'add' | 'confirm';
/** Where passkeys belong: the site's address. */
export interface Site { origin: string }
const rpId = (s: Site) => new URL(s.origin).hostname;

interface Row { id: string; public_key: string; counter: string | number; transports: string[]; name: string; created_at: string; last_used_at: string | null }
const passkeys = async (q: Queryable, who: string) => (await q.query<Row>('select id, public_key, counter, transports, name, created_at, last_used_at from passkeys where organiser_id = $1 order by created_at, id', [who])).rows;
const cred = (r: Row) => ({ id: r.id, transports: r.transports as never });
const iso = (v: string) => new Date(v).toISOString();

export async function secondStepInfo(q: Queryable, o: Organiser): Promise<SecondStepInfo> {
  const keys = (await passkeys(q, o.id)).map((r): PasskeyInfo => ({ id: r.id, name: r.name, createdAt: iso(r.created_at), lastUsedAt: r.last_used_at ? iso(r.last_used_at) : null }));
  const codesLeft = (await q.query<{ n: number }>('select count(*)::int as n from recovery_codes where organiser_id = $1', [o.id])).rows[0].n;
  return { state: o.secondStep!, passkeys: keys, codesLeft };
}

/** One challenge per sign-in, for five minutes and one purpose. */
async function setChallenge(q: Queryable, token: string, purpose: Purpose, challenge: string) {
  await q.query("update sessions set challenge = $2, challenge_until = now() + interval '5 minutes' where token_hash = $1", [tokenHash(token), `${purpose}:${challenge}`]);
}
/** Used up by asking, whether or not what follows checks out: so it commits by itself. */
async function takeChallenge(db: Db, token: string, purpose: Purpose): Promise<string> {
  const found = await db.tx(async (q) => {
    const r = (await q.query<{ challenge: string | null; fresh: boolean }>('select challenge, challenge_until > now() as fresh from sessions where token_hash = $1 for update', [tokenHash(token)])).rows[0];
    await q.query('update sessions set challenge = null, challenge_until = null where token_hash = $1', [tokenHash(token)]);
    return r?.fresh && r.challenge?.startsWith(`${purpose}:`) ? r.challenge.slice(purpose.length + 1) : null;
  });
  if (!found) throw new ApiError(400, 'That took too long. Try again.');
  return found;
}
const confirmed = (q: Queryable, token: string) => q.query('update sessions set second_step_at = now() where token_hash = $1', [tokenHash(token)]);

const mustBeDone = (o: Organiser) => {
  if (o.secondStep !== 'done') throw new ApiError(403, 'Confirm it’s you first, with a passkey or a recovery code.');
};

/** Is this the account's password? Asked for the first passkey, so an unlocked computer isn't enough to add one. */
export async function passwordIs(q: Queryable, id: string, password: string): Promise<boolean> {
  const r = (await q.query<{ password_hash: string }>('select password_hash from organisers where id = $1', [id])).rows[0];
  return !!r && verifyPassword(password, r.password_hash);
}

export async function addOptions(q: Queryable, o: Organiser, token: string, site: Site) {
  if (o.secondStep !== 'none') mustBeDone(o);
  const have = await passkeys(q, o.id);
  if (have.length >= MAX_PASSKEYS) throw new ApiError(400, `You already have ${MAX_PASSKEYS} passkeys. Remove one first.`);
  const options = await generateRegistrationOptions({
    rpName: 'Cluehunt', rpID: rpId(site), userName: o.email, userDisplayName: o.name || o.email, userID: new TextEncoder().encode(o.id) as never,
    attestationType: 'none', excludeCredentials: have.map(cred), authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
  });
  await setChallenge(q, token, 'add', options.challenge);
  return options;
}

/** Save the passkey the device made. The first one comes with recovery codes, shown once. */
export async function addPasskey(db: Db, o: Organiser, token: string, site: Site, response: unknown, rawName: string): Promise<{ codes?: string[] }> {
  const challenge = await takeChallenge(db, token, 'add');
  const v = await verifyRegistrationResponse({ response: response as never, expectedChallenge: challenge, expectedOrigin: site.origin, expectedRPID: rpId(site), requireUserVerification: true }).catch(() => null);
  if (!v?.verified) throw new ApiError(400, 'That passkey couldn’t be checked. Try again.');
  const c = v.registrationInfo.credential;
  const name = rawName.replace(/\s+/g, ' ').trim().slice(0, 60) || 'Passkey';
  return db.tx(async (q) => {
    await q.query('select 1 from organisers where id = $1 for update', [o.id]); // one at a time: which is the first?
    const first = (await passkeys(q, o.id)).length === 0;
    if (!first) mustBeDone(o); // another sign-in added one meanwhile
    const added = await q.query('insert into passkeys (id, organiser_id, public_key, counter, transports, name) values ($1, $2, $3, $4, $5, $6) on conflict (id) do nothing returning id',
      [c.id, o.id, Buffer.from(c.publicKey).toString('base64url'), c.counter, JSON.stringify(c.transports ?? []), name]);
    if (!added.rows.length) throw new ApiError(400, 'That passkey is already here.');
    await confirmed(q, token);
    await act(q, o, 'passkey_add', null, name);
    return first ? { codes: await newCodes(q, o.id) } : {};
  });
}

export async function removePasskey(q: Queryable, o: Organiser, id: string): Promise<void> {
  mustBeDone(o);
  await q.query('select 1 from organisers where id = $1 for update', [o.id]);
  const gone = (await q.query<{ name: string }>('delete from passkeys where id = $1 and organiser_id = $2 returning name', [id, o.id])).rows[0];
  if (!gone) throw new ApiError(404, 'That passkey has already gone.');
  // With none left the second step is off, and codes for it mean nothing.
  if (!(await passkeys(q, o.id)).length) await q.query('delete from recovery_codes where organiser_id = $1', [o.id]);
  await act(q, o, 'passkey_remove', null, gone.name);
}

export async function confirmOptions(q: Queryable, o: Organiser, token: string, site: Site) {
  const have = await passkeys(q, o.id);
  if (!have.length) throw new ApiError(400, 'You have no passkey yet. Add one under Your account.');
  const options = await generateAuthenticationOptions({ rpID: rpId(site), allowCredentials: have.map(cred), userVerification: 'required' });
  await setChallenge(q, token, 'confirm', options.challenge);
  return options;
}

export async function confirmPasskey(db: Db, o: Organiser, token: string, site: Site, response: unknown): Promise<void> {
  const challenge = await takeChallenge(db, token, 'confirm');
  const wrong = new ApiError(400, 'That passkey couldn’t be checked. Try again, or use a recovery code.');
  const id = (response as { id?: unknown } | null)?.id;
  const key = (await passkeys(db, o.id)).find((k) => k.id === id);
  if (!key) throw wrong;
  const v = await verifyAuthenticationResponse({
    response: response as never, expectedChallenge: challenge, expectedOrigin: site.origin, expectedRPID: rpId(site), requireUserVerification: true,
    credential: { id: key.id, publicKey: new Uint8Array(Buffer.from(key.public_key, 'base64url')), counter: Number(key.counter), transports: key.transports as never },
  }).catch(() => null);
  if (!v?.verified) throw wrong;
  await db.tx(async (q) => {
    const still = await q.query('update passkeys set counter = $3, last_used_at = now() where id = $1 and organiser_id = $2 returning id', [key.id, o.id, v.authenticationInfo.newCounter]);
    if (!still.rows.length) throw wrong; // removed meanwhile
    await confirmed(q, token);
  });
}

/* ---------------- recovery codes ---------------- */

// 32 characters with none that look alike (no 0/O, 1/I): 12 of them hold 60 bits, so a plain hash will do.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => [...randomBytes(12)].map((b) => ALPHABET[b % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');
const codeHash = (code: string) => tokenHash(`recovery:${code.toUpperCase().replace(/[^0-9A-Z]/g, '')}`);

async function newCodes(q: Queryable, who: string): Promise<string[]> {
  const codes = Array.from({ length: RECOVERY_CODES }, newCode);
  await q.query('delete from recovery_codes where organiser_id = $1', [who]);
  for (const c of codes) await q.query('insert into recovery_codes (id, organiser_id, code_hash) values ($1, $2, $3)', [randomUUID(), who, codeHash(c)]);
  return codes;
}

/** Ten new codes; the old ones stop working. */
export async function replaceCodes(q: Queryable, o: Organiser): Promise<string[]> {
  mustBeDone(o);
  await q.query('select 1 from organisers where id = $1 for update', [o.id]);
  await act(q, o, 'recovery_new', null);
  return newCodes(q, o.id);
}

export async function useCode(q: Queryable, o: Organiser, token: string, code: string): Promise<boolean> {
  const used = await q.query('delete from recovery_codes where organiser_id = $1 and code_hash = $2 returning id', [o.id, codeHash(code)]);
  if (!used.rows.length) return false;
  await confirmed(q, token);
  await act(q, o, 'recovery_used', null);
  return true;
}

/** From the server's command line only: someone who lost every passkey and code starts again with their password. */
export async function resetSecondStep(q: Queryable, email: string): Promise<boolean> {
  const o = (await q.query<{ id: string }>('select id from organisers where lower(email) = lower($1)', [email.trim()])).rows[0];
  if (!o) return false;
  await q.query('delete from passkeys where organiser_id = $1', [o.id]);
  await q.query('delete from recovery_codes where organiser_id = $1', [o.id]);
  await q.query('delete from sessions where organiser_id = $1', [o.id]);
  return true;
}
