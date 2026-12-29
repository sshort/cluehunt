// Everything an organisation has, as a ZIP (organisations phase 5g), for its own admins. Not for site
// administrators: it holds every answer, and they only see inside a hunt on a support visit.
// Never in it: passwords, API keys, invite links or phones' sign-ins.
import type { Queryable } from './db';
import { ApiError, exportGame } from './games';
import { ROLE_NAME } from './orgs';
import { ZIP_MAX_BYTES, zipStream, type ZipEntry } from './zipStream';

/** Above this a game's hunt file leaves its pictures beside it, so building the file can't use up the server's memory. */
const INLINE_MAX = 20_000_000;
const json = (v: unknown) => Buffer.from(JSON.stringify(v, null, 2));
const safe = (s: string) => s.normalize('NFC').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'untitled';
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
const mediaIds = (s: string) => new Set([...s.matchAll(/\/api\/media\/(m_[0-9a-f-]{36})/g)].map((m) => m[1]));

const README = (name: string, bigOnes: string[]) => `Everything ${name} has on Cluehunt, saved ${new Date().toISOString().slice(0, 10)}.

organisation.json        its people, guests, invites waiting and activity
games/<link>/            one folder a game; deleted games still in the bin are under bin/
  <link>.hunt.json       the hunt. Import it in the Builder: New game, A hunt file
  published.json         every published version, as players had it
  play.json              teams, players, what happened in play, and past results
  pictures/              pictures the hunt file doesn't carry
workshop/                each Workshop puzzle, and pictures/

play.json holds players' names and may hold where they were. Keep it as carefully as you would a register.
${bigOnes.length ? `\nThese games have too many pictures to carry in one file, so their hunt file has addresses instead, and the pictures\nare in the folder beside it: ${bigOnes.join(', ')}.\n` : ''}`;

