// What an organiser may open: shared by the game check (games.ts) and pictures (pictureAccess.ts).

/**
 * Who is asking: an organiser, and when they came with an API key, the one organisation that key
 * works for (a key never reaches another organisation's games, even its owner's).
 */
export type Who = { id: string; keyOrg?: string | null };

/** ROLE_SQL (below) without its check for the bin: who may put a deleted game back (bin.ts). */
export const ANY_ROLE_SQL = `case
    when ($2::text is null or g.org_id = $2) and exists (select 1 from org_members om where om.org_id = g.org_id and om.organiser_id = $1 and om.role = 'admin') then 'owner'
    when ($2::text is null or g.org_id = $2) then (select m.role from game_members m where m.game_id = g.id and m.organiser_id = $1)
  end`;

/**
 * Each game's role for this organiser, as SQL over `games g` ($1 = organiser id, $2 = key org or
 * null): their role on the game, or owner when they run its organisation (an organisation's admins
 * can open every game in it). Null: not theirs to open. In the bin, nobody's.
 */
export const ROLE_SQL = `case
    when g.deleted_at is not null then null
    else (${ANY_ROLE_SQL}) end`;
