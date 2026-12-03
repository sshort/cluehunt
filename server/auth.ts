// Organiser accounts: scrypt password hashes and server-side sessions. The
// browser holds a random token in an HttpOnly cookie; the database holds only
// its SHA-256, so a database leak doesn't hand out live sessions.
import { createHash, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { Queryable } from './db';

export type Role = 'owner' | 'editor' | 'gm' | 'crew';
export const ROLES: Role[] = ['owner', 'editor', 'gm', 'crew'];

export interface Organiser {
  id: string;
  email: string;
  name: string;
}

export const SESSION_COOKIE = 'cluehunt_session';
export const SESSION_DAYS = 30;
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

const scrypt = (pw: string, salt: Buffer, len: number, o: ScryptOptions) =>
  new Promise<Buffer>((res, rej) => scryptCb(pw, salt, len, o, (err, key) => (err ? rej(err) : res(key))));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split('$');
  if (alg !== 'scrypt' || !hash) return false;
  const want = Buffer.from(hash, 'base64');
  const got = await scrypt(password.normalize('NFKC'), Buffer.from(salt, 'base64'), want.length, { N: +n, r: +r, p: +p, maxmem: SCRYPT.maxmem });
  return timingSafeEqual(want, got);
}

export function passwordProblem(password: string): string | null {
  const configured = process.env.CLUEHUNT_PASSWORD_MIN_LENGTH;
  const min = configured === undefined ? 15 : Number(configured);
  if (!Number.isInteger(min) || min < 1 || min > 200) throw new Error('CLUEHUNT_PASSWORD_MIN_LENGTH must be an integer from 1 to 200.');
  if (password.length < min) return `Use at least ${min} characters.`;
  if (password.length > 200) return 'Use at most 200 characters.';
  return null;
}

/** A dummy hash to compare against when the email is unknown, so timing doesn't reveal accounts. */
let dummy: Promise<string> | null = null;

export async function checkLogin(q: Queryable, email: string, password: string): Promise<Organiser | null> {
  const row = (await q.query<Organiser & { password_hash: string }>('select id, email, name, password_hash from organisers where lower(email) = lower($1)', [email.trim()])).rows[0];
  if (!row) {
    await verifyPassword(password, await (dummy ??= hashPassword('not-a-real-password')));
    return null;
  }
  if (!(await verifyPassword(password, row.password_hash))) return null;
  return { id: row.id, email: row.email, name: row.name };
}

export async function addOrganiser(q: Queryable, email: string, name: string, password: string): Promise<Organiser> {
  const e = email.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('That isn’t an email address.');
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  const o: Organiser = { id: `o_${randomUUID()}`, email: e, name: name.trim() };
  await q.query('insert into organisers (id, email, name, password_hash) values ($1, $2, $3, $4)', [o.id, o.email, o.name, await hashPassword(password)]);
  return o;
}

export async function setPassword(q: Queryable, email: string, password: string): Promise<boolean> {
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  const r = await q.query<{ id: string }>('update organisers set password_hash = $2 where lower(email) = lower($1) returning id', [email.trim(), await hashPassword(password)]);
  if (!r.rows[0]) return false;
  await q.query('delete from sessions where organiser_id = $1', [r.rows[0].id]); // sign out everywhere
  return true;
}

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function startSession(q: Queryable, organiserId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await q.query(`insert into sessions (token_hash, organiser_id, expires_at) values ($1, $2, now() + interval '${SESSION_DAYS} days')`, [tokenHash(token), organiserId]);
  // Housekeeping: expired sessions go when someone signs in.
  await q.query('delete from sessions where expires_at < now()');
  return token;
}

export async function sessionOrganiser(q: Queryable, token: string | undefined): Promise<Organiser | null> {
  if (!token) return null;
  const row = (await q.query<Organiser>('select o.id, o.email, o.name from sessions s join organisers o on o.id = s.organiser_id where s.token_hash = $1 and s.expires_at > now()', [tokenHash(token)])).rows[0];
  return row ?? null;
}

export async function endSession(q: Queryable, token: string | undefined) {
  if (token) await q.query('delete from sessions where token_hash = $1', [tokenHash(token)]);
}

/** Failed sign-ins per email and per address: at most `max` in `windowMs`. */
export class LoginLimiter {
  private hits = new Map<string, number[]>();
  constructor(private max = 10, private windowMs = 15 * 60_000) {}
  blocked(keys: string[], now = Date.now()): boolean {
    return keys.some((k) => this.recent(k, now).length >= this.max);
  }
  fail(keys: string[], now = Date.now()) {
    for (const k of keys) this.hits.set(k, [...this.recent(k, now), now]);
    if (this.hits.size > 10_000) this.hits.clear(); // bounded memory under attack
  }
  private recent(k: string, now: number) {
    return (this.hits.get(k) ?? []).filter((t) => now - t < this.windowMs);
  }
}
