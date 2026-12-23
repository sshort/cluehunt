// The diagnostic log: how each run was started, paused and ended, by whom and on which device, and
// what the server ignored or refused. Kept apart from events, which Start a new run clears.
import type { RunLogEntry } from '../src/shared/runLog';
import type { Queryable } from './db';

/** Entries kept for each game; the oldest go first. */
export const RUN_LOG_KEEP = 500;

export async function note(q: Queryable, gameId: string, kind: RunLogEntry['kind'], data: RunLogEntry['data']): Promise<void> {
  await q.query('insert into run_log (game_id, kind, data) values ($1, $2, $3)', [gameId, kind, JSON.stringify(data)]);
  await q.query('delete from run_log where game_id = $1 and id <= (select id from run_log where game_id = $1 order by id desc offset $2 limit 1)', [gameId, RUN_LOG_KEEP]);
}

/** Newest first. */
export async function runLog(q: Queryable, gameId: string): Promise<{ log: RunLogEntry[] }> {
  const rows = (await q.query<{ id: string; at: string; kind: RunLogEntry['kind']; data: RunLogEntry['data'] }>(
    'select id, at, kind, data from run_log where game_id = $1 order by id desc', [gameId],
  )).rows;
  return { log: rows.map((r) => ({ id: Number(r.id), at: new Date(r.at).getTime(), kind: r.kind, data: r.data })) };
}

/** A device's own short name for itself, as sent: plain text, capped. */
export const cleanDevice = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60) : undefined);
