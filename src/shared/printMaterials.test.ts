import { describe, expect, it } from 'vitest';
import { materialsFor } from './printMaterials';
import type { PrintableFile } from './types';

const file = (kind?: string): PrintableFile => ({ label: 'x', path: '/x.svg', ...(kind ? { kind } : {}) });

describe('materialsFor', () => {
  it('gives advice for each made puzzle kind as well as the Christmas kit', () => {
    const m = materialsFor([file('Folded present'), file('Sliceform'), file('Jigsaw'), file('Jigsaw'), file('Letter grid & mask')]);
    expect(m.tips.map((t) => t.item)).toEqual(['Parcel net', 'Parcel inserts', 'Sliceform strips and rails', 'Jigsaw picture', 'Masks', 'Letter grids and team cards']);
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
});
