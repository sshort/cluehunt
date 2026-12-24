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
];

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
    log(applied.length ? `applied ${applied.length} migration(s)` : 'schema up to date');
    return applied;
  });
}
