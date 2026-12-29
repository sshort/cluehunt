// Organiser accounts: scrypt password hashes and server-side sessions. The
// browser holds a random token in an HttpOnly cookie; the database holds only
// its SHA-256, so a database leak doesn't hand out live sessions.
import { createHash, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { Queryable } from './db';
import { DEFAULT_RULE, passwordProblem, type PasswordRule } from '../src/shared/password';

export type Role = 'owner' | 'editor' | 'gm' | 'crew';
export const ROLES: Role[] = ['owner', 'editor', 'gm', 'crew'];

export interface Organiser {
  id: string;
  email: string;
  name: string;
  /** May use administrator powers now: false while `secondStep` is 'needed'. */
  siteAdmin: boolean;
  /** Site administrators, from a sign-in: no passkey yet, one to confirm, or confirmed (secondStep.ts). */
  secondStep?: 'none' | 'needed' | 'done';
}

/** How long a confirmed second step lasts, in one sign-in. */
export const SECOND_STEP_HOURS = 12;
export const SESSION_COOKIE = 'cluehunt_session';
export const SESSION_DAYS = 30;
export class PasswordPolicyError extends Error {}
/** A request about accounts that can't be done as asked (shown to the administrator). */
export class AccountError extends Error {}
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

/** The site's password rule (Accounts → Password rule). */
export async function passwordRule(q: Queryable): Promise<PasswordRule> {
  const r = (await q.query<Omit<PasswordRule, 'maxLength'>>(
    `select password_min_length as "minLength", require_lower as "requireLower", require_upper as "requireUpper",
            require_number as "requireNumber", require_symbol as "requireSymbol"
     from auth_settings where id = 'site'`,
  )).rows[0];
  return r ? { ...DEFAULT_RULE, ...r } : DEFAULT_RULE;
}

export async function savePasswordRule(q: Queryable, rule: Omit<PasswordRule, 'maxLength'>): Promise<PasswordRule> {
  await q.query(
    "update auth_settings set password_min_length = $1, require_lower = $2, require_upper = $3, require_number = $4, require_symbol = $5 where id = 'site'",
    [rule.minLength, rule.requireLower, rule.requireUpper, rule.requireNumber, rule.requireSymbol],
  );
  return passwordRule(q);
}

export { passwordProblem };

/** A dummy hash to compare against when the email is unknown, so timing doesn't reveal accounts. */
let dummy: Promise<string> | null = null;

export async function checkLogin(q: Queryable, email: string, password: string): Promise<Organiser | null> {
  const row = (await q.query<Organiser & { password_hash: string; suspended_at: string | null }>('select id, email, name, is_site_admin as "siteAdmin", password_hash, suspended_at from organisers where lower(email) = lower($1)', [email.trim()])).rows[0];
  if (!row) {
    await verifyPassword(password, await (dummy ??= hashPassword('not-a-real-password')));
    return null;
  }
  if (!(await verifyPassword(password, row.password_hash))) return null;
  // Said only to someone who knows the password.
  if (row.suspended_at) throw new AccountError('This account is suspended. Ask the site administrator.');
  return { id: row.id, email: row.email, name: row.name, siteAdmin: row.siteAdmin };
}

/**
 * Add an account. `password` must meet the site's rule, unless it's a placeholder: a random
 * one nobody knows, for an account whose owner sets their own with an emailed setup link.
 */
export async function addOrganiser(q: Queryable, email: string, name: string, password: string, siteAdmin = false, placeholder = false): Promise<Organiser> {
  const e = email.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new AccountError('That isn’t an email address.');
  if ((await q.query('select 1 from organisers where lower(email) = lower($1)', [e])).rows.length) throw new AccountError('There’s already an account with that email.');
  const problem = placeholder ? null : passwordProblem(password, await passwordRule(q));
  if (problem) throw new PasswordPolicyError(problem);
  const o: Organiser = { id: `o_${randomUUID()}`, email: e, name: name.trim(), siteAdmin: false };
  const inserted = (await q.query<{ is_site_admin: boolean }>('insert into organisers (id, email, name, password_hash, is_site_admin) values ($1, $2, $3, $4, $5 or not exists (select 1 from organisers)) returning is_site_admin', [o.id, o.email, o.name, await hashPassword(password), siteAdmin])).rows[0];
  o.siteAdmin = inserted.is_site_admin;
  return o;
}

export interface Account extends Organiser {
  createdAt: string;
  /** How many games the account belongs to. */
  games: number;
  suspended: boolean;
  lastSignInAt: string | null;
}

/** Every organiser account, for the site administrators' Accounts list. */
export async function listAccounts(q: Queryable): Promise<Account[]> {
  return (await q.query<Account>(
    `select o.id, o.email, o.name, o.is_site_admin as "siteAdmin", o.created_at as "createdAt", o.suspended_at is not null as suspended, o.last_sign_in_at as "lastSignInAt",
            (select count(*)::int from game_members m where m.organiser_id = o.id) as games
     from organisers o order by o.created_at, o.email`,
  )).rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt).toISOString(), lastSignInAt: r.lastSignInAt ? new Date(r.lastSignInAt).toISOString() : null }));
}

