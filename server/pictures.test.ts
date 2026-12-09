// Pictures carried inside hunts (data URLs) are stored as the game's uploads: on create, on every
// draft save, and by the migrate step for games made before that.
import { beforeAll, describe, expect, it } from 'vitest';
import { blankHunt } from '../src/shared/games';
import type { Hunt } from '../src/shared/types';
import { addOrganiser } from './auth';
import type { Db } from './db';
import { createGame, moveInlinePictures, publish, saveDraft } from './games';
import { testDb } from './testdb';

// A real 1×1 PNG, so the server's type check (sniffing the bytes) accepts it.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const INLINE = `data:image/png;base64,${PNG}`;

let db: Db;
let owner: string;
beforeAll(async () => {
  db = await testDb();
  owner = (await addOrganiser(db, 'pics@example.com', 'Pic Owner', 'correct horse battery')).id;
});

const withPictures = (title: string): Hunt => {
  const h = blankHunt(title);
  h.sitePlan = INLINE;
  h.stops[0].spotPhoto = INLINE; // the same picture twice: stored once
  return h;
};
const draftOf = async (id: string) => (await db.query<{ hunt: Hunt; saved_at: string }>('select hunt, saved_at from hunt_drafts where game_id = $1', [id])).rows[0];
const uploads = async (id: string) => Number((await db.query<{ n: string }>('select count(*) as n from media where game_id = $1', [id])).rows[0].n);

describe('pictures inside hunts', () => {
  it('a game made from a hunt with inline pictures stores them as uploads', async () => {
    const g = await db.tx((q) => createGame(q, owner, { title: 'From a file', slug: 'pics-create', hunt: withPictures('From a file') }));
    const d = await draftOf(g.id);
    expect(d.hunt.sitePlan).toMatch(/^\/api\/media\/m_/);
    expect(d.hunt.stops[0].spotPhoto).toBe(d.hunt.sitePlan);
    expect(JSON.stringify(d.hunt)).not.toContain('data:image/');
    expect(await uploads(g.id)).toBe(1);
  });

  it('a draft saved with an inline picture stores it and says so', async () => {
    const g = await db.tx((q) => createGame(q, owner, { title: 'Saved', slug: 'pics-save' }));
    const plain = await db.tx((q) => saveDraft(q, g, owner, blankHunt('Saved')));
    expect(plain.picturesStored).toBeUndefined();
    const r = await db.tx((q) => saveDraft(q, g, owner, withPictures('Saved')));
    expect(r.picturesStored).toBe(1);
    expect((await draftOf(g.id)).hunt.sitePlan).toMatch(/^\/api\/media\/m_/);
  });

  it('the migrate step moves pictures out of older drafts and published versions, once', async () => {
    const g = await db.tx((q) => createGame(q, owner, { title: 'Old game', slug: 'pics-old' }));
    // As an older server stored it: the picture inside the draft, then published.
    await db.query('update hunt_drafts set hunt = $2 where game_id = $1', [g.id, JSON.stringify(withPictures('Old game'))]);
    await db.tx((q) => publish(q, g, owner));
    const before = await draftOf(g.id);
    expect(JSON.stringify(before.hunt)).toContain('data:image/');

    expect(await moveInlinePictures(db)).toBeGreaterThan(0);
    const after = await draftOf(g.id);
    expect(JSON.stringify(after.hunt)).not.toContain('data:image/');
    expect(new Date(after.saved_at).getTime()).toBeGreaterThanOrEqual(new Date(before.saved_at).getTime()); // browsers fetch the slimmer draft
    const v = (await db.query<{ hunt: Hunt }>('select hunt from hunt_versions where game_id = $1', [g.id])).rows[0];
    expect(JSON.stringify(v.hunt)).not.toContain('data:image/');
    expect(v.hunt.sitePlan).toMatch(/^\/api\/media\/m_/);
    expect(await moveInlinePictures(db)).toBe(0); // nothing left to do
  });

  it('leaves a picture it can’t store (not really a picture) in place', async () => {
    const g = await db.tx((q) => createGame(q, owner, { title: 'Odd', slug: 'pics-odd' }));
    const h = blankHunt('Odd');
    h.sitePlan = 'data:image/png;base64,AAAA';
    await db.tx((q) => saveDraft(q, g, owner, h));
    expect((await draftOf(g.id)).hunt.sitePlan).toBe('data:image/png;base64,AAAA');
  });
});
