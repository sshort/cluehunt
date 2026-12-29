// Organisations' limits (organisations phase 5f): at most so many people, games and bytes of uploads.
// Checked only when something is added, in the same transaction, so nothing that exists is ever taken
// away, and never for a live or paused game. Null is no limit: every organisation from before limits.
import { LIMIT_MAX, MB, sizeText, type Limits, type Usage } from '../src/shared/limits';
import { act } from './activity';
import type { Organiser } from './auth';
import type { Queryable } from './db';
import { ApiError, LimitError, runSummaries } from './games';
import { mustBeOpen } from './orgClose';

interface Row { name: string; max_people: number | null; max_games: number | null; max_bytes: string | number | null; people: number; games: number; bytes: number }

/**
 * Its limits and what it has. `lock`: others adding to it wait until this transaction ends, so two at
 * once can't both take the last place. A database function (migration 030) counts, because with the
 * database lock on an organiser's own queries see only the games they can open.
 */
export async function orgRoom(q: Queryable, orgId: string, lock = false): Promise<{ name: string; limits: Limits; usage: Usage } | null> {
  const r = (await q.query<Row>('select * from cluehunt_org_room($1, $2)', [orgId, lock])).rows[0];
  return r ? { name: r.name, limits: { people: r.max_people, games: r.max_games, bytes: r.max_bytes === null ? null : Number(r.max_bytes) }, usage: { people: r.people, games: r.games, bytes: Number(r.bytes) } } : null;
}

const ASK = 'or ask the site administrator for a higher limit';

/** Room for one more game? `orgId` null: wherever this organiser's things go. */
export async function roomForGame(q: Queryable, orgId: string | null, ownerId: string | null) {
  const org = orgId ?? (ownerId ? (await q.query<{ id: string | null }>('select org_for_organiser($1) as id', [ownerId])).rows[0].id : null);
  const r = org ? await orgRoom(q, org, true) : null;
  if (org) await mustBeOpen(q, org);
  if (r && r.limits.games !== null && r.usage.games >= r.limits.games) throw new LimitError(`${r.name} has reached its limit of ${r.limits.games} game${r.limits.games === 1 ? '' : 's'}. Delete one you no longer need, ${ASK}.`);
}

export const isRunning = async (q: Queryable, gameId: string) => ['live', 'paused'].includes((await runSummaries(q, [gameId])).get(gameId)!.status);

/** Room for an upload? A game being played always gets it. */
export async function roomForUpload(q: Queryable, to: { gameId: string | null; organiserId: string | null; orgId?: string | null }, size: number) {
  const org = to.gameId ? (await q.query<{ org_id: string }>('select org_id from games where id = $1', [to.gameId])).rows[0]?.org_id
    : to.orgId ?? (to.organiserId ? (await q.query<{ id: string | null }>('select org_for_organiser($1) as id', [to.organiserId])).rows[0].id : null);
  const r = org ? await orgRoom(q, org, true) : null;
  if (org) await mustBeOpen(q, org);
  if (!r || r.limits.bytes === null || r.usage.bytes + size <= r.limits.bytes) return;
  if (to.gameId && (await isRunning(q, to.gameId))) return;
  throw new LimitError(`${r.name} has used ${sizeText(r.usage.bytes)} of its ${sizeText(r.limits.bytes)} for pictures and PDFs, so this one doesn’t fit. Delete a game for good from the Bin (Builder → Games), ${ASK}.`);
}

/** After adding someone, or an invite: is the organisation over its limit? Undoes it if so. */
export async function checkPeople(q: Queryable, orgId: string, joining = false) {
  const r = (await orgRoom(q, orgId, true))!;
  await mustBeOpen(q, orgId);
  const max = r.limits.people;
  if (max === null || r.usage.people <= max) return;
  throw new LimitError(joining ? `${r.name} is full (${max} ${max === 1 ? 'person' : 'people'}). Ask its admin to make room, then open this link again.`
    : `${r.name} has reached its limit of ${max} ${max === 1 ? 'person' : 'people'}, counting invites waiting. Remove someone or cancel an invite, ${ASK}.`);
}

/** Site administrators: set them. Lower than what it has now is fine: nothing goes, but nothing more fits. */
export async function setLimits(q: Queryable, by: Organiser, orgId: string, raw: Record<string, unknown>): Promise<void> {
  const now = await orgRoom(q, orgId, true);
  if (!now) throw new ApiError(404, 'No such organisation.');
  const read = (k: keyof Limits, what: string): number | null => {
    const v = raw[k];
    if (v === null) return null;
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1 || v > LIMIT_MAX[k]) throw new ApiError(400, `The limit on ${what} must be a whole number from 1${k === 'bytes' ? ` MB to ${LIMIT_MAX.bytes / MB} MB` : ` to ${LIMIT_MAX[k]}`}, or empty for no limit.`);
    return v;
  };
  const next: Limits = { people: read('people', 'people'), games: read('games', 'games'), bytes: read('bytes', 'storage') };
  await q.query('update orgs set max_people = $2, max_games = $3, max_bytes = $4 where id = $1', [orgId, next.people, next.games, next.bytes]);
  const say = (l: Limits) => `${l.people ?? 'any number of'} people, ${l.games ?? 'any number of'} games, ${l.bytes === null ? 'any amount' : sizeText(l.bytes)} of uploads`;
  if (say(next) !== say(now.limits)) await act(q, by, 'org_change', { orgId }, `set the organisation’s limits to ${say(next)}`);
}
