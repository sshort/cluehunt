// The Workshop: an organiser's puzzles to make (letter grids, jigsaws, cipher wheels, tangrams,
// scytales), kept on the server and not tied to any game. A hunt uses one by copying it in (with
// libraryId and libraryAt, so the Builder can offer updates). Your own puzzles you can change; the
// puzzles of anyone you share a game with you can see and use, but not change.
import { randomUUID } from 'node:crypto';
import { cleanPuzzle } from '../src/shared/io';
import type { MadePuzzle } from '../src/shared/puzzles';
import type { Queryable } from './db';
import { ApiError, storeMedia } from './games';

export interface WorkshopPuzzle {
  id: string;
  puzzle: MadePuzzle;
  ownerId: string;
  ownerName: string;
  mine: boolean;
  updatedAt: string;
}

/** How many puzzles one organiser may keep. */
export const WORKSHOP_MAX = 200;

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

/** A Workshop puzzle as stored: no checkpoint, no Builder teams, its id the Workshop's. */
function clean(raw: unknown, id: string): MadePuzzle {
  const p = cleanPuzzle(raw, new Set(), new Set());
  if (!p) throw new ApiError(400, 'That isn’t a puzzle the Workshop can make.');
  const { libraryId: _l, libraryAt: _a, teamAnswers: _t, playedBy: _p, ...rest } = p;
  return { ...rest, id, stopId: '' } as MadePuzzle;
}

type Row = { id: string; owner_id: string; owner_name: string; puzzle: MadePuzzle; updated_at: unknown };
const toItem = (r: Row, me: string): WorkshopPuzzle => ({ id: r.id, puzzle: { ...r.puzzle, id: r.id }, ownerId: r.owner_id, ownerName: r.owner_name, mine: r.owner_id === me, updatedAt: iso(r.updated_at) });

/** Your puzzles, then those of everyone you share a game with, newest first. */
export async function listWorkshop(q: Queryable, me: string): Promise<WorkshopPuzzle[]> {
  const rows = (await q.query<Row>(
    `select w.id, w.owner_id, o.name as owner_name, w.puzzle, w.updated_at
     from workshop_puzzles w join organisers o on o.id = w.owner_id
     where w.owner_id = $1
        or w.owner_id in (select b.organiser_id from game_members a join game_members b on b.game_id = a.game_id where a.organiser_id = $1)
     order by (w.owner_id = $1) desc, w.updated_at desc`,
    [me],
  )).rows;
  return rows.map((r) => toItem(r, me));
}

async function one(q: Queryable, me: string, id: string): Promise<WorkshopPuzzle> {
  const r = (await q.query<Row>('select w.id, w.owner_id, o.name as owner_name, w.puzzle, w.updated_at from workshop_puzzles w join organisers o on o.id = w.owner_id where w.id = $1', [id])).rows[0];
  if (!r) throw new ApiError(404, 'No such puzzle in the Workshop.');
  return toItem(r, me);
}

export async function createWorkshopPuzzle(q: Queryable, me: string, raw: unknown): Promise<WorkshopPuzzle> {
  const n = Number((await q.query<{ n: string }>('select count(*) as n from workshop_puzzles where owner_id = $1', [me])).rows[0].n);
  if (n >= WORKSHOP_MAX) throw new ApiError(400, `The Workshop holds at most ${WORKSHOP_MAX} puzzles. Remove some you no longer need.`);
  const id = `lib_${randomUUID()}`;
  await q.query('insert into workshop_puzzles (id, owner_id, puzzle) values ($1, $2, $3)', [id, me, JSON.stringify(clean(raw, id))]);
  return one(q, me, id);
}

async function own(q: Queryable, me: string, id: string) {
  const r = (await q.query<{ owner_id: string }>('select owner_id from workshop_puzzles where id = $1 for update', [id])).rows[0];
  if (!r) throw new ApiError(404, 'No such puzzle in the Workshop.');
  if (r.owner_id !== me) throw new ApiError(403, 'Only the puzzle’s owner can change it. Use a copy instead.');
}

export async function updateWorkshopPuzzle(q: Queryable, me: string, id: string, raw: unknown): Promise<WorkshopPuzzle> {
  await own(q, me, id);
  await q.query('update workshop_puzzles set puzzle = $2, updated_at = now() where id = $1', [id, JSON.stringify(clean(raw, id))]);
  return one(q, me, id);
}

export async function deleteWorkshopPuzzle(q: Queryable, me: string, id: string): Promise<void> {
  await own(q, me, id);
  await q.query('delete from workshop_puzzles where id = $1', [id]);
}

/** A picture for a Workshop puzzle: it belongs to you, not a game (hunts that copy the puzzle still show it). */
export function saveWorkshopMedia(q: Queryable, me: string, type: unknown, data: unknown) {
  return storeMedia(q, { gameId: null, organiserId: me }, type, data);
}
