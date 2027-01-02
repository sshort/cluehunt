// Problems players report from their phones (src/shared/reports.ts).
import { REPORT_DAYS, REPORT_MAX, type PlayerReport } from '../src/shared/reports';
import type { Db, Queryable } from './db';
import { ApiError } from './games';
import { playerFor, playGame } from './play';

/** From a phone that's playing. Returns the game, so whoever runs the site can be told. */
export async function makeReport(q: Queryable, slug: string, token: string | undefined, input: Record<string, unknown>): Promise<{ title: string }> {
  const g = await playGame(q, slug);
  const me = await playerFor(q, g.id, token);
  const text = typeof input.text === 'string' ? input.text.trim().slice(0, REPORT_MAX) : '';
  const names = (await q.query<{ id: string; name: string; team: string; session: string }>(
    'select p.id, p.name, t.name as team, t.session from players p join teams t on t.game_id = p.game_id and t.id = p.team_id where p.game_id = $1 and p.id = any($2)',
    [g.id, [me.id, typeof input.playerId === 'string' ? input.playerId : '']])).rows;
  const by = names.find((p) => p.id === me.id)!;
  const about = names.find((p) => p.id !== me.id && p.session === me.session);
  if (!about && text.length < 3) throw new ApiError(400, 'Say what’s wrong, in a few words.');
  await q.query('insert into reports (game_id, player_id, player, team, about_id, about, text) values ($1, $2, $3, $4, $5, $6, $7)', [g.id, me.id, by.name, by.team, about?.id ?? null, about?.name ?? '', text]);
  return { title: g.hunt.title };
}

/** The ones not dealt with, then the rest, newest first. `gameId` null: every game's, for site administrators. */
export async function listReports(q: Queryable, gameId: string | null): Promise<PlayerReport[]> {
  return (await q.query<PlayerReport & { id: string }>(
    `select r.id, r.at, g.title as game, g.slug, r.player as by, r.team, r.about, r.text, r.done_by as done from reports r join games g on g.id = r.game_id
     where ($1::text is null or r.game_id = $1) and g.deleted_at is null order by r.done_at is not null, r.id desc limit 200`, [gameId])).rows
    .map((r) => ({ ...r, id: Number(r.id), at: new Date(r.at).toISOString() }));
}

export async function reportDone(q: Queryable, gameId: string | null, id: number, by: string): Promise<void> {
  const r = Number.isSafeInteger(id) ? (await q.query('update reports set done_at = now(), done_by = $3 where id = $2 and ($1::text is null or game_id = $1) and done_at is null returning id', [gameId, id, by.slice(0, 200)])).rows : [];
  if (!r.length) throw new ApiError(404, 'That report has already been dealt with.');
}

/** Old ones go: sooner where the organisation works with young people and keeps names for less. */
export async function clearOldReports(db: Db): Promise<number> {
  return (await db.query(
    `delete from reports r using games g left join orgs o on o.id = g.org_id where g.id = r.game_id
       and r.at < now() - make_interval(days => case when o.young then least(o.young_days, ${REPORT_DAYS}) else ${REPORT_DAYS} end) returning r.id`)).rows.length;
}