/**
 * Suspend an account, or end its suspension. Suspended, it is signed out everywhere, can't sign in
 * and its API keys stop; its games, and anyone else on them, carry on. Never your own, so the site
 * always keeps an administrator who can sign in.
 */
export async function setSuspended(q: Queryable, id: string, by: Organiser, suspended: boolean): Promise<Organiser> {
  if (id === by.id) throw new AccountError('You can’t suspend your own account.');
  // One at a time, and only by someone not suspended meanwhile (two administrators suspending each other).
  const admins = (await q.query<{ id: string }>('select id from organisers where is_site_admin and suspended_at is null order by id for update')).rows;
  if (!admins.some((a) => a.id === by.id)) throw new AccountError('Only site administrators can manage accounts.');
  const o = (await q.query<Organiser>(`update organisers set suspended_at = case when $2 then coalesce(suspended_at, now()) end where id = $1 returning id, email, name, is_site_admin as "siteAdmin"`, [id, suspended])).rows[0];
  if (!o) throw new AccountError('That account no longer exists.');
  if (suspended) await signOutEverywhere(q, id);
  return o;
}

export const emailOf = async (q: Queryable, id: string) => (await q.query<{ email: string }>('select email from organisers where id = $1', [id])).rows[0]?.email ?? '';

/**
 * Give an account another email, say when its owner has lost the old one. Its games, roles and password
 * stay. It's signed out, and links already sent to the old address stop working. Gives the old email.
 */
export async function changeEmail(q: Queryable, id: string, raw: string, keepToken?: string): Promise<string> {
  const email = raw.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new AccountError('That isn’t an email address.');
  const was = (await q.query<{ email: string }>('select email from organisers where id = $1 for update', [id])).rows[0]?.email;
  if (!was) throw new AccountError('That account no longer exists.');
  if (was === email) throw new AccountError('That’s already its email.');
  if ((await q.query('select 1 from organisers where lower(email) = lower($1) and id <> $2', [email, id])).rows.length) throw new AccountError('There’s already an account with that email.');
  await q.query('update organisers set email = $2 where id = $1', [id, email]);
  await q.query('delete from password_resets where organiser_id = $1', [id]);
  await signOutEverywhere(q, id, keepToken);
  return was;
}

/** End every sign-in of an account, except (for your own) the one you're using. API keys keep working. */
export async function signOutEverywhere(q: Queryable, id: string, keepToken?: string): Promise<number> {
  await q.query('update remote_sign_ins set consumed_at = now() where approved_by = $1 and consumed_at is null', [id]); // a TV about to sign in
  return (await q.query('delete from sessions where organiser_id = $1 and token_hash is distinct from $2 returning token_hash', [id, keepToken ? tokenHash(keepToken) : null])).rows.length;
}

/** Make an account an administrator or an organiser. The site always keeps one administrator. */
export async function setSiteAdmin(q: Queryable, id: string, siteAdmin: boolean): Promise<void> {
  const admins = (await q.query<{ id: string }>('select id from organisers where is_site_admin and suspended_at is null for update')).rows.map((r) => r.id);
  if (!siteAdmin && admins.length === 1 && admins[0] === id) throw new AccountError('The site needs at least one administrator. Make someone else an administrator first.');
  const done = await q.query('update organisers set is_site_admin = $2 where id = $1 returning id', [id, siteAdmin]);
  if (!done.rows.length) throw new AccountError('That account no longer exists.');
}

export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createRemoteSignIn(q: Queryable) {
  const id = randomBytes(18).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const displayCode = String(randomBytes(4).readUInt32BE() % 1_000_000).padStart(6, '0');
  await q.query('delete from remote_sign_ins where expires_at < now()');
  await q.query("insert into remote_sign_ins (id, verifier_hash, display_code, expires_at) values ($1, $2, $3, now() + interval '5 minutes')", [id, tokenHash(verifier), displayCode]);
  return { id, verifier, displayCode, expiresAt: new Date(Date.now() + 5 * 60_000).toISOString() };
}

