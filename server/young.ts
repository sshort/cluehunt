// The young people setting (organisations phase 5h): its settings, the rules a game follows when its
// organisation has it on, and erasing players' names, messages and locations: by itself once a team has
// been quiet for the organisation's number of days, and one player at a time when their admin asks.
// Scores stay. Database backups and downloads made earlier keep what they had.
import type { RunResults } from '../src/shared/api';
import { ERASED, YOUNG_DAYS_MAX, type FoundPlayer, type YoungGame, type YoungSettings } from '../src/shared/young';
import { act } from './activity';
import type { Organiser } from './auth';
import type { Db, Queryable } from './db';
import { ApiError } from './games';
import { manage } from './orgs';
import { playerFor, playGame } from './play';

export async function youngSettings(q: Queryable, orgId: string): Promise<YoungSettings> {
  return (await q.query<YoungSettings>('select young as "on", young_second as second, young_days as days from orgs where id = $1', [orgId])).rows[0];
}

/** Any of its admins may turn it on and set it up; only a site administrator turns it off. */
export async function setYoung(q: Queryable, orgId: string, by: Organiser, raw: Record<string, unknown>): Promise<void> {
  await manage(q, orgId, by);
  const was = await youngSettings(q, orgId);
  const { on, second, days } = { ...was, ...raw };
  if (typeof on !== 'boolean' || (second !== 'block' && second !== 'warn')) throw new ApiError(400, 'Say whether it’s on, and what happens without a second adult.');
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > YOUNG_DAYS_MAX) throw new ApiError(400, `Keep names for 1 to ${YOUNG_DAYS_MAX} days.`);
  if (was.on && !on && !by.siteAdmin) throw new ApiError(403, 'Only the site administrator can turn this off.');
  if (was.on === on && was.second === second && was.days === days) return;
  await q.query('update orgs set young = $2, young_second = $3, young_days = $4 where id = $1', [orgId, on, second, days]);
  await act(q, by, 'org_change', { orgId }, !on ? 'turned the young people setting off'
    : `${was.on ? 'changed the young people setting' : 'turned the young people setting on'}: ${second === 'block' ? 'a hunt needs two adults to start' : 'a warning without two adults'}, names kept ${days} ${days === 1 ? 'day' : 'days'}`);
}

/** The rules for one game, or null when its organisation doesn't have the setting on. */
export async function youngGame(q: Queryable, gameId: string, meId?: string): Promise<YoungGame | null> {
  const r = (await q.query<YoungGame & { on: boolean }>(
    `select o.young as "on", o.young_second as second, o.young_days as days, g.where_ok as "whereOk",
            (select count(*)::int from organisers p where p.suspended_at is null
               and (exists (select 1 from game_members m where m.game_id = g.id and m.organiser_id = p.id and m.role in ('owner', 'editor', 'gm'))
                 or exists (select 1 from org_members m where m.org_id = o.id and m.organiser_id = p.id and m.role = 'admin'))) as adults,
            exists (select 1 from org_members m where m.org_id = o.id and m.organiser_id = $2 and m.role = 'admin') as admin
     from games g join orgs o on o.id = g.org_id where g.id = $1`, [gameId, meId ?? null])).rows[0];
  if (!r?.on) return null;
  const { on: _on, ...rules } = r;
  return rules;
}

/** An organisation's admin allows location sharing for one hunt, saying why, or stops it (null). */
export async function allowWhere(q: Queryable, game: { id: string; title: string }, by: Organiser, reason: string | null): Promise<void> {
  const y = await youngGame(q, game.id, by.id);
  if (!y) throw new ApiError(409, 'This hunt’s organisation doesn’t have the young people setting on, so it isn’t needed.');
  if (!y.admin) throw new ApiError(403, 'Only the organisation’s admins can allow location sharing.');
  if (reason !== null && reason.trim().length < 5) throw new ApiError(400, 'Say why the hunt needs it.');
  await q.query('update games set where_ok = $2 where id = $1', [game.id, reason === null ? null : reason.trim().slice(0, 200)]);
  await act(q, by, 'org_change', { game }, reason === null ? `stopped location sharing in “${game.title}”` : `allowed location sharing in “${game.title}”: ${reason.trim().slice(0, 200)}`);
}

/* ---------------- erasing ---------------- */

// Changed events get a new `seq`, so organisers' devices fetch them again and replace their copies.
const WIPE = `update events set seq = default, data = case kind
    when 'where' then '{}'::jsonb
    when 'ping' then coalesce(data, '{}'::jsonb) - 'dist' - 'bearing'
    else coalesce(data, '{}'::jsonb) || case when data ? 'text' then jsonb_build_object('text', '${ERASED}') else '{}'::jsonb end
                                     || case when data ? 'reason' then jsonb_build_object('reason', '${ERASED}') else '{}'::jsonb end end`;
const TEAM_KINDS = "('where', 'ping', 'help', 'gm_message', 'gm_unlock', 'gm_reject', 'gm_points')";

