import { describe, expect, it } from 'vitest';
import { sliceformMmFromGsm } from './puzzleSliceform';
import { materialsFor, materialText, partOfFile } from './printMaterials';
import type { MadePuzzle } from './puzzles';
import type { PrintableFile } from './types';

const file = (kind?: string, puzzleId?: string): PrintableFile => ({ label: 'x', path: '/x.svg', ...(kind ? { kind } : {}), ...(puzzleId ? { puzzleId } : {}) });
const jigsaw = (id: string, name: string, materials?: MadePuzzle['materials']): MadePuzzle => ({ id, name, kind: 'jigsaw', stopId: '', answer: '', seed: 's', rows: 4, cols: 5, widthMm: 160, heightMm: 120, answerOnPicture: true, guideLines: false, ...(materials ? { materials } : {}) });

describe('materialsFor', () => {
  it('gives advice for each made puzzle kind as well as the Christmas kit', () => {
    const m = materialsFor([file('Folded present'), file('Sliceform'), file('Jigsaw'), file('Jigsaw'), file('Letter grid & mask')]);
    expect(m.tips.map((t) => t.item)).toEqual(['Parcel wrapper', 'Parcel insert cards', 'Sliceform strips and rails', 'Jigsaw picture sticker', 'Jigsaw backing card', 'Masks', 'Letter grids and team cards']);
    expect(m.cut).toBe(true);
    expect(m.score).toBe(true);
  });

  it('leaves out Cricut advice when nothing is cut', () => {
    const m = materialsFor([file('Scytale'), file('Cipher wheel'), file('QR tangram')]);
    expect(m.tips).toHaveLength(3);
    expect(m.cut).toBe(false);
    expect(m.score).toBe(false);
  });

  it('has nothing to say about uploaded files', () => {
    expect(materialsFor([file('Uploaded'), file()]).tips).toEqual([]);
  });

  it('uses the card an organiser chose for a puzzle, by weight or thickness', () => {
    const tips = materialsFor([file('Jigsaw', 'a')], [jigsaw('a', 'Team Jigsaw', { picture: { gsm: 350, note: 'matte photo card' } })]).tips;
    expect(tips[0]).toEqual({ item: 'Jigsaw picture sticker', advice: 'Matte photo card, 350 gsm.' });
    expect(tips[1].item).toBe('Jigsaw backing card');
    expect(materialText({ mm: 0.5 })).toBe('Card, 0.5 mm thick.');
  });

  it('names each puzzle when two of a kind use different card', () => {
    const tips = materialsFor([file('Jigsaw', 'a'), file('Jigsaw', 'b')], [jigsaw('a', 'Elves jigsaw', { picture: { gsm: 300 } }), jigsaw('b', 'Reindeers jigsaw')]).tips;
    expect(tips.map((t) => t.item)).toEqual(['Elves jigsaw: Jigsaw picture sticker', 'Elves jigsaw: Jigsaw backing card', 'Reindeers jigsaw: Jigsaw picture sticker', 'Reindeers jigsaw: Jigsaw backing card']);
    expect(tips[2].advice).toMatch(/sticker paper/);
  });

  it('gives a sliceform’s advice at its own card thickness', () => {
    const slice = { id: 's', name: 'Dome', kind: 'sliceform', stopId: '', answer: '', seed: 's', widthMm: 160, strips: 6, cardMm: 0.6 } as MadePuzzle;
    expect(materialsFor([file('Sliceform', 's')], [slice]).tips[0].advice).toContain('0.6 mm thick (about 450 gsm)');
    const byWeight = { ...slice, cardMm: sliceformMmFromGsm(300), materials: { pieces: { gsm: 300 } } } as MadePuzzle;
    expect(materialsFor([file('Sliceform', 's')], [byWeight]).tips[0].advice).toMatch(/300 gsm.*0\.4 mm thick \(worked out from its weight\)/);
    expect([sliceformMmFromGsm(100), sliceformMmFromGsm(450), sliceformMmFromGsm(2000)]).toEqual([0.2, 0.6, 1]);
  });

  it('knows which part of a grid puzzle a file is', () => {
    expect(partOfFile('gridMask', 'x-red-mask.svg')).toBe('mask');
    expect(partOfFile('gridMask', 'x-red-grid.svg')).toBe('grid');
    expect(partOfFile('gridMask', 'x-red-card.svg')).toBe('grid');
    expect(partOfFile('cipherWheel', 'x-card.svg')).toBe('discs');
    expect(partOfFile('jigsaw', 'x-red-picture.svg')).toBe('picture');
    expect(partOfFile('jigsaw', 'x-red-pieces.svg')).toBe('backing');
  });
});