export async function remoteSignInInfo(q: Queryable, id: string) {
  return (await q.query<{ display_code: string; approved_by: string | null }>('select display_code, approved_by from remote_sign_ins where id = $1 and expires_at > now() and consumed_at is null', [id])).rows[0] ?? null;
}

export async function approveRemoteSignIn(q: Queryable, id: string, organiserId: string): Promise<boolean> {
  const rows = (await q.query('update remote_sign_ins set approved_by = $2 where id = $1 and approved_by is null and consumed_at is null and expires_at > now() returning id', [id, organiserId])).rows;
  return rows.length === 1;
}

export async function claimRemoteSignIn(q: Queryable, id: string, verifier: string): Promise<{ status: 'pending' | 'expired' | 'approved'; token?: string }> {
  const row = (await q.query<{ approved_by: string | null }>('select approved_by from remote_sign_ins where id = $1 and verifier_hash = $2 and expires_at > now() and consumed_at is null for update', [id, tokenHash(verifier)])).rows[0];
  if (!row) return { status: 'expired' };
  if (!row.approved_by) return { status: 'pending' };
  await q.query('update remote_sign_ins set consumed_at = now() where id = $1', [id]);
  return { status: 'approved', token: await startSession(q, row.approved_by) };
}

export async function startSession(q: Queryable, organiserId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await q.query(`insert into sessions (token_hash, organiser_id, expires_at) values ($1, $2, now() + interval '${SESSION_DAYS} days')`, [tokenHash(token), organiserId]);
  await q.query('update organisers set last_sign_in_at = now() where id = $1', [organiserId]);
  // Housekeeping: expired sessions go when someone signs in.
  await q.query('delete from sessions where expires_at < now()');
  return token;
}

export async function sessionOrganiser(q: Queryable, token: string | undefined): Promise<Organiser | null> {
  if (!token) return null;
  const row = (await q.query<Organiser & { confirmed: boolean; passkey: boolean }>(
    `select o.id, o.email, o.name, o.is_site_admin as "siteAdmin", coalesce(s.second_step_at > now() - interval '${SECOND_STEP_HOURS} hours', false) as confirmed,
            exists (select 1 from passkeys p where p.organiser_id = o.id) as passkey
     from sessions s join organisers o on o.id = s.organiser_id where s.token_hash = $1 and s.expires_at > now() and o.suspended_at is null`, [tokenHash(token)])).rows[0];
  if (!row) return null;
  const { confirmed, passkey, ...o } = row;
  if (!o.siteAdmin) return o;
  const secondStep = !passkey ? 'none' : confirmed ? 'done' : 'needed';
  return { ...o, siteAdmin: secondStep !== 'needed', secondStep };
}

export async function endSession(q: Queryable, token: string | undefined) {
  if (token) await q.query('delete from sessions where token_hash = $1', [tokenHash(token)]);
}

/** Create a single-use reset link for an existing account. Unknown addresses get no token. */
export async function createPasswordReset(q: Queryable, email: string): Promise<{ email: string; token: string } | null> {
  const account = (await q.query<{ id: string; email: string }>('select id, email from organisers where lower(email) = lower($1) and suspended_at is null for update', [email.trim()])).rows[0];
  if (!account) return null;
  const token = randomBytes(32).toString('base64url');
  await q.query("insert into password_resets (token_hash, organiser_id, expires_at) values ($1, $2, now() + interval '30 minutes')", [tokenHash(token), account.id]);
  await q.query('delete from password_resets where expires_at < now()');
  return { email: account.email, token };
}

export async function revokePasswordReset(q: Queryable, token: string) {
  await q.query('delete from password_resets where token_hash = $1', [tokenHash(token)]);
}

/** Consume one reset token and sign out all existing sessions. */
export async function resetPassword(q: Queryable, token: string, password: string): Promise<boolean> {
  const candidate = (await q.query<{ organiser_id: string }>(
    'select organiser_id from password_resets where token_hash = $1 and used_at is null and expires_at > now()', [tokenHash(token)],
  )).rows[0];
  if (!candidate) return false;
  // Serialize all reset requests for this organiser before checking the token again.
  await q.query('select id from organisers where id = $1 for update', [candidate.organiser_id]);
  const row = (await q.query<{ organiser_id: string }>(
    'select organiser_id from password_resets where token_hash = $1 and used_at is null and expires_at > now() for update', [tokenHash(token)],
  )).rows[0];
  if (!row) return false;
  const problem = passwordProblem(password, await passwordRule(q));
  if (problem) throw new PasswordPolicyError(problem);
  await q.query('update organisers set password_hash = $2 where id = $1', [row.organiser_id, await hashPassword(password)]);
  await q.query('delete from sessions where organiser_id = $1', [row.organiser_id]);
  await q.query('update password_resets set used_at = now() where organiser_id = $1 and used_at is null', [row.organiser_id]);
  return true;
}

