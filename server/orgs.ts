// Organisations, phase 4: who is in one, their roles, and email invites (docs/BUILD_PLAN.md).
//
// Organisation roles: admin (opens every game in it, manages its people) and member (makes games,
// shares its Workshop). Someone invited to a single game is a Guest: on the game, in no list of the
// organisation's, and unable to make games or invite. An invite is a one-use link that lasts 7 days
// and works only for the email it was sent to; only the token's hash is stored. Nothing here tells
// an inviter whether an email already has an account.
import { randomBytes, randomUUID } from 'node:crypto';
import { addOrganiser, ROLES, startSession, tokenHash, type Organiser, type Role } from './auth';
import { act } from './activity';
import type { Queryable } from './db';
import { ApiError, type GameRow } from './games';
import { checkPeople, orgRoom } from './limits';
import { closingOf } from './orgClose';
import { youngSettings } from './young';

export type OrgRole = 'admin' | 'member';
export const INVITE_DAYS = 7;
/** Invites waiting in one organisation at a time. */
export const MAX_INVITES = 100;

export interface MyOrg { id: string; name: string; role: OrgRole | null }
export interface Invite { id: string; email: string; role: string; gameTitle: string | null; invitedBy: string | null; expiresAt: string; expired: boolean }
/** An invite just made or renewed: what its email needs. The token is never stored. */
export interface SentInvite { id: string; email: string; token: string; place: string; inviter: string }

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
function cleanEmail(raw: string): string {
  const e = raw.trim();
  if (!EMAIL.test(e) || e.length > 200) throw new ApiError(400, 'That isn’t an email address.');
  return e;
}

/** The organisations this organiser is in; first, the one what they make goes to unless they pick (as org_for_organiser, migration 024). */
export async function myOrgs(q: Queryable, organiserId: string): Promise<MyOrg[]> {
  return (await q.query<MyOrg>('select g.id, g.name, m.role from org_members m join orgs g on g.id = m.org_id where m.organiser_id = $1 order by (m.role = \'admin\') desc, m.created_at, g.id', [organiserId])).rows;
}

/** The organisations they may manage: those they're admin of, and for a site administrator every one. */
export async function managedOrgs(q: Queryable, o: Organiser): Promise<MyOrg[]> {
  return (await q.query<MyOrg>(
    `select g.id, g.name, m.role from orgs g left join org_members m on m.org_id = g.id and m.organiser_id = $1
     where m.role = 'admin' or $2 order by g.created_at, g.id`, [o.id, o.siteAdmin])).rows;
}

const roleIn = async (q: Queryable, orgId: string, organiserId: string) =>
  (await q.query<{ role: OrgRole }>('select role from org_members where org_id = $1 and organiser_id = $2', [orgId, organiserId])).rows[0]?.role ?? null;

/** Guests are in no organisation, so what they made would have nowhere to belong. */
export async function mustBeMember(q: Queryable, organiserId: string, orgId?: string) {
  const ok = (await q.query('select 1 from org_members where organiser_id = $1 and ($2::text is null or org_id = $2) limit 1', [organiserId, orgId ?? null])).rows.length;
  if (!ok) throw new ApiError(403, 'You’re a guest on the games you’ve been invited to, so you can’t make new ones. Ask the organisation’s admin to invite you to the organisation.');
}

interface OrgRow { id: string; name: string; guest_invites: boolean }

const personName = async (q: Queryable, id: string) => (await q.query<{ n: string }>("select coalesce(nullif(name, ''), email) as n from organisers where id = $1", [id])).rows[0]?.n ?? 'someone';

/** The organisation, for someone who manages it; locked, so changes to its people happen one at a time. */
export async function manage(q: Queryable, id: string, by: Organiser): Promise<OrgRow & { role: OrgRole | null }> {
  const row = (await q.query<OrgRow>('select id, name, guest_invites from orgs where id = $1 for update', [id])).rows[0];
  const role = row ? await roleIn(q, id, by.id) : null;
  if (!row || (role !== 'admin' && !by.siteAdmin)) throw new ApiError(404, 'No such organisation.');
  return { ...row, role };
}

