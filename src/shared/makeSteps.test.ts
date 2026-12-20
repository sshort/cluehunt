import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { filesFor, makeFingerprint, makeSteps } from './makeSteps';
import { cutChoices } from './cutMethod';
import { puzzleFiles, puzzleVariants, type MadePuzzle } from './puzzles';
import type { Hunt } from './types';

const xmas = () => JSON.parse(readFileSync('test/fixtures/christmas-table-example.hunt.json', 'utf8')).hunt as Hunt;
const byKind = (h: Hunt, kind: string) => h.puzzles!.find((p) => p.kind === kind && p.stopId)!;

describe('making a puzzle, step by step', () => {
  it('gives every file of every kind to a step', () => {
    for (const file of readdirSync('hunts').filter((f) => f.endsWith('.hunt.json')).map((f) => `hunts/${f}`)) {
      const h = JSON.parse(readFileSync(file, 'utf8')).hunt as Hunt;
      for (const p of h.puzzles ?? []) {
        const files = puzzleFiles(h, {}, p.id);
        const used = makeSteps(p, puzzleVariants(p, h), files).flatMap((s) => s.files);
        expect(files.filter((f) => !used.includes(f)).map((f) => f.fileName), `${file}: ${p.name}`).toEqual([]);
      }
    }
  });

  it('gives every file of every kind a step, with each option', () => {
    const made: MadePuzzle[] = [
      { id: 'a', kind: 'gridMask', name: 'Grid', stopId: 'present', rows: 6, cols: 6, sizeMm: 100, answer: '', seed: 's' },
      { id: 'b', kind: 'gridMask', name: 'Shared', stopId: 'present', rows: 6, cols: 6, sizeMm: 100, answer: '', seed: 's', shareGrids: true } as MadePuzzle,
      { id: 'c', kind: 'jigsaw', name: 'Jig', stopId: 'present', rows: 4, cols: 5, widthMm: 160, heightMm: 120, answer: '', answerOnPicture: true, guideLines: true, seed: 's' },
      { id: 'd', kind: 'tangram', name: 'Tan', stopId: 'present', face: 'qr', sizeMm: 120, answer: '', answerOnPicture: true, guideLines: false, seed: 's' },
      { id: 'e', kind: 'tangram', name: 'Pic', stopId: 'present', face: 'picture', sizeMm: 120, answer: '', answerOnPicture: true, guideLines: true, seed: 's' },
      { id: 'f', kind: 'scytale', name: 'Scy', stopId: 'present', diameterMm: 8, object: 'a pencil', answer: '', seed: 's' },
      { id: 'g', kind: 'cipherWheel', name: 'Wheel', stopId: 'present', sizeMm: 140, answer: '', seed: 's' },
      { id: 'h', kind: 'acrostic', name: 'Acro', stopId: 'present', answer: '', seed: 's', decoys: 'TABLE', words: { '': 'Tiger: Striped big cat\nRiver: Runs\nEagle: Bird\nEgg: Laid' } },
    ] as MadePuzzle[];
    const every = made.flatMap((p) => cutChoices(p).length ? cutChoices(p).map((c) => ({ ...p, cutBy: c.key }) as MadePuzzle) : [p]);
    for (const p of every) {
      const h = { ...xmas(), puzzles: [p] };
      const files = puzzleFiles(h, {}, p.id);
      expect(files.length, p.name).toBeGreaterThan(0);
      const used = makeSteps(p, puzzleVariants(p, h), files).flatMap((x) => x.files);
      expect(files.filter((f) => !used.includes(f)).map((f) => f.fileName), p.name).toEqual([]);
      const steps = makeSteps(p, puzzleVariants(p, h), files);
      expect(steps.filter((x) => !x.use).map((x) => x.id), `${p.name}: steps with no Use`).toEqual([]);
      const printing = steps.filter((x) => /^print/i.test(x.title)).map((x) => x.use);
      expect(printing.every((u) => /printer/.test(u!)), `${p.name}: ${printing}`).toBe(true);
    }
  });

  it('says on the acrostic which print is the clues and which the words', () => {
    const h = xmas();
    const p = { id: 'h', kind: 'acrostic', name: 'Acro', stopId: 'present', answer: '', seed: 's', words: { '': 'Tiger: Striped big cat' } } as MadePuzzle;
    const steps = makeSteps(p, puzzleVariants(p, { ...h, puzzles: [p] }), []);
    expect(steps.find((x) => x.id === 'board')!.text).toMatch(/^The board is the clues/);
    expect(steps.find((x) => x.id === 'strips')!.text).toMatch(/^The strips are the words/);
  });

  it('walks a jigsaw from sticker to bag, testing it with the camera at a Sight checkpoint', () => {
    const h = xmas();
    const p = byKind(h, 'jigsaw');
    const vs = puzzleVariants(p, h);
    const steps = makeSteps(p, vs, puzzleFiles(h, {}, p.id), true);
    expect(steps.map((s) => s.id)).toEqual(['picture', 'stick', 'cut', 'check', 'pack']);
    expect(steps[0].material?.item).toBe('Jigsaw picture sticker');
    expect(steps[3].check).toBe('sight');
  });

  it('gives one team its own files, and the shared ones', () => {
    const h = xmas();
    const p = byKind(h, 'parcel');
    const vs = puzzleVariants(p, h);
    const mine = filesFor(puzzleFiles(h, {}, p.id), vs[0]);
    expect(mine.map((f) => f.fileName?.replace(/^.*-(\w+)\.(svg|png)$/, '$1'))).toEqual(['wrapper', 'symbols', 'letters', 'stripe', 'dot', 'snowflake', 'stars', 'tartan', 'holly']);
  });

  it('says what each parcel step is made with, and on what', () => {
    const h = xmas();
    const p = byKind(h, 'parcel');
    const vs = puzzleVariants(p, h);
    const steps = makeSteps(p, vs, puzzleFiles(h, {}, p.id));
    expect(steps.map((s) => s.use?.split(' ')[0])).toEqual(['Inkjet', 'Cricut', 'Inkjet', 'Inkjet', 'By', 'By', 'By']);
    expect(steps.slice(0, 5).map((s) => s.material?.item)).toEqual(['Parcel wrapper', 'Parcel wrapper', 'Parcel insert cards', 'Parcel insert cards', 'Adhesive']);
    expect(steps[0].files.map((f) => f.fileName)).toHaveLength(6);
  });

  it('unticks when the puzzle changes, not its name', () => {
    const h = xmas();
    const p = byKind(h, 'jigsaw');
    const vs = puzzleVariants(p, h);
    const before = makeFingerprint(p, vs, vs[0]);
    expect(makeFingerprint({ ...p, name: 'Other' } as MadePuzzle, vs, vs[0])).toBe(before);
    expect(makeFingerprint({ ...p, rows: p.kind === 'jigsaw' ? p.rows + 1 : 0 } as MadePuzzle, vs, vs[0])).not.toBe(before);
  });
});
