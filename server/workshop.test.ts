// The Workshop: puzzles kept on the server, not tied to a game. Yours to change; visible (not
// changeable) to the rest of your organisation; pictures that belong to you, not a game.
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { addOrganiser, LoginLimiter } from './auth';
import type { Db } from './db';
import { testDb } from './testdb';

let db: Db;
let app: ReturnType<typeof createApp>;
const PW = 'correct horse battery';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function call(method: string, path: string, cookie: string, body?: unknown) {
  const res = await app.request(`/api${path}`, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}
async function login(email: string) {
  const res = await app.request('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW }) });
  return (res.headers.get('set-cookie') ?? '').split(';')[0];
}

let olive = '', gemma = '', stranger = '';
beforeAll(async () => {
  db = await testDb();
  app = createApp(db, { publicUrl: 'https://hunt.example', limiter: new LoginLimiter(10, 60_000) });
  for (const [e, n] of [['olive@example.com', 'Olive'], ['gemma@example.com', 'Gemma'], ['stranger@example.com', 'Stan']]) await addOrganiser(db, e, n, PW);
  [olive, gemma, stranger] = [await login('olive@example.com'), await login('gemma@example.com'), await login('stranger@example.com')];
  // Olive and Gemma share a game; Stan shares nothing.
  expect((await call('POST', '/organiser/games', olive, { title: 'Shared', slug: 'shared-game' })).status).toBe(201);
  expect((await call('PUT', '/organiser/games/shared-game/members', olive, { email: 'gemma@example.com', role: 'editor' })).status).toBe(200);
});

const scytale = { kind: 'scytale', name: 'Pencil wrap', diameterMm: 8, object: 'a pencil', answer: 'stocks', seed: 'abc', stopId: 'od-1', teamAnswers: { x: 'y' } };

describe('the Workshop', () => {
  let id = '';
  it('keeps a puzzle with no checkpoint, cleaned like a hunt file’s', async () => {
    const r = await call('POST', '/organiser/workshop', olive, { puzzle: scytale });
    expect(r.status).toBe(201);
    id = r.json.id;
    expect(id).toMatch(/^lib_/);
    expect(r.json).toMatchObject({ mine: true, ownerName: 'Olive', puzzle: { id, kind: 'scytale', diameterMm: 8, answer: 'stocks', stopId: '' } });
    expect(r.json.puzzle.teamAnswers).toBeUndefined();
    expect((await call('POST', '/organiser/workshop', olive, { puzzle: { kind: 'nonsense' } })).status).toBe(400);
  });

  it('only its owner can change or remove it; others in the organisation can see it, a Guest can’t', async () => {
    const changed = await call('PUT', `/organiser/workshop/${id}`, olive, { puzzle: { ...scytale, diameterMm: 25, object: 'a broom handle' } });
    expect(changed.status).toBe(200);
    expect(changed.json.puzzle).toMatchObject({ diameterMm: 25, object: 'a broom handle' });
    expect(Date.parse(changed.json.updatedAt)).toBeGreaterThan(0);

    // Gemma is on Olive's game: out of Olive's organisation (a Guest), sharing a game doesn't show her Olive's Workshop.
    const gemmaId = (await db.query<{ id: string }>("select id from organisers where email = 'gemma@example.com'")).rows[0].id;
    const oliveOrg = (await db.query<{ org_id: string }>('select org_id from workshop_puzzles where id = $1', [id])).rows[0].org_id;
    await db.query('delete from org_members where organiser_id = $1', [gemmaId]);
    expect((await call('GET', '/organiser/workshop', gemma)).json.puzzles).toEqual([]);
    // As a member of Olive's organisation, she sees it, but still can't change it.
    await db.query("insert into org_members (org_id, organiser_id, role) values ($1, $2, 'member')", [oliveOrg, gemmaId]);
    const seen = await call('GET', '/organiser/workshop', gemma);
    expect(seen.json.puzzles.map((x: { id: string; mine: boolean; ownerName: string }) => [x.id, x.mine, x.ownerName])).toEqual([[id, false, 'Olive']]);
    expect((await call('PUT', `/organiser/workshop/${id}`, gemma, { puzzle: scytale })).status).toBe(403);
    expect((await call('DELETE', `/organiser/workshop/${id}`, gemma)).status).toBe(403);
    // Stan shares no game with Olive, but they're both in the default organisation: he sees it, and can't change it.
    expect((await call('GET', '/organiser/workshop', stranger)).json.puzzles.map((x: { id: string }) => x.id)).toEqual([id]);
    expect((await call('DELETE', `/organiser/workshop/${id}`, stranger)).status).toBe(403);
  });

  it('stores pictures for you, not a game, and serves them to you', async () => {
    const r = await call('POST', '/organiser/workshop/media', olive, { type: 'image/png', data: PNG });
    expect(r.status).toBe(201);
    const pic = await app.request(r.json.url, { headers: { cookie: olive } });
    expect((await app.request(r.json.url)).status).toBe(404); // a Workshop picture: organisers only
    expect(pic.status).toBe(200);
    expect(pic.headers.get('content-type')).toBe('image/png');
    const row = (await db.query<{ game_id: string | null; owner_id: string | null }>('select game_id, owner_id from media where id = $1', [r.json.url.split('/').pop()])).rows[0];
    expect(row.game_id).toBeNull();
    expect(row.owner_id).toBeTruthy();
  });

  it('removes it', async () => {
    expect((await call('DELETE', `/organiser/workshop/${id}`, olive)).status).toBe(200);
    expect((await call('GET', '/organiser/workshop', olive)).json.puzzles).toEqual([]);
  });

  it('needs signing in', async () => {
    expect((await call('GET', '/organiser/workshop', '')).status).toBe(401);
  });
});
