import { describe, expect, it } from 'vitest';
import * as E from './engine';
import { blankDB, blankHunt, freeStopCode, insertStop, isUntouchedBlank, moveStop, nextStopName, refreshRehearsal, refreshSetup, rehearsalFor, setupFor } from './games';
import { parseHuntFile } from './io';
import { sealHunt } from './seal';

describe('isUntouchedBlank', () => {
  it('is the blank game a browser starts with, as stored', () => {
    expect(isUntouchedBlank(JSON.parse(JSON.stringify(blankDB('New hunt'))))).toBe(true);
  });
  it('is not one with any work in it', () => {
    const changed = (fn: (d: ReturnType<typeof blankDB>) => void) => { const d = blankDB('New hunt'); fn(d); return isUntouchedBlank(d); };
    expect(changed((d) => { d.draft.title = 'My hunt'; })).toBe(false);
    expect(changed((d) => { d.draft.stops[0].clue = 'Look up'; })).toBe(false);
    expect(changed((d) => { insertStop(d.draft); })).toBe(false);
    expect(changed((d) => { d.versions.push({ version: 1, publishedAt: 1, hunt: d.draft }); })).toBe(false);
    expect(changed((d) => { d.teams.push({ id: 't', name: 'Reds', code: 'REDS', wave: 1, session: 'live' }); })).toBe(false);
  });
});

describe('quick add', () => {
  it('adds named checkpoints before the finale, with codes nothing else uses', () => {
    const h = blankHunt('Test');
    const finale = h.stops[h.stops.length - 1].id;
    const a = insertStop(h, { name: nextStopName(h), findMe: '' });
    const b = insertStop(h, { name: nextStopName(h), findMe: '' });
    expect(h.stops.map((s) => s.id).slice(-3)).toEqual([a, b, finale]);
    expect(h.stops.slice(-3, -1).map((s) => s.name)).toEqual([`Checkpoint ${h.stops.length - 2}`, `Checkpoint ${h.stops.length - 1}`]);
    expect(new Set(h.stops.map((s) => s.code)).size).toBe(h.stops.length);
  });

  it('skips a name or code already taken', () => {
    const h = blankHunt('Test');
    h.stops[0].name = `Checkpoint ${h.stops.length}`;
    h.stops[0].code = 'CP-01';
    expect(nextStopName(h)).toBe(`Checkpoint ${h.stops.length + 1}`);
    expect(freeStopCode(h)).toBe('CP-02');
  });

  it('keeps the spot photo in hunt files but never sends it to players', () => {
    const h = blankHunt('Test');
    insertStop(h, { spotPhoto: '/api/media/m_00000000-0000-4000-8000-000000000000' });
    const r = parseHuntFile(JSON.stringify({ hunt: h }), blankHunt(''));
    if (!r.ok) throw new Error('parse failed');
    expect(r.hunt.stops.some((s) => s.spotPhoto)).toBe(true);
    const sealed = sealHunt(h, 'g', E.combination(h));
    expect(JSON.stringify(sealed)).not.toContain('spotPhoto');
  });
});

describe('reordering checkpoints', () => {
  const names = (h: ReturnType<typeof blankHunt>) => h.stops.map((s) => s.name);
  const hunt = () => {
    const h = blankHunt('Test');
    h.stops = h.stops.slice(-1); // just the finale
    for (const n of ['A', 'B', 'C']) insertStop(h, { name: n });
    h.stops[h.stops.length - 1].name = 'Finale';
    return h;
  };
  it('moves a checkpoint up or down', () => {
    const h = hunt();
    expect(moveStop(h, 2, 0)).toBe(true);
    expect(names(h)).toEqual(['C', 'A', 'B', 'Finale']);
    expect(moveStop(h, 0, 1)).toBe(true);
    expect(names(h)).toEqual(['A', 'C', 'B', 'Finale']);
  });
  it('keeps the finale last', () => {
    const h = hunt();
    expect(moveStop(h, 3, 0)).toBe(false);
    expect(moveStop(h, 0, 3)).toBe(true); // to the end: just before the finale
    expect(names(h)).toEqual(['B', 'C', 'A', 'Finale']);
    expect(moveStop(h, 1, 1)).toBe(false);
  });
});

describe('setup list follows the published hunt', () => {
  it('adds checkpoints added after the game was made, keeps what was placed, and adds each team’s own photo', () => {
    const h = blankHunt('Test');
    const setup = setupFor(h);
    const rehearsal = rehearsalFor(h);
    expect(setup).toHaveLength(2);
    // The crew placed the first one, then the Builder added three checkpoints.
    setup[0] = { ...setup[0], status: 'Placed', placedAt: 1 };
    rehearsal[0] = { ...rehearsal[0], status: 'pass', at: 2 };
    for (let i = 0; i < 3; i++) insertStop(h, { name: nextStopName(h), findMe: 'by the door' });
    const photo = h.stops[1];
    photo.type = 'Photo';
    photo.photo = { target: 'data:image/png;base64,AAA', decoys: [] } as never;
    h.features = { ...h.features, teams: true, photo: true };
    h.clueSets = [{ id: 'red', name: 'Red', overrides: { [photo.id]: { photo: { target: 'data:image/png;base64,BBB', decoys: [] } as never } } }, { id: 'blue', name: 'Blue', overrides: {} }];
    const next = refreshSetup(setup, h);
    expect(next.map((i) => i.stopId)).toEqual([h.stops[0].id, photo.id, photo.id, h.stops[2].id, h.stops[3].id, h.stops[4].id]);
    expect(next[0]).toMatchObject({ status: 'Placed', placedAt: 1 });
    expect(next[2]).toMatchObject({ id: `si_${photo.id}__red`, item: 'Framed photo for Red' });
    const checks = refreshRehearsal(rehearsal, h);
    expect(checks[0]).toMatchObject({ status: 'pass', at: 2 });
    expect(checks.some((c) => c.id === `r_${photo.id}_photo__red` && c.label.startsWith('Red’s photo'))).toBe(true);
    // Every team has its own photo and there's no default: only the teams' photos are placed.
    h.clueSets[1].overrides[photo.id] = { photo: { target: 'data:image/png;base64,CCC', decoys: [] } as never };
    delete photo.photo;
    expect(refreshSetup(next, h).filter((i) => i.stopId === photo.id).map((i) => i.item)).toEqual(['Framed photo for Red', 'Framed photo for Blue']);
    // A removed checkpoint's item goes, unless it was placed (it still has to be packed up).
    const gone = h.stops.splice(2, 1)[0];
    expect(refreshSetup(next, h).some((i) => i.stopId === gone.id)).toBe(false);
    h.stops.splice(0, 1);
    expect(refreshSetup(next, h)).toContainEqual(expect.objectContaining({ id: setup[0].id, status: 'Placed' }));
  });
});
