import { describe, expect, it } from 'vitest';
import { seedHunt } from '../../test/fixtures/sedgeford';
import { clueSetPublishProblem } from './clueSets';
import { parseHuntFile } from './io';
import { gridKits, maskReads, maskReadsTurned, maskTurns, maskSvg, puzzleFiles, puzzleProblem, puzzleVariants, syncPuzzleAnswers, type GridMaskPuzzle } from './puzzles';
import { jigsawCuts, jigsawCutSvg, jigsawPrintSvg, type JigsawPuzzle } from './puzzleJigsaw';
import { wheelDecode, wheelLayout, type CipherWheelPuzzle } from './puzzleWheel';
import { sealHunt } from './seal';
import type { Hunt } from './types';

const hunt = (): Hunt => {
  const h = seedHunt();
  h.clueSets = [{ id: 'elves', name: 'Elves', symbol: '🧝', overrides: {} }, { id: 'deer', name: 'Reindeers', overrides: {} }];
  h.puzzles = [{ id: 'pz1', kind: 'gridMask', name: 'Carol grid', stopId: h.stops[1].id, rows: 6, cols: 6, sizeMm: 100, answer: 'Tinsel!', teamAnswers: { deer: 'sleigh' }, seed: 'abc' }];
  return h;
};

describe('Letter grid and mask puzzles', () => {
  it('makes one variant per Builder team, each answer read from its windows in order', () => {
    const h = hunt();
    const p = h.puzzles![0] as GridMaskPuzzle;
    const vs = puzzleVariants(p, h);
    expect(vs.map((v) => [v.name, v.answer])).toEqual([['Elves', 'TINSEL'], ['Reindeers', 'SLEIGH']]);
    const kits = gridKits(p, vs);
    for (const kit of kits) {
      expect(maskReads(kit, kit)).toBe(kit.v.answer);
      expect(kit.windows).toEqual([...kit.windows].sort((a, b) => a[0] * 10 + a[1] - (b[0] * 10 + b[1])));
      expect((maskSvg(p, kit).match(/<rect[^>]+stroke="#e00000"/g) ?? []).length).toBe(kit.v.answer.length + 1); // windows + outline
    }
    // Same seed, same layout; teams differ.
    expect(gridKits(p, vs)).toEqual(kits);
    expect(kits[0].windows).not.toEqual(kits[1].windows);
  });
  it('adds a default variant when a table plays the default clues, and packs files by team', () => {
    const h = hunt();
    h.joinCodes = [{ label: 'Table 1', code: 'TABL-ABCDEFGH' }];
    expect(puzzleVariants(h.puzzles![0], h).map((v) => v.name)).toEqual(['Default clues', 'Elves', 'Reindeers']);
    const files = puzzleFiles(h);
    expect(files).toHaveLength(6);
    expect(files.filter((f) => f.teamPack === 'Reindeers').map((f) => f.fileName)).toEqual(['carol-grid-reindeers-grid.svg', 'carol-grid-reindeers-mask.svg']);
  });
  it('writes the answers into the checkpoint and the teams’ versions', () => {
    const h = syncPuzzleAnswers(hunt());
    const stop = h.stops[1];
    expect(stop.answer).toMatchObject({ value: 'tinsel', match: 'exact' });
    expect(h.clueSets![1].overrides[stop.id].answer).toMatchObject({ value: 'sleigh' });
    expect(h.clueSets![0].overrides[stop.id]).toBeUndefined();
    delete h.puzzles![0].teamAnswers;
    syncPuzzleAnswers(h);
    expect(h.clueSets![1].overrides[stop.id]).toBeUndefined();
  });
  it('blocks publishing an unfinished puzzle, and survives a hunt file', () => {
    const h = hunt();
    h.puzzles![0].answer = '';
    expect(clueSetPublishProblem(h)).toMatch(/Elves/);
    h.puzzles![0].answer = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    expect(clueSetPublishProblem(h)).toMatch(/bigger grid/);
    const parsed = parseHuntFile(JSON.stringify({ hunt: { ...hunt(), puzzles: [{ ...hunt().puzzles![0], rows: 99, teamAnswers: { deer: 'sleigh', ghost: 'x' } }, { kind: 'nope' }] } }), seedHunt());
    expect(parsed.ok && parsed.hunt.puzzles).toEqual([{ ...hunt().puzzles![0], rows: 12, teamAnswers: { deer: 'sleigh' } }]);
  });
  it('shared grids: every mask reads its answer on its own grid and a decoy word on the others (the Carol Code)', () => {
    const h = seedHunt();
    const p: GridMaskPuzzle = { id: 'pz', kind: 'gridMask', name: 'Carol Code', stopId: h.stops[0].id, rows: 4, cols: 4, sizeMm: 100, answer: 'star', seed: 's1', shareGrids: true, decoys: 'bell, noel, snow' };
    h.puzzles = [p];
    const vs = puzzleVariants(p, h);
    expect(vs.map((v) => v.name)).toEqual(['Kit A', 'Kit B', 'Kit C', 'Kit D']);
    const kits = gridKits(p, vs);
    const cells = kits.flatMap((k) => k.windows.map(([r, c]) => r * 4 + c));
    expect(new Set(cells).size).toBe(16); // disjoint windows, every square used
    for (const mask of kits) {
      const reads = kits.map((g) => maskReads(mask, g));
      expect(reads[kits.indexOf(mask)]).toBe('STAR');
      expect([...reads].sort()).toEqual(['BELL', 'NOEL', 'SNOW', 'STAR']);
    }
    expect(puzzleProblem(p, h)).toBeNull();
    expect(puzzleProblem({ ...p, kits: 6 }, h)).toMatch(/24 squares/);
    const files = puzzleFiles(h);
    expect(files.filter((f) => /grid/.test(f.fileName!))).toHaveLength(4);
    expect(files.filter((f) => /card/.test(f.fileName!))).toHaveLength(4);
  });
  it('jigsaw: pieces differ per team, the answer is printed across the picture, and it needs a picture', () => {
    const h = hunt();
    const j: JigsawPuzzle = { id: 'j', kind: 'jigsaw', name: 'Reindeer jigsaw', stopId: h.stops[2].id, rows: 3, cols: 4, widthMm: 160, heightMm: 120, answer: 'antler', answerOnPicture: true, guideLines: false, seed: 'q' };
    h.puzzles = [j];
    expect(puzzleProblem(j, h)).toMatch(/picture/);
    j.picture = 'data:image/png;base64,AAAA';
    expect(puzzleProblem(j, h)).toBeNull();
    const [a, b] = puzzleVariants(j, h);
    expect(jigsawCuts(j, a)).toHaveLength(2 + 3); // inner row and column lines
    expect(jigsawCuts(j, a)).not.toEqual(jigsawCuts(j, b));
    expect(jigsawPrintSvg(j, a)).toContain('>ANTLER<');
    expect(jigsawCutSvg(j, a)).toContain('width="160mm"');
    expect(puzzleFiles(h).map((f) => f.teamPack)).toEqual(['Elves', 'Elves', 'Reindeers', 'Reindeers']);
  });
  it('cipher wheel: each team’s card decodes to its answer with its own wheel, and not with another’s', () => {
    const h = hunt();
    const w: CipherWheelPuzzle = { id: 'w', kind: 'cipherWheel', name: 'Wheel', stopId: h.stops[2].id, sizeMm: 140, answer: 'mistletoe', teamAnswers: { deer: 'sleigh' }, seed: 'z' };
    h.puzzles = [w];
    const [elves, deer] = puzzleVariants(w, h).map((v) => ({ v, l: wheelLayout(w, v) }));
    expect(wheelDecode(elves.l, elves.l.code)).toBe('MISTLETOE');
    expect(wheelDecode(deer.l, deer.l.code)).toBe('SLEIGH');
    expect(wheelDecode(deer.l, elves.l.code)).not.toBe('MISTLETOE');
    expect([...elves.l.inner].sort().join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    expect(puzzleProblem({ ...w, answer: 'abcdefghijklmnopqrstuvwxyz' }, h)).toMatch(/too long/);
    expect(puzzleFiles(h)).toHaveLength(5); // wheel + card per team, one shared cut file
  });
  it('keeps puzzles, answers and all, off players’ phones', () => {
    expect(sealHunt(syncPuzzleAnswers(hunt()), 'salt', '').puzzles).toBeUndefined();
  });
  it('hidden orientation: the mask spells the answer only the right way round, of eight', () => {
    const turns = maskTurns(4);
    expect(turns).toHaveLength(8);
    const cells = turns.map((t) => JSON.stringify(t.to([0, 1])));
    expect(new Set(cells).size).toBe(8); // eight different placements
    const h = hunt();
    const p: GridMaskPuzzle = { ...(h.puzzles![0] as GridMaskPuzzle), hideOrientation: true };
    h.puzzles = [p];
    for (const kit of gridKits(p, puzzleVariants(p, h))) {
      expect(maskReads(kit, kit)).toBe(kit.v.answer);
      for (const t of maskTurns(p.rows).slice(1)) {
        expect(['TINSEL', 'SLEIGH']).not.toContain(maskReadsTurned(kit, kit, t.to));
        const own = new Set(kit.windows.map(([r, c]) => `${r},${c}`));
        expect(kit.windows.map(t.to).every(([r, c]) => own.has(`${r},${c}`))).toBe(false); // not symmetric
      }
    }
    expect(puzzleProblem(p, h)).toBeNull();
    expect(puzzleProblem({ ...p, cols: 7 }, h)).toMatch(/square/);
    expect(maskSvg(p, gridKits(p, puzzleVariants(p, h))[0])).not.toMatch(/<path|<text/); // no triangle, no label
  });
  it('hidden orientation with shared grids: no wrong way round, on any grid, reads a word', () => {
    const h = seedHunt();
    const base: GridMaskPuzzle = { id: 'pz', kind: 'gridMask', name: 'Carol Code', stopId: h.stops[0].id, rows: 4, cols: 4, sizeMm: 100, answer: 'star', seed: 's1', shareGrids: true, decoys: 'bell, noel, snow' };
    const p = { ...base, hideOrientation: true };
    h.puzzles = [p];
    const kits = gridKits(p, puzzleVariants(p, h));
    const words = ['STAR', 'BELL', 'NOEL', 'SNOW'];
    for (const m of kits) {
      expect([...kits.map((g) => maskReads(m, g))].sort()).toEqual([...words].sort());
      for (const g of kits) for (const t of maskTurns(4).slice(1)) expect(words).not.toContain(maskReadsTurned(m, g, t.to));
    }
    expect(puzzleProblem(p, h)).toBeNull();
    // Turning it off keeps the layout people may already have printed.
    expect(gridKits(base, puzzleVariants(base, h))[0].letters).toEqual(gridKits({ ...base }, puzzleVariants(base, h))[0].letters);
  });
});
