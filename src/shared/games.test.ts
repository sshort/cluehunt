import { describe, expect, it } from 'vitest';
import * as E from './engine';
import { blankHunt, freeStopCode, insertStop, moveStop, nextStopName } from './games';
import { parseHuntFile } from './io';
import { sealHunt } from './seal';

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