/** Change a signed-in organiser's password and replace their session. */
export async function changePassword(q: Queryable, organiserId: string, current: string, next: string): Promise<string | null> {
  const row = (await q.query<{ password_hash: string }>('select password_hash from organisers where id = $1 for update', [organiserId])).rows[0];
  if (!row || !(await verifyPassword(current, row.password_hash))) return null;
  const problem = passwordProblem(next, await passwordRule(q));
  if (problem) throw new PasswordPolicyError(problem);
  await q.query('update organisers set password_hash = $2 where id = $1', [organiserId, await hashPassword(next)]);
  await q.query('delete from sessions where organiser_id = $1', [organiserId]);
  await q.query('delete from password_resets where organiser_id = $1', [organiserId]);
  return startSession(q, organiserId);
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

/* ---------------- API keys ---------------- */

/** An API key as its owner sees it: never the key itself, only its first characters. */
export interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  /** Can also save hunts: create games, save drafts and their pictures (never publish or delete). */
  canEdit: boolean;
}

export const API_KEY_PREFIX = 'chk_';
export const MAX_API_KEYS = 10;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

/** Make a key for scripts. The key is returned once; only its hash is stored. */
export async function createApiKey(q: Queryable, organiserId: string, name: string, canEdit = false, orgId: string | null = null): Promise<{ key: string; apiKey: ApiKey }> {
  const n = (await q.query<{ n: number }>('select count(*)::int as n from api_keys where organiser_id = $1', [organiserId])).rows[0].n;
  if (n >= MAX_API_KEYS) throw new AccountError(`You already have ${MAX_API_KEYS} API keys. Revoke one first.`);
  const key = API_KEY_PREFIX + randomBytes(32).toString('base64url');
  const id = randomUUID();
  const label = name.trim().slice(0, 60) || 'API key';
  const row = (await q.query<{ created_at: string }>('insert into api_keys (id, organiser_id, name, prefix, token_hash, can_edit, org_id) values ($1, $2, $3, $4, $5, $6, $7) returning created_at',
    [id, organiserId, label, key.slice(0, 10), tokenHash(key), canEdit, orgId])).rows[0];
  return { key, apiKey: { id, name: label, prefix: key.slice(0, 10), createdAt: iso(row.created_at)!, lastUsedAt: null, canEdit } };
}

export async function listApiKeys(q: Queryable, organiserId: string): Promise<ApiKey[]> {
  const rows = (await q.query<{ id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; can_edit: boolean }>(
    'select id, name, prefix, created_at, last_used_at, can_edit from api_keys where organiser_id = $1 order by created_at', [organiserId])).rows;
  return rows.map((r) => ({ id: r.id, name: r.name, prefix: r.prefix, createdAt: iso(r.created_at)!, lastUsedAt: iso(r.last_used_at), canEdit: r.can_edit }));
}

export async function revokeApiKey(q: Queryable, organiserId: string, id: string): Promise<{ name: string; org_id: string } | null> {
  return (await q.query<{ name: string; org_id: string }>('delete from api_keys where id = $1 and organiser_id = $2 returning name, org_id', [id, organiserId])).rows[0] ?? null;
}

/** The organiser an API key belongs to, and whether it can save hunts (null: no such key). Notes when it was last used. */
export async function apiKeyOrganiser(q: Queryable, key: string | undefined): Promise<{ organiser: Organiser; canEdit: boolean; orgId: string | null } | null> {
  if (!key?.startsWith(API_KEY_PREFIX)) return null;
  const row = (await q.query<Organiser & { keyId: string; canEdit: boolean; orgId: string }>('select o.id, o.email, o.name, k.id as "keyId", k.can_edit as "canEdit", k.org_id as "orgId" from api_keys k join organisers o on o.id = k.organiser_id where k.token_hash = $1 and o.suspended_at is null', [tokenHash(key)])).rows[0];
  if (!row) return null;
  await q.query('update api_keys set last_used_at = now() where id = $1', [row.keyId]);
  // A key never carries administrator powers.
  return { organiser: { id: row.id, email: row.email, name: row.name, siteAdmin: false }, canEdit: row.canEdit, orgId: row.orgId };
}
