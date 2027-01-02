// Schema migrations, applied in order and recorded in schema_migrations.
// Never edit a migration that has shipped; add a new one.
//
// The hunt itself (stops, phases, scoring, messages) is one JSON document per
// draft and per published version, the shape the engine already uses (types.ts
// Hunt). Published versions never change. Teams, players and events are rows,
// because play writes them concurrently from many phones.
import type { Db } from './db';

export interface Migration {
  id: string;
  sql: string;
}

const norm = (col: string) => `upper(regexp_replace(${col}, '[^A-Za-z0-9]', '', 'g'))`;

export const MIGRATIONS: Migration[] = [
  {
    id: '001_init',
    sql: `
create table organisers (
  id text primary key,
  email text not null,
  name text not null default '',
  password_hash text not null,
  created_at timestamptz not null default now()
);
create unique index organisers_email on organisers (lower(email));

create table sessions (
  token_hash text primary key,
  organiser_id text not null references organisers(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_organiser on sessions (organiser_id);

create table games (
  id text primary key,
  slug text not null unique,
  title text not null,
  created_at timestamptz not null default now(),
  created_by text references organisers(id) on delete set null
);

create table game_members (
  game_id text not null references games(id) on delete cascade,
  organiser_id text not null references organisers(id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'gm', 'crew')),
  primary key (game_id, organiser_id)
);
create index game_members_organiser on game_members (organiser_id);

create table hunt_drafts (
  game_id text primary key references games(id) on delete cascade,
  hunt jsonb not null,
  saved_at timestamptz not null default now(),
  saved_by text references organisers(id) on delete set null
);

create table hunt_versions (
  game_id text not null references games(id) on delete cascade,
  version integer not null,
  hunt jsonb not null,
  published_at timestamptz not null default now(),
  published_by text references organisers(id) on delete set null,
  primary key (game_id, version)
);

create table teams (
  game_id text not null references games(id) on delete cascade,
  id text not null,
  name text not null,
  code text not null,
  wave integer not null default 1,
  session text not null check (session in ('live', 'test')),
  bot boolean not null default false,
  primary key (game_id, id)
);
create unique index teams_code on teams (game_id, ${norm('code')});
create index teams_code_lookup on teams (${norm('code')});

create table players (
  game_id text not null,
  id text not null,
  team_id text not null,
  name text not null,
  created_at timestamptz not null default now(),
  primary key (game_id, id),
  foreign key (game_id, team_id) references teams (game_id, id) on delete cascade
);

create table events (
  game_id text not null references games(id) on delete cascade,
  id text not null,
  t bigint not null,
  kind text not null,
  session text not null check (session in ('live', 'test')),
  team_id text,
  player_id text,
  stop_id text,
  data jsonb,
  received_at timestamptz not null default now(),
  primary key (game_id, id)
);
create index events_game_t on events (game_id, t);

-- Setup plan, kit list, rehearsal and scheduled announcements: one document
-- each per game for now (Phase 3 moves setup items to rows for the crew).
create table game_state (
  game_id text primary key references games(id) on delete cascade,
  setup jsonb not null default '[]',
  kit jsonb not null default '[]',
  rehearsal jsonb not null default '[]',
  rehearsal_notes jsonb not null default '[]',
  scheduled jsonb not null default '[]'
);
`,
  },
  {
    // Phones sync play: `seq` orders events as the server received them (the
    // phones' "since" cursor); a player's token (SHA-256 only) lets that phone
    // send events for its team.
    id: '002_play_sync',
    sql: `
alter table events add column seq bigserial;
create index events_game_seq on events (game_id, seq);
alter table players add column token_hash text;
create unique index players_token on players (token_hash);
`,
  },
  {
    // Organiser devices fetch setup, kit and rehearsal only when they changed.
    id: '003_state_updated',
    sql: `alter table game_state add column updated_at timestamptz not null default now();`,
  },
  {
    id: '004_password_self_service',
    sql: `
alter table organisers add column is_site_admin boolean not null default false;
update organisers set is_site_admin = true where id = (select id from organisers order by created_at, id limit 1);
create table auth_settings (
  id text primary key check (id = 'site'),
  password_min_length integer not null default 15 check (password_min_length between 4 and 128)
);
insert into auth_settings (id) values ('site');
create table password_resets (
  token_hash text primary key,
  organiser_id text not null references organisers(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index password_resets_organiser on password_resets (organiser_id);
`,
  },
  {
    // Pictures a game uses (site plan, jigsaw pictures), served from /api/media/:id.
    id: '005_media',
    sql: `
create table media (
  id text primary key,
  game_id text not null references games(id) on delete cascade,
  content_type text not null,
  bytes bytea not null,
  size integer not null,
  created_by text references organisers(id) on delete set null,
  created_at timestamptz not null default now()
);
create index media_game on media (game_id);
`,
  },
  {
    // live_epoch: bumped when an owner clears the live session, so organiser devices drop
    // their copy of it. demo: a game of made-up teams and progress, for showing the app.
    id: '006_live_epoch_demo',
    sql: `
alter table games add column live_epoch integer not null default 0;
alter table games add column demo boolean not null default false;
`,
  },
  {
    id: '007_remote_sign_in',
    sql: `
create table remote_sign_ins (
  id text primary key,
  verifier_hash text not null,
  display_code text not null,
  approved_by text references organisers(id) on delete cascade,
  expires_at timestamptz not null,
  consumed_at timestamptz
);
create index remote_sign_ins_expiry on remote_sign_ins (expires_at);
`,
  },
  {
    // A finished run's final standings, kept when the game is cleared for the next group.
    id: '008_past_runs',
    sql: `
create table past_runs (
  game_id text not null references games(id) on delete cascade,
  run integer not null,
  ended_at timestamptz not null default now(),
  results jsonb not null,
  primary key (game_id, run)
);
`,
  },
  {
    // The piece a team shows as on the Games Master's map (an emoji); null: picked automatically.
    id: '009_team_icon',
    sql: `alter table teams add column icon text;`,
  },
  {
    // When the live session was last cleared, by the clock of the device that cleared it:
    // hunt-wide events stamped before then (an End hunt still in flight) belong to the old run.
    id: '010_live_reset_at',
    sql: `alter table games add column live_reset_at bigint not null default 0;`,
  },
  {
    // The password rule's character classes (all off: length only, as before).
    id: '011_password_classes',
    sql: `
alter table auth_settings add column require_lower boolean not null default false;
alter table auth_settings add column require_upper boolean not null default false;
alter table auth_settings add column require_number boolean not null default false;
alter table auth_settings add column require_symbol boolean not null default false;
`,
  },
  {
    id: '012_team_clue_set',
    sql: `alter table teams add column clue_set_id text;`,
  },
  {
    // The Workshop: an organiser's puzzles to make, not tied to any game until a checkpoint uses
    // one (it's copied into the hunt then). Their pictures belong to the organiser, not a game.
    id: '013_puzzle_workshop',
    sql: `
create table workshop_puzzles (
  id text primary key,
  owner_id text not null references organisers(id) on delete cascade,
  puzzle jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index workshop_puzzles_owner on workshop_puzzles (owner_id);
alter table media alter column game_id drop not null;
alter table media add column owner_id text references organisers(id) on delete cascade;
alter table media add constraint media_belongs check (game_id is not null or owner_id is not null);
`,
  },
  {
    // API keys: read-only access for scripts (e.g. exporting hunts into the repo). Only the
    // SHA-256 of a key is kept; the key itself is shown once, when it's made.
    id: '014_api_keys',
    sql: `
create table api_keys (
  id text primary key,
  organiser_id text not null references organisers(id) on delete cascade,
  name text not null,
  prefix text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index api_keys_organiser on api_keys (organiser_id);
`,
  },
  {
    // An API key can also save hunts (create a game, save its draft and the draft's pictures) when
    // it's made to: never publish, delete, manage people or touch a live game. Old keys stay read-only.
    id: '015_api_key_edit',
    sql: `alter table api_keys add column can_edit boolean not null default false;`,
  },
  {
    // Site-wide settings that aren't about signing in: the messages every hunt shares (Site settings →
    // Messages). Null: the built-in ones (src/shared/messages.ts), so new built-in text still arrives.
    id: '016_site_settings',
    sql: `
create table site_settings (
  id text primary key,
  messages jsonb,
  updated_at timestamptz not null default now()
);
insert into site_settings (id) values ('site');
`,
  },
  {
    // The diagnostic log (server/runLog.ts): outlives Start a new run, which clears events.
    id: '017_run_log',
    sql: `
create table run_log (
  id bigint generated always as identity primary key,
  game_id text not null references games(id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null,
  data jsonb not null
);
create index run_log_game on run_log (game_id, id);
`,
  },
  {
    // Organisers' labels for finding a game in Your games (a list of strings). They're the game's, not
    // the hunt's: never in a draft, a published version or a hunt file, so players don't get them.
    id: '018_game_tags',
    sql: `alter table games add column tags jsonb not null default '[]'::jsonb;`,
  },
  {
    // Organisations, phase 1 (docs/BUILD_PLAN.md → Organisations): the tables, and an organisation on
    // each root row (games, Workshop puzzles, pictures, API keys). The rows under a game (drafts,
    // versions, teams, players, events, state, runs, log) belong to it through the game, so the
    // tables live play writes are not touched. Nothing is enforced yet, and org_id stays optional:
    // the API from before this migration keeps running on it during a deploy, and the triggers fill
    // org_id on what it inserts.
    //
    // Who goes where: every organiser who owns a game, keeps a Workshop puzzle or has an API key gets
    // an organisation of their own (`org_` + their id), with them as its admin. A game goes to its
    // creator's organisation if they still own it, else to its first owner's; a game with no owner (an
    // import with no owner given) has none until someone rescues it. Everyone else on a
    // game keeps their game role and is a Guest of that organisation. Links and codes don't change.
    id: '019_organisations',
    sql: `
create table orgs (
  id text primary key,
  name text not null,
  created_at timestamptz not null default now(),
  created_by text references organisers(id) on delete set null
);

create table org_members (
  org_id text not null references orgs(id) on delete cascade,
  organiser_id text not null references organisers(id) on delete cascade,
  role text not null check (role in ('admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (org_id, organiser_id)
);
create index org_members_organiser on org_members (organiser_id);

alter table games add column org_id text references orgs(id);
alter table workshop_puzzles add column org_id text references orgs(id);
alter table media add column org_id text references orgs(id);
alter table api_keys add column org_id text references orgs(id);
create index games_org on games (org_id);
create index workshop_puzzles_org on workshop_puzzles (org_id);
create index media_org on media (org_id);

-- An organiser's own organisation: the oldest one they run, made (named after them) if they have none.
create function org_for_organiser(who text) returns text language plpgsql as $$
declare found text;
begin
  if who is null then return null; end if;
  select m.org_id into found from org_members m where m.organiser_id = who and m.role = 'admin' order by m.created_at, m.org_id limit 1;
  if found is not null then return found; end if;
  insert into orgs (id, name, created_by)
    select 'org_' || o.id, coalesce(nullif(trim(o.name), ''), o.email), o.id from organisers o where o.id = who
    on conflict (id) do nothing;
  if not exists (select 1 from orgs where id = 'org_' || who) then return null; end if;
  insert into org_members (org_id, organiser_id, role) values ('org_' || who, who, 'admin') on conflict do nothing;
  return 'org_' || who;
end $$;

-- Existing rows.
select org_for_organiser(o.id) from organisers o
 where exists (select 1 from game_members m where m.organiser_id = o.id and m.role = 'owner')
    or exists (select 1 from workshop_puzzles w where w.owner_id = o.id)
    or exists (select 1 from api_keys k where k.organiser_id = o.id)
    or exists (select 1 from media p where p.owner_id = o.id and p.game_id is null)
 order by o.created_at, o.id;

update games g set org_id = 'org_' || coalesce(
  (select m.organiser_id from game_members m where m.game_id = g.id and m.organiser_id = g.created_by and m.role = 'owner'),
  (select min(m.organiser_id) from game_members m where m.game_id = g.id and m.role = 'owner'))
 where g.org_id is null and exists (select 1 from game_members m where m.game_id = g.id and m.role = 'owner');
update workshop_puzzles set org_id = 'org_' || owner_id where org_id is null;
update api_keys set org_id = 'org_' || organiser_id where org_id is null;
update media p set org_id = coalesce((select g.org_id from games g where g.id = p.game_id), case when p.game_id is null then 'org_' || p.owner_id end)
 where p.org_id is null;

-- New rows that don't say: the organisation of whoever made them (or, for a picture, of its game).
create function fill_org_id() returns trigger language plpgsql as $$
begin
  if new.org_id is null then
    if tg_table_name = 'games' then new.org_id := org_for_organiser(new.created_by);
    elsif tg_table_name = 'workshop_puzzles' then new.org_id := org_for_organiser(new.owner_id);
    elsif tg_table_name = 'api_keys' then new.org_id := org_for_organiser(new.organiser_id);
    elsif tg_table_name = 'media' then
      if new.game_id is not null then select g.org_id into new.org_id from games g where g.id = new.game_id;
      else new.org_id := org_for_organiser(new.owner_id);
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger games_fill_org before insert on games for each row execute function fill_org_id();
create trigger workshop_puzzles_fill_org before insert on workshop_puzzles for each row execute function fill_org_id();
create trigger api_keys_fill_org before insert on api_keys for each row execute function fill_org_id();
create trigger media_fill_org before insert on media for each row execute function fill_org_id();
`,
  },
  {
    // Organisations, phase 2b: which pictures players' phones load. Those open to anyone with their
    // link; the rest (hiding-spot photos, Sight references, draft and Workshop pictures) only to
    // signed-in organisers who can open them (server/pictureAccess.ts). Every existing picture
    // starts open, and so does anything the API from before this inserts: `cli migrate` then
    // closes those no published version shows players. New uploads start closed, and publishing
    // opens the ones the new version shows.
    id: '020_player_pictures',
    sql: `alter table media add column players boolean not null default true;`,
  },
  {
    // Organisations: one default organisation for everything already here, in place of one per owner
    // (019). Every organiser is a member (site administrators too: an organisation's admin opens all
    // its games, and that's for a support visit). Members open the games they are on, as before,
    // and share one Workshop again. Accounts made from now on join it too, until invites (phase 4)
    // let new organisations bring their own people. An ownerless game now has an organisation.
    id: '021_default_organisation',
    sql: `
insert into orgs (id, name) values ('org_default', 'Cluehunt') on conflict (id) do nothing;
insert into org_members (org_id, organiser_id, role)
  select 'org_default', id, 'member' from organisers on conflict (org_id, organiser_id) do nothing;

update games set org_id = 'org_default' where org_id is distinct from 'org_default';
update workshop_puzzles set org_id = 'org_default' where org_id is distinct from 'org_default';
update media set org_id = 'org_default' where org_id is distinct from 'org_default';
update api_keys set org_id = 'org_default' where org_id is distinct from 'org_default';
delete from orgs where id <> 'org_default';

-- An organiser's organisation for what they make: the one they run, else the oldest they're in,
-- else the default (which they join).
create or replace function org_for_organiser(who text) returns text language plpgsql as $$
declare found text;
begin
  if who is null then return null; end if;
  select m.org_id into found from org_members m where m.organiser_id = who
    order by (m.role = 'admin') desc, m.created_at, m.org_id limit 1;
  if found is not null then return found; end if;
  if not exists (select 1 from organisers where id = who) then return null; end if;
  insert into orgs (id, name) values ('org_default', 'Cluehunt') on conflict (id) do nothing;
  insert into org_members (org_id, organiser_id, role) values ('org_default', who, 'member') on conflict do nothing;
  return 'org_default';
end $$;

create function join_default_org() returns trigger language plpgsql as $$
begin
  insert into orgs (id, name) values ('org_default', 'Cluehunt') on conflict (id) do nothing;
  insert into org_members (org_id, organiser_id, role) values ('org_default', new.id, 'member') on conflict do nothing;
  return new;
end $$;
create trigger organisers_join_default after insert on organisers for each row execute function join_default_org();
`,
  },
  {
    // Organisations, phase 3: the database lock. Row-level security on everything that belongs to
    // a game or an organisation, keyed on what server/scope.ts sets for an organiser route
    // (cluehunt.organiser_id, cluehunt.key_org). It binds only the cluehunt_organiser role, which
    // organiser routes switch to inside their transaction when CLUEHUNT_RLS=on. The database login
    // owns the tables and so is never bound (no FORCE): players' phones, sign-in, admin lists,
    // migrations and older images run exactly as before. The functions below run as the owner
    // (security definer), so policies can look at memberships without looking at themselves. They
    // keep the search_path of this migration: production's tables are in schema cluehunt, not public.
    id: '022_row_level_security',
    sql: `
create function cluehunt_me() returns text language sql stable as $$ select nullif(current_setting('cluehunt.organiser_id', true), '') $$;
create function cluehunt_key_org() returns text language sql stable as $$ select nullif(current_setting('cluehunt.key_org', true), '') $$;

-- The organisations this request may use (an API key: only its own).
create function cluehunt_my_orgs() returns setof text language sql stable security definer set search_path from current as $$
  select org_id from org_members where organiser_id = cluehunt_me() and (cluehunt_key_org() is null or org_id = cluehunt_key_org())
$$;
-- The games this request may open: as server/access.ts ROLE_SQL decides, in the database.
create function cluehunt_open_games() returns setof text language sql stable security definer set search_path from current as $$
  select g.id from games g
  where (cluehunt_key_org() is null or g.org_id = cluehunt_key_org())
    and (g.id in (select game_id from game_members where organiser_id = cluehunt_me())
         or g.org_id in (select org_id from org_members where organiser_id = cluehunt_me() and role = 'admin'))
$$;
-- A game this organiser has just made, before they are on it (createGame adds them as owner next).
create function cluehunt_made_by_me(game text) returns boolean language sql stable security definer set search_path from current as $$
  select exists (select 1 from games where id = game and created_by = cluehunt_me())
$$;
-- Links are unique across the site: checking one needs every game's (it says only taken or free).
create function cluehunt_taken_slugs(except_id text) returns setof text language sql stable security definer set search_path from current as $$
  select slug from games where id <> except_id
$$;

alter table games enable row level security;
create policy games_open on games for select using (id in (select cluehunt_open_games()));
create policy games_change on games for update using (id in (select cluehunt_open_games())) with check (id in (select cluehunt_open_games()));
create policy games_delete on games for delete using (id in (select cluehunt_open_games()));
create policy games_make on games for insert with check (created_by = cluehunt_me() and (cluehunt_key_org() is null or org_id = cluehunt_key_org()));

alter table game_members enable row level security;
create policy game_members_open on game_members for all using (game_id in (select cluehunt_open_games()))
  with check (game_id in (select cluehunt_open_games()) or (organiser_id = cluehunt_me() and cluehunt_made_by_me(game_id)));

alter table hunt_drafts enable row level security;
create policy hunt_drafts_open on hunt_drafts for all using (game_id in (select cluehunt_open_games())) with check (game_id in (select cluehunt_open_games()));
alter table hunt_versions enable row level security;
create policy hunt_versions_open on hunt_versions for all using (game_id in (select cluehunt_open_games())) with check (game_id in (select cluehunt_open_games()));
alter table teams enable row level security;
create policy teams_open on teams for all using (game_id in (select cluehunt_open_games())) with check (game_id in (select cluehunt_open_games()));
alter table players enable row level security;
create policy players_open on players for all using (game_id in (select cluehunt_open_games())) with check (game_id in (select cluehunt_open_games()));
alter table events enable row level security;
create policy events_open on events for all using (game_id in (select cluehunt_open_games())) with check (game_id in (select cluehunt_open_games()));
alter table game_state enable row level security;
create policy game_state_open on game_state for all using (game_id in (select cluehunt_open_games())) with check (game_id in (select cluehunt_open_games()));
alter table past_runs enable row level security;
create policy past_runs_open on past_runs for all using (game_id in (select cluehunt_open_games())) with check (game_id in (select cluehunt_open_games()));
alter table run_log enable row level security;
create policy run_log_open on run_log for all using (game_id in (select cluehunt_open_games())) with check (game_id in (select cluehunt_open_games()));

-- Pictures: a game's, or a Workshop picture of yours or your organisation's.
alter table media enable row level security;
create policy media_open on media for select using (
  game_id in (select cluehunt_open_games())
  or (game_id is null and (cluehunt_key_org() is null or org_id = cluehunt_key_org()) and (owner_id = cluehunt_me() or org_id in (select cluehunt_my_orgs()))));
create policy media_make on media for insert with check (game_id in (select cluehunt_open_games()) or (game_id is null and owner_id = cluehunt_me()));
create policy media_change on media for update using (game_id in (select cluehunt_open_games()) or (game_id is null and owner_id = cluehunt_me()));
create policy media_delete on media for delete using (game_id in (select cluehunt_open_games()) or (game_id is null and owner_id = cluehunt_me()));

-- Workshop: see your organisations' puzzles; change only your own.
alter table workshop_puzzles enable row level security;
create policy workshop_open on workshop_puzzles for select using (
  (cluehunt_key_org() is null or org_id = cluehunt_key_org()) and (owner_id = cluehunt_me() or org_id in (select cluehunt_my_orgs())));
create policy workshop_change on workshop_puzzles for update using (
  (cluehunt_key_org() is null or org_id = cluehunt_key_org()) and (owner_id = cluehunt_me() or org_id in (select cluehunt_my_orgs())))
  with check (owner_id = cluehunt_me());
create policy workshop_delete on workshop_puzzles for delete using (owner_id = cluehunt_me());
create policy workshop_make on workshop_puzzles for insert with check (owner_id = cluehunt_me());

-- The role organiser routes switch to. Made here when the database login may make roles; else a
-- superuser makes it once (docs/BUILD_PLAN.md → Phase 3). migrate() grants it the tables each run.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cluehunt_organiser') then
    begin
      create role cluehunt_organiser nologin;
    exception when insufficient_privilege then
      raise notice 'cluehunt: could not create role cluehunt_organiser; a superuser must (see BUILD_PLAN Phase 3)';
    end;
  end if;
end $$;
`,
  },
  {
    // Organisations, phase 3b: everything belongs to an organisation. A game imported with no owner
    // (cli import) has nobody to take one from: it goes to the default organisation, as 021 did
    // with those already here. Older images still insert without saying; the triggers fill it in.
    id: '023_org_required',
    sql: `
create or replace function fill_org_id() returns trigger language plpgsql as $$
begin
  if new.org_id is null then
    if tg_table_name = 'games' then
      new.org_id := org_for_organiser(new.created_by);
      if new.org_id is null then
        insert into orgs (id, name) values ('org_default', 'Cluehunt') on conflict (id) do nothing;
        new.org_id := 'org_default';
      end if;
    elsif tg_table_name = 'workshop_puzzles' then new.org_id := org_for_organiser(new.owner_id);
    elsif tg_table_name = 'api_keys' then new.org_id := org_for_organiser(new.organiser_id);
    elsif tg_table_name = 'media' then
      if new.game_id is not null then select g.org_id into new.org_id from games g where g.id = new.game_id;
      else new.org_id := org_for_organiser(new.owner_id);
      end if;
    end if;
  end if;
  return new;
end $$;

-- Any made since 021 without one: ownerless imports, and their pictures.
update games set org_id = coalesce(org_for_organiser(created_by), 'org_default') where org_id is null;
update workshop_puzzles set org_id = org_for_organiser(owner_id) where org_id is null;
update api_keys set org_id = org_for_organiser(organiser_id) where org_id is null;
update media p set org_id = coalesce((select g.org_id from games g where g.id = p.game_id), org_for_organiser(p.owner_id), 'org_default') where p.org_id is null;

alter table games alter column org_id set not null;
alter table workshop_puzzles alter column org_id set not null;
alter table api_keys alter column org_id set not null;
alter table media alter column org_id set not null;
`,
  },
  {
    // Organisations, phase 4a: email invites, to an organisation or (as a Guest) to one game.
    // Only a token's hash is kept. Accepted and cancelled invites are deleted. Making something no
    // longer joins you to the default organisation: a Guest is in none, so theirs is refused.
    id: '024_invites',
    sql: `
alter table orgs add column guest_invites boolean not null default true;
create table invites (
  id text primary key,
  token_hash text not null unique,
  email text not null,
  org_id text not null references orgs(id) on delete cascade,
  game_id text references games(id) on delete cascade,
  role text not null,
  invited_by text references organisers(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (case when game_id is null then role in ('admin', 'member') else role in ('owner', 'editor', 'gm', 'crew') end)
);
create index invites_org on invites (org_id);
create index invites_game on invites (game_id);
alter table invites enable row level security;
create policy invites_open on invites for all using (game_id in (select cluehunt_open_games())) with check (game_id in (select cluehunt_open_games()));

create or replace function org_for_organiser(who text) returns text language sql stable as $$
  select m.org_id from org_members m where m.organiser_id = who order by (m.role = 'admin') desc, m.created_at, m.org_id limit 1
$$;
create or replace function fill_org_id() returns trigger language plpgsql as $$
begin
  if new.org_id is null then
    if tg_table_name = 'games' then
      new.org_id := org_for_organiser(new.created_by);
      if new.created_by is null then -- imported with no owner
        insert into orgs (id, name) values ('org_default', 'Cluehunt') on conflict (id) do nothing;
        new.org_id := 'org_default';
      end if;
    elsif tg_table_name = 'workshop_puzzles' then new.org_id := org_for_organiser(new.owner_id);
    elsif tg_table_name = 'api_keys' then new.org_id := org_for_organiser(new.organiser_id);
    elsif tg_table_name = 'media' then
      if new.game_id is not null then select g.org_id into new.org_id from games g where g.id = new.game_id;
      else new.org_id := org_for_organiser(new.owner_id);
      end if;
    end if;
  end if;
  return new;
end $$;
`,
  },
  {
    // Organisations, phase 4b: suspended accounts, and the activity log (server/activity.ts). Under
    // the database lock organiser routes may only add entries, as themselves: never read or change
    // them. Entries outlive the game and the account they name.
    id: '025_suspend_and_activity',
    sql: `
alter table organisers add column suspended_at timestamptz;
create table activity (
  id bigserial primary key,
  at timestamptz not null default now(),
  org_id text references orgs(id) on delete cascade,
  game_title text,
  actor_id text references organisers(id) on delete set null,
  actor_name text not null,
  kind text not null,
  detail text not null default ''
);
create index activity_org on activity (org_id, id desc);
alter table activity enable row level security;
create policy activity_add on activity for insert with check (actor_id = cluehunt_me());
`,
  },
  {
    // Organisations, phase 5a: the bin. A deleted game is hidden everywhere (access.ts ROLE_SQL and
    // the published-game queries) but kept for 30 days, link and all, so it can be put back.
    id: '026_game_bin',
    sql: `
alter table games add column deleted_at timestamptz, add column deleted_by text;
create index games_deleted on games (deleted_at) where deleted_at is not null;
`,
  },
  {
    // Organisations, phase 5b: when each account last signed in, for site administrators.
    id: '027_last_sign_in',
    sql: `
alter table organisers add column last_sign_in_at timestamptz;
update organisers o set last_sign_in_at = (select max(s.created_at) from sessions s where s.organiser_id = o.id);
`,
  },
  {
    // Organisations, phase 5c: support visits (visits.ts). No policy: with the lock on, organiser
    // routes can't see or make one.
    id: '028_support_visits',
    sql: `
create table support_visits (
  id text primary key,
  game_id text not null references games(id) on delete cascade,
  organiser_id text not null references organisers(id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default now(),
  until timestamptz not null,
  ended_at timestamptz
);
create index support_visits_who on support_visits (organiser_id, until);
alter table support_visits enable row level security;
`,
  },
  {
    // Organisations, phase 5d: site administrators' second sign-in step (secondStep.ts). No policies:
    // with the lock on, organiser routes can't see passkeys or codes.
    id: '029_second_step',
    sql: `
create table passkeys (
  id text primary key,
  organiser_id text not null references organisers(id) on delete cascade,
  public_key text not null,
  counter bigint not null default 0,
  transports jsonb not null default '[]',
  name text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index passkeys_organiser on passkeys (organiser_id);
create table recovery_codes (
  id text primary key,
  organiser_id text not null references organisers(id) on delete cascade,
  code_hash text not null
);
create index recovery_codes_organiser on recovery_codes (organiser_id);
alter table passkeys enable row level security;
alter table recovery_codes enable row level security;
alter table sessions add column second_step_at timestamptz, add column challenge text, add column challenge_until timestamptz;
`,
  },
  {
    // Organisations, phase 5f: limits (limits.ts). Null is no limit, so every organisation already here
    // stays as it is. The count runs as the owner (security definer): with the lock on, an organiser
    // sees only the games they can open.
    id: '030_org_limits',
    sql: `
alter table orgs add column max_people int, add column max_games int, add column max_bytes bigint;
create function cluehunt_org_room(org text, hold boolean)
  returns table (name text, max_people int, max_games int, max_bytes bigint, people int, games int, bytes float8)
  language plpgsql volatile security definer set search_path from current as $$
begin
  if hold then
    -- The row first, as every insert that refers to it does, so nobody waits in a circle.
    perform 1 from orgs o where o.id = org for key share;
    perform pg_advisory_xact_lock(727101, hashtext(org));
  end if;
  return query select o.name, o.max_people, o.max_games, o.max_bytes,
    (select count(*)::int from org_members m where m.org_id = o.id)
      + (select count(*)::int from invites i where i.org_id = o.id and i.game_id is null and i.expires_at > now()
           and not exists (select 1 from org_members m join organisers p on p.id = m.organiser_id where m.org_id = o.id and lower(p.email) = lower(i.email))),
    (select count(*)::int from games g where g.org_id = o.id and g.deleted_at is null),
    (select coalesce(sum(p.size), 0)::float8 from media p where p.org_id = o.id)
    from orgs o where o.id = org;
end $$;
`,
  },
  {
    // Organisations, phase 5g: deleting one (orgClose.ts). Asked for by its admin; closing since a site
    // administrator started it, for 30 days. An older image ignores both: its games are just in the bin.
    id: '031_org_closing',
    sql: `alter table orgs add column delete_asked_at timestamptz, add column delete_asked_by text, add column closing_at timestamptz;`,
  },
  {
    // Organisations, phase 5h: the young people setting (young.ts). Off for every organisation already
    // here. where_ok: why an admin allowed location sharing in one hunt. An older image ignores it all.
    id: '032_young_people',
    sql: `
alter table orgs add column young boolean not null default false,
  add column young_second text not null default 'block' check (young_second in ('block', 'warn')),
  add column young_days int not null default 30 check (young_days between 1 and 365);
alter table games add column where_ok text;
alter table teams add column erased_at timestamptz;
alter table past_runs add column erased boolean not null default false;
`,
  },
  {
    // Since when nothing has used a picture (unusedPictures.ts). Null: something does.
    id: '033_unused_pictures',
    sql: `alter table media add column unused_since timestamptz;`,
  },
  {
    // Who runs the site, for the privacy notice (site.ts). Null: not filled in yet.
    id: '034_privacy',
    sql: `alter table site_settings add column privacy jsonb;`,
  },
  {
    // Problems players report (reports.ts). Their names are copies: the player may be removed first.
    id: '035_reports',
    sql: `
create table reports (
  id bigint generated always as identity primary key,
  game_id text not null references games(id) on delete cascade,
  at timestamptz not null default now(),
  player_id text not null,
  player text not null,
  team text not null,
  about_id text,
  about text not null default '',
  text text not null default '',
  done_at timestamptz,
  done_by text
);
create index reports_game on reports (game_id, id);
alter table reports enable row level security;
create policy reports_open on reports for all using (game_id in (select cluehunt_open_games())) with check (game_id in (select cluehunt_open_games()));
`,
  },
];

