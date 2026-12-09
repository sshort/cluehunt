import { describe, expect, it } from 'vitest';
import { seedHunt } from '../../test/fixtures/sedgeford';
import { clueSetPublishProblem } from './clueSets';
import { parseHuntFile } from './io';
import { gridLayout, maskSvg, puzzleFiles, puzzleVariants, syncPuzzleAnswers, type GridMaskPuzzle } from './puzzles';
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
    for (const v of vs) {
      const { letters, windows } = gridLayout(p, v);
      expect(windows.map(([r, c]) => letters[r][c]).join('')).toBe(v.answer);
      expect(windows).toEqual([...windows].sort((a, b) => a[0] * 10 + a[1] - (b[0] * 10 + b[1])));
      expect((maskSvg(p, v).match(/<rect[^>]+stroke="#e00000"/g) ?? []).length).toBe(v.answer.length + 1); // windows + outline
    }
    // Same seed, same layout; teams differ.
    expect(gridLayout(p, vs[0])).toEqual(gridLayout(p, vs[0]));
    expect(gridLayout(p, vs[0]).windows).not.toEqual(gridLayout(p, { ...vs[0], key: 'other' }).windows);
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
});