async function nextTeamName(q: Queryable, gameId: string): Promise<string> {
  const n = (await q.query<{ n: number }>("select coalesce(max(substring(name from '^Team ([0-9]{1,6})$')::int), 0) + 1 as n from teams where game_id = $1", [gameId])).rows[0].n;
  return `Team ${n}`;
}

async function eraseTeam(q: Queryable, gameId: string, teamId: string) {
  const t = (await q.query<{ name: string; erased: boolean }>('select name, erased_at is not null as erased from teams where game_id = $1 and id = $2', [gameId, teamId])).rows[0];
  await q.query('update teams set name = $3, erased_at = now() where game_id = $1 and id = $2', [gameId, teamId, t.erased ? t.name : await nextTeamName(q, gameId)]);
  await q.query(
    `update players p set name = 'Player ' || x.n, token_hash = null
     from (select id, row_number() over (order by created_at, id) as n from players where game_id = $1 and team_id = $2) x where p.game_id = $1 and p.id = x.id`, [gameId, teamId]);
  await q.query(`${WIPE} where game_id = $1 and team_id = $2 and kind in ${TEAM_KINDS}`, [gameId, teamId]);
}

/** A past run's results without who was in it. A tie's explanation can name other teams, so it goes too. */
const anonymous = (r: RunResults): RunResults => ({ ...r, teams: (r.teams ?? []).map(({ tieBreak: _t, ...t }, i) => ({ ...t, name: `Team ${i + 1}`, players: (t.players ?? []).map((_, n) => `Player ${n + 1}`) })) });

/**
 * Erase what's old enough, in every organisation with the setting on. Counted from when each team last
 * did anything, so a trail that never ends doesn't keep names for ever. Run by the API when it starts
 * and twice a day (main.ts).
 */
export async function eraseOld(db: Db): Promise<number> {
  const cutoff = "now() - make_interval(days => o.young_days)";
  const due = `(select t.game_id, t.id, greatest(t.erased_at, '-infinity') as erased, o.young_days,
      greatest((select max(p.created_at) from players p where p.game_id = t.game_id and p.team_id = t.id), (select max(e.received_at) from events e where e.game_id = t.game_id and e.team_id = t.id)) as last
    from teams t join games g on g.id = t.game_id join orgs o on o.id = g.org_id where o.young)`;
  const teams = (await db.query<{ game_id: string; id: string }>(`select d.game_id, d.id from ${due} d where d.last > d.erased and d.last < now() - make_interval(days => d.young_days) order by d.game_id, d.id`)).rows;
  let n = 0;
  for (const t of teams) {
    n += await db.tx(async (q) => {
      await q.query('select 1 from games where id = $1 for update', [t.game_id]);
      // Playing again since we looked: not yet.
      const still = (await q.query(`select 1 from ${due} d where d.game_id = $1 and d.id = $2 and d.last > d.erased and d.last < now() - make_interval(days => d.young_days)`, [t.game_id, t.id])).rows.length;
      if (still) await eraseTeam(q, t.game_id, t.id);
      return still;
    });
  }
  // What was sent to every team, and what the diagnostic log and saved results say about them.
  await db.query(`${WIPE} from games g join orgs o on o.id = g.org_id where g.id = events.game_id and o.young and events.kind = 'announce' and events.received_at < ${cutoff} and events.data->>'text' <> '${ERASED}'`);
  await db.query(`update run_log l set data = l.data || '{"player": "A player", "team": "a team"}' from games g join orgs o on o.id = g.org_id where g.id = l.game_id and o.young and l.data ? 'player' and l.at < ${cutoff} and l.data->>'player' <> 'A player'`);
  const runs = (await db.query<{ game_id: string; run: number; results: RunResults }>(`select r.game_id, r.run, r.results from past_runs r join games g on g.id = r.game_id join orgs o on o.id = g.org_id where o.young and not r.erased and r.ended_at < ${cutoff}`)).rows;
  for (const r of runs) await db.query('update past_runs set results = $3, erased = true where game_id = $1 and run = $2', [r.game_id, r.run, JSON.stringify(anonymous(r.results))]);
  return n + runs.length;
}

/* ---------------- finding and erasing one player ---------------- */

const mustRun = async (q: Queryable, orgId: string, by: Organiser) => {
  if ((await manage(q, orgId, by)).role !== 'admin') throw new ApiError(403, 'Only the organisation’s own admins can look up its players.');
};
const like = (s: string) => `%${s.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`;

