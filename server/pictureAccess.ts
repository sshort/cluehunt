// Who may load an uploaded picture (/api/media/:id). Organisations, phase 2b.
//
// A picture players' phones load stays open to anyone with its long random link, as before: phones
// fetch them without signing in. "Players load it" means exactly this: its link is in the hunt a
// phone receives (server/play.ts: sealHunt over each Builder team's version of a published hunt).
// sealHunt already leaves out what only organisers use (hiding-spot photos, Sight reference photos,
// the site plan unless players may see it, printables and puzzle files), so those stay closed.
//
// A closed picture loads for a signed-in organiser (or their API key) who can open its game, who is
// in the organisation its Workshop puzzle belongs to, or who can open a game whose draft uses it (a
// Workshop puzzle copied into a hunt keeps its picture's link).
//
// When a picture opens: publishing opens the ones the new version shows (markPlayerPictures), and
// `cli migrate` runs refreshPictureAccess on every deploy, before the new API serves, so the
// open set always matches what this code sends phones, over every published version.
import { huntForClueSet } from '../src/shared/clueSets';
import { combination } from '../src/shared/engine';
import { sealHunt } from '../src/shared/seal';
import type { Hunt, Team } from '../src/shared/types';
import type { Db, Queryable } from './db';
import { ROLE_SQL, type Who } from './access';

const MEDIA_LINK = /\/api\/media\/(m_[0-9a-f-]{36})/g;

/** The ids of the uploaded pictures a phone may be sent for this published hunt, over every Builder team. */
export function playerPictureIds(hunt: Hunt, gameId: string): Set<string> {
  const ids = new Set<string>();
  for (const key of ['', ...(hunt.clueSets ?? []).map((s) => s.id)]) {
    const team = { id: '', name: '', code: '', wave: 1, session: 'live', ...(key ? { clueSetId: key } : {}) } as Team;
    const h = huntForClueSet(hunt, team);
    for (const m of JSON.stringify(sealHunt(h, gameId, combination(h))).matchAll(MEDIA_LINK)) ids.add(m[1]);
  }
  return ids;
}

/** Open the pictures this published version shows players. Only ever opens. */
export async function markPlayerPictures(q: Queryable, gameId: string, hunt: Hunt): Promise<void> {
  const ids = [...playerPictureIds(hunt, gameId)];
  if (ids.length) await q.query('update media set players = true where id = any($1) and not players', [ids]);
}

/**
 * Set every picture open or closed by what this code sends phones, over every published version of
 * every game. Run by `cli migrate` on each deploy, before the new API starts.
 */
export async function refreshPictureAccess(db: Db, log: (m: string) => void = () => {}): Promise<{ opened: number; closed: number }> {
  const open = new Set<string>();
  const games = (await db.query<{ game_id: string }>('select distinct game_id from hunt_versions')).rows;
  for (const { game_id } of games) {
    const versions = (await db.query<{ hunt: Hunt }>('select hunt from hunt_versions where game_id = $1', [game_id])).rows;
    for (const v of versions) for (const id of playerPictureIds(v.hunt, game_id)) open.add(id);
  }
  const ids = [...open];
  const out = await db.tx(async (q) => {
    const opened = (await q.query('update media set players = true where not players and id = any($1) returning id', [ids])).rows.length;
    const closed = (await q.query('update media set players = false where players and not (id = any($1)) returning id', [ids])).rows.length;
    return { opened, closed };
  });
  log(`pictures for players: ${ids.length} open (${out.opened} opened, ${out.closed} closed to organisers only)`);
  return out;
}

/** May this organiser (or API key) load this closed picture? */
export async function organiserMaySee(q: Queryable, mediaId: string, who: Who): Promise<boolean> {
  const r = (await q.query<{ ok: boolean }>(
    `select exists (
       select 1 from media p
       where p.id = $3 and (
         -- its game's, and they can open that game
         exists (select 1 from games g where g.id = p.game_id and (${ROLE_SQL}) is not null)
         -- a Workshop picture: theirs, or their organisation's
         or (p.game_id is null and ($2::text is null or p.org_id = $2)
             and (p.owner_id = $1 or p.org_id in (select org_id from org_members where organiser_id = $1)))
         -- used in the draft of a game they can open (a copied Workshop puzzle keeps its picture)
         or exists (select 1 from games g join hunt_drafts d on d.game_id = g.id
                    where (g.id in (select game_id from game_members where organiser_id = $1)
                           or g.org_id in (select org_id from org_members where organiser_id = $1 and role = 'admin'))
                      and (${ROLE_SQL}) is not null and strpos(d.hunt::text, '/api/media/' || p.id) > 0)
       )
     ) as ok`,
    [who.id, who.keyOrg ?? null, mediaId],
  )).rows[0];
  return !!r?.ok;
}