const INVITE_SQL = `select i.id, i.email, i.role, g.title as "gameTitle", coalesce(nullif(o.name, ''), o.email) as "invitedBy", i.expires_at as "expiresAt", i.expires_at <= now() as expired
  from invites i left join games g on g.id = i.game_id left join organisers o on o.id = i.invited_by`;
const toInvites = (rows: Invite[]) => rows.map((r) => ({ ...r, expiresAt: new Date(r.expiresAt).toISOString() }));

/** The organisation page: its people, the guests on its games, and the invites waiting. */
export async function orgDetail(q: Queryable, id: string, by: Organiser) {
  const o = await manage(q, id, by);
  const people = (await q.query<{ id: string; email: string; name: string; role: OrgRole | 'guest'; games: number; suspended: boolean }>(
    `select o.id, o.email, o.name, o.suspended_at is not null as suspended, coalesce(m.role, 'guest') as role,
            (select count(*)::int from game_members gm join games g on g.id = gm.game_id where gm.organiser_id = o.id and g.org_id = $1 and g.deleted_at is null) as games
     from organisers o left join org_members m on m.organiser_id = o.id and m.org_id = $1
     where m.role is not null or exists (select 1 from game_members gm join games g on g.id = gm.game_id where gm.organiser_id = o.id and g.org_id = $1 and g.deleted_at is null)
     order by case m.role when 'admin' then 0 when 'member' then 1 else 2 end, lower(coalesce(nullif(o.name, ''), o.email))`, [id])).rows;
  const room = (await orgRoom(q, id))!;
  const invites = toInvites((await q.query<Invite>(`${INVITE_SQL} where i.org_id = $1 order by i.created_at desc`, [id])).rows);
  return { org: { id: o.id, name: o.name, guestInvites: o.guest_invites, role: o.role }, people, invites, you: by.id, limits: room.limits, usage: room.usage, closing: await closingOf(q, id), young: await youngSettings(q, id) };
}

export async function changeOrg(q: Queryable, id: string, by: Organiser, change: { name?: unknown; guestInvites?: unknown }) {
  const o = await manage(q, id, by);
  const name = change.name === undefined ? o.name : typeof change.name === 'string' ? change.name.trim() : '';
  if (!name || name.length > 80) throw new ApiError(400, 'Give the organisation a name of up to 80 characters.');
  const guests = typeof change.guestInvites === 'boolean' ? change.guestInvites : o.guest_invites;
  await q.query('update orgs set name = $2, guest_invites = $3 where id = $1', [id, name, guests]);
  if (name !== o.name) await act(q, by, 'org_change', { orgId: id }, `renamed the organisation from “${o.name}” to “${name}”`);
  if (guests !== o.guest_invites) await act(q, by, 'org_change', { orgId: id }, guests ? 'let game owners invite guests' : 'kept inviting guests to admins');
}

/** Someone runs it: an admin who isn't suspended. */
const runBy = async (q: Queryable, id: string) => (await q.query("select 1 from org_members m join organisers o on o.id = m.organiser_id where m.org_id = $1 and m.role = 'admin' and o.suspended_at is null", [id])).rows.length > 0;

const needsAdmin = async (q: Queryable, id: string) => {
  if (!(await runBy(q, id))) throw new ApiError(409, 'The organisation needs at least one admin. Make someone else an admin first.');
};

export async function setOrgRole(q: Queryable, id: string, by: Organiser, organiserId: string, role: OrgRole) {
  await manage(q, id, by);
  const was = await roleIn(q, id, organiserId);
  if (!was) throw new ApiError(404, 'They aren’t in this organisation. Invite them first.');
  if (was === role) return;
  // A site administrator can always put an organisation's people right, by making themselves an admin too
  // if need be. That opens every game in it, so its activity says plainly that they did.
  const helping = role === 'admin' && organiserId === by.id;
  await q.query('update org_members set role = $3 where org_id = $1 and organiser_id = $2', [id, organiserId, role]);
  if (was === 'admin') await needsAdmin(q, id);
  await act(q, by, 'org_role', { orgId: id }, helping ? `made themselves an admin (${was} before), as site administrator` : `${await personName(q, organiserId)} from ${was} to ${role}`);
}