export async function findPlayers(q: Queryable, orgId: string, by: Organiser, rawName: string): Promise<FoundPlayer[]> {
  await mustRun(q, orgId, by);
  const name = rawName.trim();
  if (name.length < 2) throw new ApiError(400, 'Type at least two letters of the name.');
  const now = (await q.query<FoundPlayer>(
    `select g.title as game, g.id as "gameId", p.id as "playerId", p.name, t.name as team, p.created_at as at
     from players p join teams t on t.game_id = p.game_id and t.id = p.team_id join games g on g.id = p.game_id
     where g.org_id = $1 and lower(p.name) like $2 order by p.created_at desc limit 100`, [orgId, like(name)])).rows;
  const past = (await q.query<FoundPlayer>(
    `select g.title as game, g.id as "gameId", r.run, who.name, coalesce(t->>'name', '') as team, r.ended_at as at
     from past_runs r join games g on g.id = r.game_id
       cross join lateral jsonb_array_elements(case when jsonb_typeof(r.results->'teams') = 'array' then r.results->'teams' else '[]'::jsonb end) t
       cross join lateral jsonb_array_elements_text(case when jsonb_typeof(t->'players') = 'array' then t->'players' else '[]'::jsonb end) who(name)
     where g.org_id = $1 and lower(who.name) like $2 order by r.ended_at desc limit 100`, [orgId, like(name)])).rows;
  return [...now, ...past].map((f) => ({ ...f, at: new Date(f.at).toISOString() }));
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What erasing one player who is in a game now does. */
async function eraseNow(q: Queryable, gameId: string, playerId: string): Promise<void> {
  const p = (await q.query<{ name: string; team_id: string; team: string; players: number }>(
    `select p.name, p.team_id, t.name as team, (select count(*)::int from players x where x.game_id = p.game_id and x.team_id = p.team_id) as players
     from players p join teams t on t.game_id = p.game_id and t.id = p.team_id where p.game_id = $1 and p.id = $2`, [gameId, playerId])).rows[0];
  if (!p) throw new ApiError(404, 'That player has gone.');
  await q.query("update players set name = 'Player', token_hash = null where game_id = $1 and id = $2", [gameId, playerId]);
  // A team named after them, as someone playing alone is.
  const teamNamed = !!p.name.trim() && p.team.toLowerCase().includes(p.name.trim().toLowerCase());
  if (teamNamed) await q.query('update teams set name = $3 where game_id = $1 and id = $2', [gameId, p.team_id, await nextTeamName(q, gameId)]);
  // What the Games Master wrote to their team may name them; the rest is what their own phone sent.
  await q.query(`${WIPE} where game_id = $1 and team_id = $2 and kind in ${TEAM_KINDS} and (player_id = $3 or kind like 'gm\\_%' or $4)`, [gameId, p.team_id, playerId, p.players === 1]);
  await q.query("update run_log set data = data || '{\"player\": \"A player\"}' || case when data->>'team' = data->>'player' then '{\"team\": \"a team\"}'::jsonb else '{}'::jsonb end where game_id = $1 and data->>'player' = $2", [gameId, p.name]);
  // A report of theirs can hold anything, so it goes. One about them stays, without their name.
  await q.query('delete from reports where game_id = $1 and player_id = $2', [gameId, playerId]);
  await q.query("update reports set about = 'Player' where game_id = $1 and about_id = $2", [gameId, playerId]);
}

/** A player deletes their own details, from their phone. */
export async function eraseMe(q: Queryable, slug: string, token: string | undefined): Promise<{ ok: true }> {
  const g = await playGame(q, slug);
  await q.query('select id from games where id = $1 for update', [g.id]); // as recordEvents does, so nothing arrives half way
  await eraseNow(q, g.id, (await playerFor(q, g.id, token)).id);
  return { ok: true };
}

/** One player: their name, what they and the Games Master wrote, and where they were. Their team's score stays, and their phone is signed out. */
export async function erasePlayer(q: Queryable, orgId: string, by: Organiser, what: { gameId: string; playerId?: string; run?: number; name?: string; team?: string }): Promise<void> {
  await mustRun(q, orgId, by);
  const game = (await q.query<{ id: string; title: string }>('select id, title from games where id = $1 and org_id = $2 for update', [what.gameId, orgId])).rows[0];
  if (!game) throw new ApiError(404, 'No such game.');
  if (what.playerId) {
    await eraseNow(q, game.id, what.playerId);
  } else {
    const r = (await q.query<{ results: RunResults }>('select results from past_runs where game_id = $1 and run = $2 for update', [game.id, what.run ?? 0])).rows[0];
    const name = what.name ?? '';
    const team = r?.results.teams?.findIndex((t) => t.name === what.team && t.players?.some((x) => same(x, name))) ?? -1;
    if (!r || !name.trim() || team < 0) throw new ApiError(404, 'That result has gone.');
    const teams = r.results.teams.map(({ tieBreak, ...t }, i) => ({
      ...t, ...(tieBreak && !tieBreak.toLowerCase().includes(name.trim().toLowerCase()) ? { tieBreak } : {}),
      ...(i !== team ? {} : { players: t.players.map((x) => (same(x, name) ? 'Player' : x)), name: t.name.toLowerCase().includes(name.trim().toLowerCase()) ? `Team ${i + 1}` : t.name }),
    }));
    await q.query('update past_runs set results = $3 where game_id = $1 and run = $2', [game.id, what.run, JSON.stringify({ ...r.results, teams })]);
  }
  await act(q, by, 'org_change', { game }, `erased a player from “${game.title}”`); // never who
}