/**
 * Give the organiser role (phase 3) what organiser routes use: every table, sequence and function,
 * including any a later migration adds, and let the database login switch to it. Run by migrate()
 * each time. Does nothing, and says so, where the role doesn't exist or the login may not grant it.
 */
const GRANT_ORGANISER_ROLE = `
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'cluehunt_organiser') then
    execute format('grant usage on schema %I to cluehunt_organiser', current_schema());
    execute format('grant select, insert, update, delete on all tables in schema %I to cluehunt_organiser', current_schema());
    execute format('grant usage, select on all sequences in schema %I to cluehunt_organiser', current_schema());
    execute format('grant execute on all functions in schema %I to cluehunt_organiser', current_schema());
    if not pg_has_role(current_user, 'cluehunt_organiser', 'SET') then
      begin
        execute format('grant cluehunt_organiser to %I', current_user);
      exception when others then
        raise notice 'cluehunt: could not grant cluehunt_organiser to %: %', current_user, sqlerrm;
      end;
    end if;
  end if;
end $$;`;

/** Apply pending migrations. Safe to run from several processes at once (advisory lock). */
export async function migrate(db: Db, log: (m: string) => void = () => {}): Promise<string[]> {
  return db.tx(async (q) => {
    await q.query('select pg_advisory_xact_lock(727100)');
    await q.query('create table if not exists schema_migrations (id text primary key, applied_at timestamptz not null default now())');
    const done = new Set((await q.query<{ id: string }>('select id from schema_migrations')).rows.map((r) => r.id));
    const applied: string[] = [];
    for (const m of MIGRATIONS) {
      if (done.has(m.id)) continue;
      log(`applying ${m.id}`);
      await q.exec(m.sql);
      await q.query('insert into schema_migrations (id) values ($1)', [m.id]);
      applied.push(m.id);
    }
    await q.exec(GRANT_ORGANISER_ROLE);
    log(applied.length ? `applied ${applied.length} migration(s)` : 'schema up to date');
    return applied;
  });
}