/** Take someone out: off every game of the organisation, with their API keys for it and invites they sent. */
export async function removeFromOrg(q: Queryable, id: string, by: Organiser, organiserId: string) {
  await manage(q, id, by);
  const stuck = (await q.query<{ title: string }>(
    `select g.title from games g join game_members m on m.game_id = g.id and m.organiser_id = $2 and m.role = 'owner'
     where g.org_id = $1 and g.deleted_at is null and not exists (select 1 from game_members x where x.game_id = g.id and x.role = 'owner' and x.organiser_id <> $2) order by g.title`, [id, organiserId])).rows;
  if (stuck.length) throw new ApiError(409, `They are the only owner of ${stuck.map((g) => `“${g.title}”`).join(', ')}. An organisation admin can make someone else an owner first (Builder → Settings → Sharing).`);
  const was = (await q.query<{ role: OrgRole }>('delete from org_members where org_id = $1 and organiser_id = $2 returning role', [id, organiserId])).rows[0]?.role;
  const off = (await q.query('delete from game_members m using games g where g.id = m.game_id and g.org_id = $1 and m.organiser_id = $2 returning m.game_id', [id, organiserId])).rows.length;
  if (!was && !off) throw new ApiError(404, 'They aren’t in this organisation.');
  if (was === 'admin') await needsAdmin(q, id);
  await q.query('delete from api_keys where org_id = $1 and organiser_id = $2', [id, organiserId]);
  await q.query('delete from invites where org_id = $1 and invited_by = $2', [id, organiserId]);
  await act(q, by, 'org_remove', { orgId: id }, await personName(q, organiserId));
}

/* ---------------- invites ---------------- */

export const ROLE_NAME: Record<string, string> = { admin: 'organisation admin', member: 'member', owner: 'Owner', editor: 'Editor', gm: 'Games Master', crew: 'Setup' };
const newToken = () => randomBytes(32).toString('base64url');
const nameOf = (o: Organiser) => o.name || o.email;

async function makeInvite(q: Queryable, by: Organiser, to: { orgId: string; gameId: string | null; email: string; role: string; place: string }): Promise<SentInvite> {
  // Asking again replaces the earlier link; long-expired ones go.
  await q.query("delete from invites where expires_at < now() - interval '30 days' or (org_id = $1 and game_id is not distinct from $2 and lower(email) = lower($3))", [to.orgId, to.gameId, to.email]);
  const n = (await q.query<{ n: number }>('select count(*)::int as n from invites where org_id = $1', [to.orgId])).rows[0].n;
  if (n >= MAX_INVITES) throw new ApiError(409, 'Too many invites are waiting. Cancel some first.');
  const id = `i_${randomUUID()}`;
  const token = newToken();
  await q.query(`insert into invites (id, token_hash, email, org_id, game_id, role, invited_by, expires_at) values ($1, $2, $3, $4, $5, $6, $7, now() + interval '${INVITE_DAYS} days')`,
    [id, tokenHash(token), to.email, to.orgId, to.gameId, to.role, by.id]);
  await act(q, by, 'invite', to.gameId ? { game: { id: to.gameId, title: to.place } } : { orgId: to.orgId }, `${to.email} as ${ROLE_NAME[to.role]}`);
  return { id, email: to.email, token, place: to.place, inviter: nameOf(by) };
}

export async function inviteToOrg(q: Queryable, id: string, by: Organiser, rawEmail: string, role: OrgRole): Promise<SentInvite> {
  const o = await manage(q, id, by);
  const email = cleanEmail(rawEmail);
  if ((await q.query('select 1 from org_members m join organisers p on p.id = m.organiser_id where m.org_id = $1 and lower(p.email) = lower($2)', [id, email])).rows.length) throw new ApiError(409, 'They’re already in this organisation.');
  const sent = await makeInvite(q, by, { orgId: id, gameId: null, email, role, place: o.name });
  await checkPeople(q, id);
  return sent;
}