async function* files(q: Queryable, org: { id: string; name: string }): AsyncGenerator<ZipEntry> {
  const rows = async <T>(sql: string, args: unknown[]) => (await q.query<T>(sql, args)).rows;
  const games = await rows<{ id: string; slug: string; title: string; deleted: boolean; bytes: number }>(
    `select g.id, g.slug, g.title, g.deleted_at is not null as deleted, (select coalesce(sum(p.size), 0)::float8 from media p where p.game_id = g.id) as bytes
     from games g where g.org_id = $1 order by g.created_at, g.id`, [org.id]);
  yield { name: 'README.txt', data: Buffer.from(README(org.name, games.filter((g) => g.bytes > INLINE_MAX).map((g) => g.slug))) };
  yield {
    name: 'organisation.json',
    data: json({
      name: org.name,
      people: await rows('select o.name, o.email, m.role, m.created_at as "since" from org_members m join organisers o on o.id = m.organiser_id where m.org_id = $1 order by m.created_at', [org.id]),
      onGames: (await rows<{ role: string }>('select g.slug as game, o.name, o.email, m.role from game_members m join games g on g.id = m.game_id join organisers o on o.id = m.organiser_id where g.org_id = $1 order by g.slug, o.email', [org.id])).map((r) => ({ ...r, role: ROLE_NAME[r.role] ?? r.role })),
      invites: await rows('select i.email, i.role, g.slug as game, i.expires_at as "expiresAt" from invites i left join games g on g.id = i.game_id where i.org_id = $1 order by i.created_at', [org.id]),
      activity: await rows('select at, actor_name as "by", kind, game_title as game, detail from activity where org_id = $1 order by id', [org.id]),
    }),
  };
  /** One at a time: each is read, sent and forgotten. */
  async function* pictures(ids: string[], folder: string): AsyncGenerator<ZipEntry> {
    for (const id of ids) {
      const m = (await rows<{ content_type: string; bytes: Uint8Array }>('select content_type, bytes from media where id = $1', [id]))[0];
      if (m) yield { name: `${folder}/pictures/${id}.${EXT[m.content_type] ?? 'bin'}`, data: m.bytes };
    }
  }
  for (const g of games) {
    const dir = `${g.deleted ? 'bin' : 'games'}/${g.slug}`;
    if (!(await rows('select 1 from hunt_drafts where game_id = $1', [g.id])).length) continue; // deleted for good meanwhile
    const inline = g.bytes <= INLINE_MAX;
    const hunt = await exportGame(q, g, true, inline);
    yield { name: `${dir}/${g.slug}.hunt.json`, data: Buffer.from(hunt) };
    const carried = inline ? mediaIds((await rows<{ t: string }>('select hunt::text as t from hunt_drafts where game_id = $1', [g.id]))[0]?.t ?? '') : new Set<string>();
    yield { name: `${dir}/published.json`, data: json(await rows('select version, published_at as "publishedAt", hunt from hunt_versions where game_id = $1 order by version', [g.id])) };
    yield {
      name: `${dir}/play.json`,
      data: json({
        teams: await rows('select id, name, code, wave, session, bot from teams where game_id = $1 order by id', [g.id]),
        players: await rows('select id, team_id as team, name, created_at as "joined" from players where game_id = $1 order by created_at, id', [g.id]),
        events: await rows('select id, t::float8 as t, kind, session, team_id as team, player_id as player, stop_id as checkpoint, data from events where game_id = $1 order by seq', [g.id]),
        pastRuns: await rows('select run, ended_at as "endedAt", results from past_runs where game_id = $1 order by run', [g.id]),
      }),
    };
    const own = await rows<{ id: string }>('select id from media where game_id = $1 order by created_at, id', [g.id]);
    yield* pictures(own.map((m) => m.id).filter((id) => !carried.has(id)), dir);
  }
  const puzzles = await rows<{ id: string; owner: string; puzzle: { name?: string } }>("select w.id, coalesce(nullif(o.name, ''), o.email) as owner, w.puzzle from workshop_puzzles w join organisers o on o.id = w.owner_id where w.org_id = $1 order by w.created_at", [org.id]);
  for (const [i, w] of puzzles.entries()) yield { name: `workshop/${String(i + 1).padStart(3, '0')} ${safe(w.puzzle.name ?? '')}.json`, data: json({ owner: w.owner, puzzle: w.puzzle }) };
  yield* pictures((await rows<{ id: string }>('select id from media where org_id = $1 and game_id is null order by created_at, id', [org.id])).map((m) => m.id), 'workshop');
}

// One at a time on the whole server: hunts being played come first. A stuck one gives way after ten minutes.
let busySince = 0;
const STUCK_MS = 10 * 60_000;

/** The ZIP as a stream. The caller has checked they're the organisation's admin. */
export async function exportOrg(q: Queryable, org: { id: string; name: string }): Promise<{ filename: string; body: ReadableStream<Uint8Array> }> {
  const bytes = (await q.query<{ n: number }>('select coalesce(sum(size), 0)::float8 as n from media where org_id = $1', [org.id])).rows[0].n;
  if (bytes * 1.4 > ZIP_MAX_BYTES * 0.9) throw new ApiError(409, 'That’s too much for one download. Ask the site administrator for a copy.');
  if (busySince && Date.now() - busySince < STUCK_MS) throw new ApiError(429, 'Another download is being made. Try again in a minute.');
  const mine = (busySince = Date.now());
  const done = () => { if (busySince === mine) busySince = 0; };
  const it = zipStream(files(q, org));
  return {
    filename: `cluehunt-${safe(org.name).replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase() || 'organisation'}-${new Date().toISOString().slice(0, 10)}.zip`,
    body: new ReadableStream<Uint8Array>({
      async pull(ctl) {
        try {
          const r = await it.next();
          if (r.done) { done(); ctl.close(); } else ctl.enqueue(r.value);
        } catch (e) { done(); console.error('cluehunt: organisation download failed', e); ctl.error(e); }
      },
      async cancel() { done(); await it.return(undefined); },
    }, { highWaterMark: 1 }),
  };
}
