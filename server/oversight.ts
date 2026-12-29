// Site administrators' view of the site (organisations phase 5b): every organisation and game, by
// name, status, people and storage. Never a hunt's contents: that needs to be a support visit (a
// later phase). They can make organisations, put a deleted game back, and give a game whose owners
// have all gone a new one.
import { randomUUID } from 'node:crypto';
import { act } from './activity';
import type { Organiser } from './auth';
import { BIN_DAYS } from './bin';
import type { Queryable } from './db';
import { ApiError, runSummaries, type RunSummary } from './games';
import { NEW_ORG_LIMITS, type Limits, type Usage } from '../src/shared/limits';
import { orgRoom } from './limits';
import { closingOf, mustBeOpen, type Closing } from './orgClose';
import { setYoung, youngSettings } from './young';
import { inviteToOrg, type SentInvite } from './orgs';

export interface SiteOrg { id: string; name: string; createdAt: string; admins: string[]; members: number; games: number; bytes: number; invites: number; limits: Limits; usage: Usage; closing: Closing; young: boolean }
export interface SiteGame {
  id: string; slug: string; title: string; org: string; orgId: string; demo: boolean; version: number | null; createdAt: string; bytes: number;
  owners: string[];
  /** Nobody who owns it can sign in: it needs a new owner. */
  ownerless: boolean;
  /** In the bin since. */
  deletedAt: string | null;
  /** When its draft was last saved or a phone or console last did something. */
  lastActivityAt: string;
  run: RunSummary;
}

const NAME = "coalesce(nullif(o.name, ''), o.email)";

export async function siteOrgs(q: Queryable): Promise<SiteOrg[]> {
  const rows = (await q.query<SiteOrg>(
    `select g.id, g.name, g.created_at as "createdAt",
            coalesce((select array_agg(${NAME} order by m.created_at) from org_members m join organisers o on o.id = m.organiser_id where m.org_id = g.id and m.role = 'admin'), '{}') as admins,
            (select count(*)::int from org_members m where m.org_id = g.id) as members,
            (select count(*)::int from games x where x.org_id = g.id and x.deleted_at is null) as games,
            (select coalesce(sum(p.size), 0)::float8 from media p where p.org_id = g.id) as bytes,
            (select count(*)::int from invites i where i.org_id = g.id and i.expires_at > now()) as invites
     from orgs g order by g.created_at, g.id`)).rows;
  const out: SiteOrg[] = [];
  for (const r of rows) {
    const { limits, usage } = (await orgRoom(q, r.id))!;
    out.push({ ...r, createdAt: new Date(r.createdAt).toISOString(), limits, usage, closing: await closingOf(q, r.id), young: (await youngSettings(q, r.id)).on });
  }
  return out;
}

export async function siteGames(q: Queryable): Promise<SiteGame[]> {
  const rows = (await q.query<Omit<SiteGame, 'run'>>(
    `select g.id, g.slug, g.title, o.name as org, o.id as "orgId", g.demo, g.created_at as "createdAt", g.deleted_at as "deletedAt",
            greatest(g.created_at, (select d.saved_at from hunt_drafts d where d.game_id = g.id),
              (select max(e.received_at) from events e where e.game_id = g.id)) as "lastActivityAt",
            (select max(v.version) from hunt_versions v where v.game_id = g.id) as version,
            (select coalesce(sum(p.size), 0)::float8 from media p where p.game_id = g.id) as bytes,
            coalesce((select array_agg(${NAME.replaceAll('o.', 'p.')} order by p.created_at) from game_members m join organisers p on p.id = m.organiser_id where m.game_id = g.id and m.role = 'owner'), '{}') as owners,
            not exists (select 1 from game_members m join organisers p on p.id = m.organiser_id where m.game_id = g.id and m.role = 'owner' and p.suspended_at is null) as ownerless
     from games g join orgs o on o.id = g.org_id
     where g.deleted_at is null or g.deleted_at > now() - interval '${BIN_DAYS} days'
     order by g.created_at desc, g.id`)).rows;
  const runs = await runSummaries(q, rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt).toISOString(), lastActivityAt: new Date(r.lastActivityAt).toISOString(), deletedAt: r.deletedAt ? new Date(r.deletedAt).toISOString() : null, run: runs.get(r.id)! }));
}

/** Make an organisation and invite its first admin; yourself, and you're its admin at once. */
export async function createOrg(q: Queryable, by: Organiser, rawName: string, adminEmail: string, young = false): Promise<{ id: string; invite: SentInvite | null }> {
  const name = rawName.trim();
  if (!name || name.length > 80) throw new ApiError(400, 'Give the organisation a name of up to 80 characters.');
  if ((await q.query('select 1 from orgs where lower(name) = lower($1)', [name])).rows.length) throw new ApiError(409, 'There’s already an organisation with that name.');
  const id = `org_${randomUUID()}`;
  await q.query('insert into orgs (id, name, created_by, max_people, max_games, max_bytes) values ($1, $2, $3, $4, $5, $6)', [id, name, by.id, NEW_ORG_LIMITS.people, NEW_ORG_LIMITS.games, NEW_ORG_LIMITS.bytes]);
  await act(q, by, 'org_new', { orgId: id }, name);
  if (young) await setYoung(q, id, by, { on: true });
  if (adminEmail.trim().toLowerCase() !== by.email.toLowerCase()) return { id, invite: await inviteToOrg(q, id, by, adminEmail, 'admin') };
  await q.query("insert into org_members (org_id, organiser_id, role) values ($1, $2, 'admin')", [id, by.id]);
  return { id, invite: null };
}

const game = async (q: Queryable, id: string) => {
  const g = (await q.query<{ id: string; title: string; org_id: string; deleted: boolean }>('select id, title, org_id, deleted_at is not null as deleted from games where id = $1 for update', [id])).rows[0];
  if (!g) throw new ApiError(404, 'No such game.');
  return g;
};

export async function siteRestore(q: Queryable, by: Organiser, id: string) {
  const g = await game(q, id);
  if (!g.deleted) throw new ApiError(404, 'That game isn’t in the bin any more.');
  await mustBeOpen(q, g.org_id);
  await q.query('update games set deleted_at = null, deleted_by = null where id = $1', [id]);
  await act(q, by, 'game_restore', { game: g });
}

/** Someone else in its organisation takes over a game nobody can run. Not the administrator: owning it opens it. */
export async function giveOwner(q: Queryable, by: Organiser, id: string, email: string) {
  const g = await game(q, id);
  const active = (await q.query("select 1 from game_members m join organisers p on p.id = m.organiser_id where m.game_id = $1 and m.role = 'owner' and p.suspended_at is null", [id])).rows.length;
  if (active) throw new ApiError(409, 'This game has an owner who can sign in. Ask them to share it.');
  const o = (await q.query<{ id: string; email: string }>('select o.id, o.email from organisers o join org_members m on m.organiser_id = o.id and m.org_id = $1 where lower(o.email) = lower($2) and o.suspended_at is null', [g.org_id, email.trim()])).rows[0];
  if (!o) throw new ApiError(404, 'Nobody in the game’s organisation has that email.');
  if (o.id === by.id) throw new ApiError(403, 'Give it to someone else: owning a game opens its answers. Its organisation’s admins can already open it.');
  await q.query("insert into game_members (game_id, organiser_id, role) values ($1, $2, 'owner') on conflict (game_id, organiser_id) do update set role = 'owner'", [id, o.id]);
  await act(q, by, 'share', { game: g }, `${o.email} the role Owner`);
}