/**
 * Add someone to a game by email: straight away if they're in its organisation (or on it already),
 * else with an invite as a Guest. `game` is one the caller owns.
 */
export async function addToGame(q: Queryable, game: GameRow, by: Organiser, rawEmail: string, role: Role): Promise<{ added: string } | { invite: SentInvite }> {
  const email = cleanEmail(rawEmail);
  const org = (await q.query<OrgRow>('select o.id, o.name, o.guest_invites from games g join orgs o on o.id = g.org_id where g.id = $1', [game.id])).rows[0];
  const mine = await roleIn(q, org.id, by.id);
  if (!mine) throw new ApiError(403, 'Only people in the game’s organisation can add others. Ask its admin.');
  const known = (await q.query<{ id: string }>(
    `select p.id from organisers p where lower(p.email) = lower($1)
       and (exists (select 1 from org_members m where m.org_id = $2 and m.organiser_id = p.id) or exists (select 1 from game_members m where m.game_id = $3 and m.organiser_id = p.id))`,
    [email, org.id, game.id])).rows[0];
  if (known) return { added: known.id };
  if (!org.guest_invites && mine !== 'admin') throw new ApiError(403, `Only ${org.name}’s admins can invite people from outside it.`);
  return { invite: await makeInvite(q, by, { orgId: org.id, gameId: game.id, email, role, place: game.title }) };
}

export async function gameInvites(q: Queryable, game: GameRow): Promise<Invite[]> {
  return toInvites((await q.query<Invite>(`${INVITE_SQL} where i.game_id = $1 order by i.created_at desc`, [game.id])).rows);
}

/** Where an invite being resent or cancelled must belong: this organisation, or this game. */
export type InviteIn = { orgId: string } | { gameId: string };
const inside = (w: InviteIn) => ('gameId' in w ? { col: 'game_id', id: w.gameId } : { col: 'org_id', id: w.orgId });

/** Send it again: a new link, for another 7 days. The old link stops working. */
export async function renewInvite(q: Queryable, where: InviteIn, inviteId: string, by: Organiser): Promise<SentInvite> {
  if ('orgId' in where) await manage(q, where.orgId, by);
  const w = inside(where);
  const token = newToken();
  const r = (await q.query<{ email: string; place: string; game_id: string | null }>(
    `update invites i set token_hash = $3, expires_at = now() + interval '${INVITE_DAYS} days' where i.id = $1 and i.${w.col} = $2
     returning i.email, i.game_id, coalesce((select title from games where id = i.game_id), (select name from orgs where id = i.org_id)) as place`, [inviteId, w.id, tokenHash(token)])).rows[0];
  if (!r) throw new ApiError(404, 'That invite has gone: it was accepted or cancelled.');
  if ('orgId' in where && !r.game_id) await checkPeople(q, where.orgId); // an expired one takes up a place again
  return { id: inviteId, email: r.email, token, place: r.place, inviter: nameOf(by) };
}

export async function cancelInvite(q: Queryable, where: InviteIn, inviteId: string, by: Organiser) {
  if ('orgId' in where) await manage(q, where.orgId, by);
  const w = inside(where);
  const r = (await q.query<{ email: string; org_id: string; game_id: string | null; title: string | null }>(
    `delete from invites i where id = $1 and ${w.col} = $2 returning email, org_id, game_id, (select title from games where id = i.game_id) as title`, [inviteId, w.id])).rows[0];
  if (!r) throw new ApiError(404, 'That invite has gone: it was accepted or cancelled.');
  await act(q, by, 'invite_cancel', r.game_id ? { game: { id: r.game_id, title: r.title ?? '' } } : { orgId: r.org_id }, r.email);
}

const GONE = 'This invite has expired, been cancelled or already been used. Ask whoever invited you to send it again.';

