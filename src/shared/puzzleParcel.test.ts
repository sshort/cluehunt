import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanPuzzle } from './io';
import { PARCEL_PATTERNS, PARCEL_PATTERN_MM, PARCEL_SYMBOLS, PARCEL_WINDOWS, parcelFiles, parcelPatternSvg, parcelLetters, parcelProblem, parcelRead, parcelSymbol, parcelWrapperSvg, type ParcelPuzzle } from './puzzleParcel';
import type { PuzzleVariant } from './puzzleKit';

const p: ParcelPuzzle = { id: 'pz1', kind: 'parcel', name: 'Parcel', stopId: 'present', answer: '', seed: 'seed-1', decoys: 'STOCKING, SNOWBALL' };
const v = (key: string, answer: string): PuzzleVariant => ({ key, name: key || 'Default', answer });
const two = [v('elves', 'ENVELOPE'), v('reindeers', 'ENVELOPE')];

describe('folded parcel', () => {
  it('gives each team its own symbol, in order', () => {
    expect(two.map((x) => parcelSymbol(two, x).key)).toEqual(['holly', 'bell']);
  });

  it('spells each team’s answer under its own symbol, and other words under the rest', () => {
    for (const team of [...two, v('x', 'ROBIN'), v('y', 'CAT')]) {
      const vs = team.key === 'x' || team.key === 'y' ? [team] : two;
      const mine = parcelSymbol(vs, team).key;
      const reads = PARCEL_SYMBOLS.map((s) => parcelRead(p, vs, team, s.key));
      expect(reads[PARCEL_SYMBOLS.findIndex((s) => s.key === mine)]).toBe(team.answer);
      // The others: real words of the same length, never an answer, all different.
      const others = PARCEL_SYMBOLS.filter((s) => s.key !== mine).map((s) => parcelRead(p, vs, team, s.key));
      expect(others.every((w) => w.length === team.answer.length && w !== team.answer && !w.includes('?'))).toBe(true);
      expect(new Set(others).size).toBe(3);
    }
    // The organiser's decoys come first.
    expect(PARCEL_SYMBOLS.map((s) => parcelRead(p, two, two[0], s.key)).slice(1, 3)).toEqual(['STOCKING', 'SNOWBALL']);
  });

  it('reads the windows from the back: the letter side’s places mirror the wrapper’s windows', () => {
    // The wrapper's windows, across from the tick on its front.
    const svg = parcelWrapperSvg(p, 8);
    const windows = [...svg.matchAll(/M([\d.]+) ([\d.]+)H([\d.]+)V/g)].filter(([, x, , r]) => +r - +x === 12).map(([, x, y]) => [+x + 6 - 75, +y + 6 - 100]);
    expect(windows).toEqual(PARCEL_WINDOWS.map((w) => [w.dx, w.y + 0]));
    // Holly (x 10 on the symbol side) is at 50 on the letter side; a window right of the tick shows letters left of it.
    const letters = parcelLetters(p, two, two[0]);
    expect(letters.find((l) => l.y === 20 && l.text === 'EN')?.x).toBe(50 - 3);
    expect(letters.find((l) => l.y === 40 && l.text === 'VE')?.x).toBe(50 + 5);
  });

  it('matches the Christmas kit’s corrected wrapper', () => {
    const kit = readFileSync('public/printables/christmas-present/christmas-present-net.svg', 'utf8');
    const centres = (svg: string) => [...svg.matchAll(/M([\d.]+) ([\d.]+)H([\d.]+)V/g)].filter(([, x, , r]) => +r - +x === 12).map(([, x, y]) => [+x + 6, +y + 6]);
    expect(centres(parcelWrapperSvg(p, 8))).toEqual(centres(kit));
  });

  it('wants 3–8 letters, at most four teams, and one wrapper for all', () => {
    expect(parcelProblem(p, two)).toBeNull();
    expect(parcelProblem(p, [v('a', 'AB')])).toMatch(/3–8 letters/);
    expect(parcelProblem(p, ['a', 'b', 'c', 'd', 'e'].map((k) => v(k, 'ROBIN')))).toMatch(/at most 4 teams/);
    expect(parcelProblem(p, [v('a', 'ROBIN'), v('b', 'ENVELOPE')])).toMatch(/same number of windows/);
    expect(parcelProblem(p, [v('a', 'ROBIN'), v('b', 'ROBINS')])).toBeNull();
  });

  it('makes a wrapper and a symbol side for everyone, and a letter side per team', () => {
    const files = parcelFiles(p, two, { where: 'Checkpoint 7 · Wrap the Last Present', checkpointId: 'present' });
    expect(files.map((f) => f.fileName)).toEqual(['parcel-wrapper.svg', 'parcel-symbols.png', 'parcel-elves-letters.png', 'parcel-reindeers-letters.png', ...PARCEL_PATTERNS.map((x) => `parcel-pattern-${x.key}.svg`)]);
    expect(files[2].label).toMatch(/letter side \(holly\)/);
  });

  it('offers wrapping patterns to print on the wrapper card, for every team, with a Print button', () => {
    const files = parcelFiles(p, two, { where: 'Checkpoint 7 · Wrap the Last Present', checkpointId: 'present' }).filter((f) => /-pattern-/.test(f.fileName!));
    expect(files).toHaveLength(PARCEL_PATTERNS.length);
    for (const f of files) {
      expect(f.teamPack).toBeUndefined();
      // Downloads gives a file a Print button unless it reads as a cut file.
      expect(`${f.label} ${f.description}`).not.toMatch(/cricut|cut file/i);
    }
  });

  it('draws each pattern edge to edge, big enough for the wrapper in the middle of the sheet either way up', () => {
    const { w, h } = PARCEL_PATTERN_MM;
    // The Print button prints at 10 mm from the paper's top-left corner; turned over onto the mat, that edge
    // swaps sides. The wrapper sits in the middle of the A4 sheet: (30, 36) to (180, 261).
    for (const [x0, y0] of [[10, 10], [210 - 10 - w, 297 - 10 - h], [210 - 10 - w, 10], [10, 297 - 10 - h]]) {
      expect(x0 <= 30 && x0 + w >= 180 && y0 <= 36 && y0 + h >= 261, `${x0},${y0}`).toBe(true);
    }
    expect(w <= 190 && h <= 277).toBe(true);
    for (const pat of PARCEL_PATTERNS) {
      const svg = parcelPatternSvg(pat.key);
      expect(svg).toContain(`width="${w}mm" height="${h}mm"`);
      expect(svg).toContain(`fill="url(#wrap-${pat.key})"`);
      expect(svg).not.toMatch(/NaN|undefined/);
    }
  });

  it('keeps its decoys through a hunt file', () => {
    expect(cleanPuzzle({ ...p, decoys: 'stocking, snow-ball <b>' }, new Set(['present']), new Set())).toMatchObject({ kind: 'parcel', decoys: 'STOCKING, SNOW BALL  B' });
  });
});