/** What an invite's link shows whoever opens it (they have the token, so the email was sent to them). */
export async function inviteInfo(q: Queryable, token: string) {
  const r = (await q.query<{ email: string; role: string; org: string; game: string | null; inviter: string | null; hasAccount: boolean; young: boolean }>(
    `select i.email, i.role, g.name as org, g.young, x.title as game, coalesce(nullif(o.name, ''), o.email) as inviter,
            exists (select 1 from organisers p where lower(p.email) = lower(i.email)) as "hasAccount"
     from invites i join orgs g on g.id = i.org_id left join games x on x.id = i.game_id left join organisers o on o.id = i.invited_by
     where i.token_hash = $1 and i.expires_at > now() and x.deleted_at is null`, [tokenHash(token)])).rows[0];
  if (!r) throw new ApiError(404, GONE);
  return r;
}

/**
 * Accept: signed in as the invited email, or making that account now (name and password). Used once.
 * Gives a session token when it made the account, and the game to open for a game invite.
 */
export async function acceptInvite(q: Queryable, token: string, me: Organiser | null, account: { name: string; password: string; adult?: boolean }): Promise<{ session: string | null; slug: string | null }> {
  const inv = (await q.query<{ id: string; email: string; org_id: string; game_id: string | null; role: string }>(
    'select id, email, org_id, game_id, role from invites i where token_hash = $1 and expires_at > now() and not exists (select 1 from games g where g.id = i.game_id and g.deleted_at is not null) for update', [tokenHash(token)])).rows[0];
  if (!inv) throw new ApiError(404, GONE);
  // Accounts are for the adults there: the young people are its players, who need none.
  if (!account.adult && (await youngSettings(q, inv.org_id)).on) throw new ApiError(400, 'Confirm that you’re 18 or over.');
  let who = (await q.query<{ id: string }>('select id from organisers where lower(email) = lower($1)', [inv.email])).rows[0]?.id;
  let session: string | null = null;
  if (who) {
    if (me?.id !== who) throw new ApiError(me ? 403 : 401, `Sign in as ${inv.email} to accept this invite.`);
  } else {
    if (me) throw new ApiError(403, `You’re signed in as ${me.email}, but this invite is for ${inv.email}. Sign out first.`);
    if (!account.name.trim()) throw new ApiError(400, 'Enter your name.');
    who = (await addOrganiser(q, inv.email, account.name, account.password)).id;
    // The database puts every new account in the default organisation (migration 021). Someone
    // invited goes only where they were invited.
    await q.query('delete from org_members where organiser_id = $1', [who]);
    session = await startSession(q, who);
  }
  const already = !!(await roleIn(q, inv.org_id, who));
  let slug: string | null = null;
  let title = '';
  if (inv.game_id) {
    // Someone added in the meantime keeps the role they were given.
    await q.query('insert into game_members (game_id, organiser_id, role) values ($1, $2, $3) on conflict (game_id, organiser_id) do nothing', [inv.game_id, who, inv.role]);
    ({ slug, title } = (await q.query<{ slug: string; title: string }>('select slug, title from games where id = $1', [inv.game_id])).rows[0]);
  } else {
    await q.query("insert into org_members (org_id, organiser_id, role) values ($1, $2, $3) on conflict (org_id, organiser_id) do update set role = case when excluded.role = 'admin' then 'admin' else org_members.role end", [inv.org_id, who, inv.role]);
  }
  await q.query('delete from invites where id = $1', [inv.id]);
  if (!inv.game_id && !already) await checkPeople(q, inv.org_id, true);
  await act(q, { id: who, name: await personName(q, who), email: inv.email }, 'join', inv.game_id ? { game: { id: inv.game_id, title } } : { orgId: inv.org_id }, ROLE_NAME[inv.role]);
  return { session, slug };
}

export const isGameRole = (r: string): r is Role => (ROLES as readonly string[]).includes(r);
export const isOrgRole = (r: string): r is OrgRole => r === 'admin' || r === 'member';
