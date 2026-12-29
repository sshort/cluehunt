import { describe, expect, it } from 'vitest';
import { seedHunt } from '../../test/fixtures/sedgeford';
import { clueSetPublishProblem } from './clueSets';
import { parseHuntFile } from './io';
import { gridKits, maskReads, maskReadsTurned, maskTurns, maskSvg, liftPuzzleTeams, puzzleFiles, puzzleProblem, puzzlesWithoutFiles, puzzleVariants, type GridMaskPuzzle } from './puzzles';
import { jigsawCuts, jigsawCutSvg, jigsawPrintSvg, type JigsawPuzzle } from './puzzleJigsaw';
import { SCYTALE_OBJECTS, scytaleCutSvg, scytaleGeometry, scytaleLetters, scytalePieces, scytaleRead, type ScytalePuzzle } from './puzzleScytale';
import { SLICEFORM_FRAME, SLICEFORM_FRAME_Z, SLICEFORM_SHEET_MM, sliceformFramePath, sliceformFrameSvg, sliceformCutSvg, sliceformGeometry, sliceformHoles, sliceformLayout, sliceformMaxLetters, sliceformNotches, sliceformRailPath, sliceformRead, sliceformShadow, sliceformSheetCount, sliceformTop, type SliceformPuzzle } from './puzzleSliceform';
import { TANGRAM_PIECES, tangramCutSvg, tangramPrintSvg, tangramQr, type TangramPuzzle } from './puzzleTangram';
import { PRINT_THEN_CUT_MM } from './puzzleJigsaw';
import { ACROSTIC_SLIT_W, acrosticBoardCutSvg, acrosticBoardSvg, acrosticSheetCount, acrosticStripsSvg, acrosticEntries, acrosticRead, acrosticStrips, acrosticStripsCutSvg, type AcrosticPuzzle } from './puzzleAcrostic';
import { wheelDecode, wheelLayout, type CipherWheelPuzzle } from './puzzleWheel';
import { sealHunt } from './seal';
import type { Hunt } from './types';

/** A checkpoint's answer (and a Builder team's own): what its puzzle shows. */
const answer = (value: string) => ({ prompt: 'What word?', value, match: 'exact' as const });
const setWord = (h: Hunt, stopId: string, value: string, key = '') => {
  if (!key) h.stops.find((s) => s.id === stopId)!.answer = answer(value);
  else h.clueSets!.find((s) => s.id === key)!.overrides[stopId] = { answer: answer(value) };
};

const hunt = (): Hunt => {
  const h = seedHunt();
  h.clueSets = [{ id: 'elves', name: 'Elves', symbol: '🧝', overrides: {} }, { id: 'deer', name: 'Reindeers', overrides: {} }];
  h.puzzles = [{ id: 'pz1', kind: 'gridMask', name: 'Carol grid', stopId: h.stops[1].id, rows: 6, cols: 6, sizeMm: 100, answer: 'Tinsel!', seed: 'abc' }];
  setWord(h, h.stops[1].id, 'tinsel');
  setWord(h, h.stops[1].id, 'sleigh', 'deer');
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
  it('an older hunt’s puzzle answers move onto the checkpoint and the teams’ versions', () => {
    const h = seedHunt();
    h.clueSets = [{ id: 'elves', name: 'Elves', overrides: {} }, { id: 'deer', name: 'Reindeers', overrides: {} }];
    h.puzzles = [{ id: 'pz1', kind: 'gridMask', name: 'Carol grid', stopId: h.stops[1].id, rows: 6, cols: 6, sizeMm: 100, answer: 'Tinsel!', teamAnswers: { deer: 'sleigh' }, seed: 'abc' }];
    // Read before moving: the same answers.
    expect(puzzleVariants(h.puzzles[0], h).map((v) => v.answer)).toEqual(['TINSEL', 'SLEIGH']);
    liftPuzzleTeams(h);
    const stop = h.stops[1];
    expect(stop.answer).toMatchObject({ value: 'tinsel', match: 'exact' });
    expect(h.clueSets![1].overrides[stop.id].answer).toMatchObject({ value: 'sleigh' });
    expect(h.clueSets![0].overrides[stop.id]).toBeUndefined();
    expect(h.puzzles[0].teamAnswers).toBeUndefined();
    expect(puzzleVariants(h.puzzles[0], h).map((v) => v.answer)).toEqual(['TINSEL', 'SLEIGH']);
  });
  it('blocks publishing an unfinished puzzle, and survives a hunt file', () => {
    const h = hunt();
    const stopId = h.stops[1].id;
    setWord(h, stopId, '');
    expect(clueSetPublishProblem(h)).toMatch(/Elves has no answer at checkpoint/);
    setWord(h, stopId, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    expect(clueSetPublishProblem(h)).toMatch(/bigger grid/);
    // Not at a checkpoint yet: kept for later, so it doesn't block publishing.
    expect(clueSetPublishProblem({ ...h, puzzles: [{ ...h.puzzles![0], stopId: '' }] })).toBeNull();
    const parsed = parseHuntFile(JSON.stringify({ hunt: { ...hunt(), puzzles: [{ ...hunt().puzzles![0], rows: 99 }, { kind: 'nope' }] } }), seedHunt());
    expect(parsed.ok && parsed.hunt.puzzles).toEqual([{ ...hunt().puzzles![0], rows: 12 }]);
    // An older file's team answers land on the checkpoint.
    const old = parseHuntFile(JSON.stringify({ hunt: { ...hunt(), puzzles: [{ ...hunt().puzzles![0], answer: 'tinsel', teamAnswers: { deer: 'bauble', ghost: 'x' } }] } }), seedHunt());
    expect(old.ok && old.hunt.puzzles![0].teamAnswers).toBeUndefined();
    expect(old.ok && old.hunt.clueSets![1].overrides[h.stops[1].id].answer?.value).toBe('bauble');
  });
  it('shared grids: every mask reads its answer on its own grid and a decoy word on the others (the Carol Code)', () => {
    const h = seedHunt();
    const p: GridMaskPuzzle = { id: 'pz', kind: 'gridMask', name: 'Carol Code', stopId: h.stops[0].id, rows: 4, cols: 4, sizeMm: 100, answer: 'star', seed: 's1', shareGrids: true, decoys: 'bell, noel, snow' };
    h.puzzles = [p];
    setWord(h, p.stopId, 'star');
    liftPuzzleTeams(h);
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
    setWord(h, j.stopId, 'antler');
    liftPuzzleTeams(h);
    expect(puzzleProblem(j, h)).toMatch(/picture/);
    j.picture = 'data:image/png;base64,AAAA';
    expect(puzzleProblem(j, h)).toBeNull();
    const [a, b] = puzzleVariants(j, h);
    expect(jigsawCuts(j, a)).toHaveLength(2 + 3); // inner row and column lines
    expect(jigsawCuts(j, a)).not.toEqual(jigsawCuts(j, b));
    expect(jigsawPrintSvg(j, a)).toContain('>ANTLER<');
    expect(jigsawCutSvg(j, a)).toContain('width="170mm"'); // print, stick, cut: a 5 mm border all round
    expect(jigsawCutSvg({ ...j, cutBy: 'printThenCut' }, a)).toContain('width="160mm"');
    expect(puzzleFiles(h).map((f) => f.teamPack)).toEqual(['Elves', 'Elves', 'Reindeers', 'Reindeers']);
  });
  it('cipher wheel: each team’s card decodes to its answer with its own wheel, and not with another’s', () => {
    const h = hunt();
    const w: CipherWheelPuzzle = { id: 'w', kind: 'cipherWheel', name: 'Wheel', stopId: h.stops[2].id, sizeMm: 140, answer: 'mistletoe', teamAnswers: { deer: 'sleigh' }, seed: 'z' };
    h.puzzles = [w];
    liftPuzzleTeams(h);
    const [elves, deer] = puzzleVariants(w, h).map((v) => ({ v, l: wheelLayout(w, v) }));
    expect(wheelDecode(elves.l, elves.l.code)).toBe('MISTLETOE');
    expect(wheelDecode(deer.l, deer.l.code)).toBe('SLEIGH');
    expect(wheelDecode(deer.l, elves.l.code)).not.toBe('MISTLETOE');
    expect([...elves.l.inner].sort().join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    setWord(h, w.stopId, 'abcdefghijklmnopqrstuvwxyz');
    expect(puzzleProblem(w, h)).toMatch(/too long/);
    setWord(h, w.stopId, 'mistletoe');
    expect(puzzleFiles(h)).toHaveLength(5); // wheel + card per team, one shared cut file
  });
  it('keeps puzzles, answers and all, off players’ phones', () => {
    expect(sealHunt(hunt(), 'salt', '').puzzles).toBeUndefined();
  });
  it('hidden orientation: the mask spells the answer only the right way round, of eight', () => {
    const turns = maskTurns(4);
    expect(turns).toHaveLength(8);
    const cells = turns.map((t) => JSON.stringify(t.to([0, 1])));
    expect(new Set(cells).size).toBe(8); // eight different placements
    const h = hunt();
    const p: GridMaskPuzzle = { ...(h.puzzles![0] as GridMaskPuzzle), hideOrientation: true };
    h.puzzles = [p];
    liftPuzzleTeams(h);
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
    setWord(h, base.stopId, 'star');
    const p = { ...base, hideOrientation: true };
    h.puzzles = [p];
    liftPuzzleTeams(h);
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

  it('QR tangram: seven pieces fill the square, each team’s code carries its answer, files pack by team', () => {
    // Shoelace areas: the pieces cover the 4 × 4 square exactly (16), in the classic proportions.
    const area = (pts: [number, number][]) => Math.abs(pts.reduce((t, [x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return t + x * y2 - x2 * y; }, 0)) / 2;
    expect(TANGRAM_PIECES.map((x) => area(x.pts))).toEqual([4, 4, 2, 1, 1, 2, 2]);
    const h = hunt();
    const p: TangramPuzzle = { id: 'pz2', kind: 'tangram', name: 'Tangram', stopId: h.stops[2].id, face: 'qr', sizeMm: 120, answer: 'manacles', teamAnswers: { deer: 'stocks' }, answerOnPicture: true, guideLines: false, seed: 's' };
    h.puzzles = [p];
    liftPuzzleTeams(h);
    expect(puzzleProblem(p, h)).toBeNull();
    const [elves, deer] = puzzleVariants(p, h);
    expect(tangramPrintSvg(p, elves)).not.toBe(tangramPrintSvg(p, deer));
    expect(tangramQr('MANACLES').size).toBeGreaterThanOrEqual(21);
    expect((tangramCutSvg(p).match(/stroke="#e00000"/g) ?? []).length).toBe(6); // the square and five inner lines
    expect(puzzleFiles(h).filter((f) => f.teamPack === 'Reindeers').map((f) => f.fileName)).toEqual(['tangram-reindeers-qr.svg', 'tangram-reindeers-pieces.svg']);
    // Too small to scan; a picture face needs a picture.
    setWord(h, p.stopId, 'averyveryverylonganswerindeed');
    expect(puzzleProblem({ ...p, sizeMm: 60 }, h)).toMatch(/too fine to scan/);
    setWord(h, p.stopId, 'manacles');
    expect(puzzleProblem({ ...p, face: 'picture' }, h)).toMatch(/add a picture/);
    // It survives a hunt file.
    const back = parseHuntFile(JSON.stringify({ ...h, puzzles: [p] }), seedHunt());
    expect(back.ok && back.hunt.puzzles?.[0]).toMatchObject({ kind: 'tangram', face: 'qr', sizeMm: 120 });
  });

  it('scytale: wound round the right thickness the answer lines up; thicker doesn’t; pieces fit the Cricut', () => {
    const h = hunt();
    for (const o of [...SCYTALE_OBJECTS, { label: 'bollard', object: 'the bollard', diameterMm: 110 }]) {
      const p: ScytalePuzzle = { id: 'pz3', kind: 'scytale', name: 'Wrap', stopId: h.stops[2].id, diameterMm: o.diameterMm, object: o.object, answer: 'manacles', teamAnswers: { deer: 'pillory' }, seed: 'q' };
      h.puzzles = [p];
      liftPuzzleTeams(h);
      expect(puzzleProblem(p, h)).toBeNull();
      const g = scytaleGeometry(p);
      for (const v of puzzleVariants(p, h)) {
        const { letters } = scytaleLetters(p, v);
        expect(letters).toHaveLength(v.answer.length * g.perTurn);
        expect(scytaleRead(p, v, p.diameterMm)).toBe(v.answer);
        expect(scytaleRead(p, v, p.diameterMm * 1.2)).not.toBe(v.answer);
        const pieces = scytalePieces(p, v);
        expect(pieces.reduce((t, x) => t + x.count, 0)).toBe(letters.length);
        for (const x of pieces) expect(x.length).toBeLessThanOrEqual(PRINT_THEN_CUT_MM.h - 12);
        expect(scytaleCutSvg(p, v, 0)).toContain('stroke="#e00000"');
      }
      // A quarter thinner still works: each turn can be stretched to the strip's turn length with the
      // turns no closer than the strip's width (they just get small gaps).
      const thin = Math.PI * p.diameterMm * 0.75;
      expect(thin).toBeLessThan(g.turn);
      expect(thin * Math.sqrt(1 - (thin / g.turn) ** 2)).toBeGreaterThanOrEqual(g.width);
    }
    const p = h.puzzles![0] as ScytalePuzzle;
    expect(puzzleProblem({ ...p, object: ' ' }, h)).toMatch(/wind it round/);
    const back = parseHuntFile(JSON.stringify({ ...h, puzzles: [{ ...p, stripMm: 12 }] }), seedHunt());
    expect(back.ok && back.hunt.puzzles?.[0]).toMatchObject({ kind: 'scytale', diameterMm: 110, object: 'the bollard', stripMm: 12 });
  });

  it('acrostic: at its longest, every picture and cut file fits Print Then Cut (the Cricut says “image is too large” past it)', () => {
    const h = hunt();
    const at = h.stops[2].id;
    setWord(h, at, 'christmasday');
    const words = ['CANDLELIGHTS', 'HOLLYBERRIES', 'REINDEERSLED', 'ICICLESHINES', 'STOCKINGFULL', 'TINSELGARLAN', 'MISTLETOEKIS', 'ANGELSSINGIN', 'SNOWFLAKESAR', 'DECORATIONSS', 'ADVENTCANDLE', 'YULELOGFIRES'];
    const p: AcrosticPuzzle = { id: 'pz8', kind: 'acrostic', name: 'Acrostic', stopId: at, answer: '', seed: 'a', decoys: 'BAUBLESHINES, CRACKERPULLS, GINGERBREADS, POINSETTIAS, SLEIGHBELLSS, WREATHONDOOR, CAROLSINGERS, PUDDINGFLAME',
      words: { '': words.map((w) => `${w}: A clue that runs on for long enough to need two lines here`).join('\n') } };
    h.puzzles = [p];
    const v = puzzleVariants(p, h)[0];
    const size = (svg: string) => { const m = /width="([\d.]+)mm" height="([\d.]+)mm"/.exec(svg)!; return { w: +m[1], h: +m[2] }; };
    const fits = (svg: string) => { const z = size(svg); expect(z.w).toBeLessThanOrEqual(PRINT_THEN_CUT_MM.w); expect(z.h).toBeLessThanOrEqual(PRINT_THEN_CUT_MM.h); };
    fits(acrosticBoardSvg(p, v));
    fits(acrosticBoardCutSvg(p, v));
    expect(acrosticSheetCount(p, v)).toBeGreaterThan(1);
    for (let s = 0; s < acrosticSheetCount(p, v); s++) { fits(acrosticStripsSvg(p, v, s)); fits(acrosticStripsCutSvg(p, v, s)); }
  });

  it('acrostic: each team’s first letters spell its answer; decoys are extra strips; the checks catch a wrong list', () => {
    const h = hunt();
    const at = h.stops[2].id;
    setWord(h, at, 'tree');
    setWord(h, at, 'star', 'deer');
    const p: AcrosticPuzzle = {
      id: 'pz7', kind: 'acrostic', name: 'Acrostic', stopId: at, answer: '', seed: 'a', decoys: 'table, rivet, ember',
      words: {
        '': 'Tiger: Striped big cat\nRiver: It runs but never walks\nEagle: A bird on many flags\nEgg - Laid at Easter',
        deer: 'SNOW: Falls in winter\nTRAIN = Runs on rails\nAPPLE – Keeps the doctor away\nROBIN: Red-breasted bird',
      },
    };
    h.puzzles = [p];
    expect(puzzleProblem(p, h)).toBeNull();
    const vs = puzzleVariants(p, h);
    expect(vs.map((v) => v.answer).sort()).toEqual(['STAR', 'TREE']);
    for (const v of vs) {
      expect(acrosticRead(p, v)).toBe(v.answer);
      const strips = acrosticStrips(p, v);
      expect(strips).toHaveLength(v.answer.length + 3);
      expect(strips).toEqual(expect.arrayContaining(['TABLE', 'RIVET', 'EMBER']));
      // Each cut file is one shape, so Design Space keeps the slits in the board and the strips where they print.
      const board = acrosticBoardCutSvg(p, v);
      expect(board.match(/<path[^>]*e00000/g)).toHaveLength(1);
      expect(board.match(/<rect/g)).toBeNull();
      const shapes = board.match(/<path d="([^"]+)"/)![1].split('Z').filter((x) => x.trim());
      expect(shapes).toHaveLength(1 + v.answer.length); // the outline, and a closed slit per clue
      expect(shapes.every((x) => x.trim().startsWith('M'))).toBe(true);
      // Each slit is an opening wide enough for a card strip (not a bare line), as long as before.
      const slits = shapes.slice(1).map((x) => x.match(/-?[\d.]+/g)!.map(Number)).map(([x0, y0, x1, y1]) => ({ w: x1 - x0, h: y1 - y0 }));
      for (const sl of slits) { expect(sl.w).toBeCloseTo(ACROSTIC_SLIT_W, 2); expect(sl.h).toBeCloseTo(13, 2); }
      expect(ACROSTIC_SLIT_W).toBeGreaterThanOrEqual(1);
      expect(acrosticBoardSvg(p, v)).toContain(`stroke-width="${ACROSTIC_SLIT_W}"`); // printed as wide as it's cut
      const stripCut = acrosticStripsCutSvg(p, v, 0);
      expect(stripCut.match(/<path[^>]*e00000/g)).toHaveLength(1);
      expect(stripCut.match(/<path d="([^"]+)"/)![1].split('Z').filter((x) => x.trim())).toHaveLength(strips.length);
      // Each strip's blank end pointed: corners cut off 2.5 mm, so the tip is 7 mm across.
      const outlines = [...stripCut.matchAll(/M ([\d.]+) ([\d.]+) H [\d.]+ V [\d.]+ H [\d.]+ L ([\d.]+) ([\d.]+) V ([\d.]+) Z/g)];
      expect(outlines).toHaveLength(strips.length);
      for (const [, x, y, tipX, low, high] of outlines.map((m) => m.map(Number))) {
        expect(x - tipX).toBeCloseTo(2.5, 1);
        expect(low - high).toBeCloseTo(7, 1);
        expect(high - y).toBeCloseTo(2.5, 1);
      }
    }
    expect(acrosticEntries('Egg - Laid at Easter\nIce-cream: Cold: and sweet')).toEqual([{ word: 'EGG', clue: 'Laid at Easter' }, { word: 'ICECREAM', clue: 'Cold: and sweet' }]);
    // Files: board, strips and their cut files per team; by hand, no cut files.
    const names = puzzleFiles(h, {}, p.id).map((f) => f.fileName);
    expect(names.filter((f) => /-cut\.svg$/.test(f!))).toHaveLength(2 * vs.length);
    expect(puzzleFiles({ ...h, puzzles: [{ ...p, cutBy: 'hand' }] }, {}, p.id).some((f) => /-cut\.svg$/.test(f.fileName!))).toBe(false);
    // The checks.
    expect(puzzleProblem({ ...p, words: { ...p.words, deer: 'SNOW: Falls\nTRAIN: Rails' } }, h)).toMatch(/4 letters but 2 clue words/);
    expect(puzzleProblem({ ...p, words: { ...p.words, deer: 'SNOW: a\nTRAIN: b\nOTTER: c\nROBIN: d' } }, h)).toMatch(/OTTER, should start with A/);
    expect(puzzleProblem({ ...p, words: { ...p.words, deer: 'SNOW: a\nTRAIN\nAPPLE: c\nROBIN: d' } }, h)).toMatch(/TRAIN needs a clue/);
    expect(puzzleProblem({ ...p, decoys: 'SNOW' }, h)).toMatch(/both .* clue word and a decoy/);
    expect(puzzleProblem({ ...p, words: { deer: p.words!.deer } }, h)).toMatch(/no words and clues yet/);
    // It survives a hunt file, keeping only the default’s and the hunt’s teams’ lists.
    const back = parseHuntFile(JSON.stringify({ ...h, puzzles: [{ ...p, words: { ...p.words, ghosts: 'BOO: x' } }] }), seedHunt());
    expect(back.ok && back.hunt.puzzles?.[0]).toMatchObject({ kind: 'acrostic', decoys: 'table, rivet, ember', words: p.words });
    expect(back.ok && (back.hunt.puzzles?.[0] as AcrosticPuzzle).words).not.toHaveProperty('ghosts');
  });

  it('sliceform: the torch shadow spells each team’s answer; a strip the wrong way round, or alone, doesn’t', () => {
    const h = hunt();
    for (const [widthMm, strips] of [[160, 6], [120, 4], [130, 8]]) {
      const p: SliceformPuzzle = { id: 'pz4', kind: 'sliceform', name: 'Dome', stopId: h.stops[3].id, widthMm, strips, cardMm: 0.4, answer: 'bury', teamAnswers: { deer: 'odiham'.slice(0, sliceformMaxLetters(widthMm)) }, seed: 's' };
      h.puzzles = [p];
      liftPuzzleTeams(h);
      expect(puzzleProblem(p, h)).toBeNull();
      const g = sliceformGeometry(p);
      const layouts = puzzleVariants(p, h).map((v) => {
        const l = sliceformLayout(p, v);
        expect(sliceformRead(l, sliceformShadow(l), v.answer)).toBe(v.answer);
        // A torch held roughly right still reads.
        for (const torch of [{ dx: 25 }, { dz: 25 }, { distance: 750 }, { distance: 1400 }]) expect(sliceformRead(l, sliceformShadow(l, { torch }), v.answer)).toBe(v.answer);
        // Any one strip the wrong way round spoils it.
        for (let j = 0; j < strips; j++) expect(sliceformRead(l, sliceformShadow(l, { flipped: [j] }), v.answer)).not.toBe(v.answer);
        // Alone, a strip doesn't show the word: most of the other dots are holes too.
        for (let j = 0; j < strips; j++) {
          let other = 0, open = 0;
          for (let c = 0; c < l.cols; c++) for (let r = 0; r < 7; r++) if (!l.word[c][r]) { other++; if (l.holes[j][c][r]) open++; }
          expect(open / other).toBeGreaterThan(0.45);
          // Every hole is inside its strip, clear of the slots and the top edge.
          for (const [x, z, w, hh] of sliceformHoles(l, j)) {
            expect(z).toBeGreaterThan(7);
            expect(z + hh).toBeLessThan(Math.min(sliceformTop(g, j, x), sliceformTop(g, j, x + w)));
            expect(w).toBeGreaterThan(2);
          }
        }
        const cut = sliceformCutSvg(p, v, 0);
        expect(cut).toContain('stroke="#e00000"');
        for (const m of cut.matchAll(/[MHLh] (-?[\d.]+)/g)) expect(+m[1]).toBeLessThanOrEqual(SLICEFORM_SHEET_MM.w);
        for (const m of cut.matchAll(/[ML] -?[\d.]+ (-?[\d.]+)|V (-?[\d.]+)/g)) expect(+(m[1] ?? m[2])).toBeLessThanOrEqual(SLICEFORM_SHEET_MM.h);
        return l;
      });
      expect(JSON.stringify(layouts[0].holes)).not.toBe(JSON.stringify(layouts[1].holes));
      expect(sliceformSheetCount(p)).toBeLessThanOrEqual(3);
    }
    const p = h.puzzles![0] as SliceformPuzzle;
    // A4: six 160 mm strips and their rails (stood on end beside the strips, one a row) take two sheets:
    // three rails on the first and two on the second, each well clear of the sheet's edge.
    const big = { ...p, widthMm: 160, strips: 6, cardMm: 0.4 };
    expect(sliceformSheetCount(big)).toBe(2);
    const v0 = puzzleVariants(big, h)[0];
    const rails = (s: number) => [...sliceformCutSvg(big, v0, s).matchAll(/<path d="M ([\d.]+) /g)].map((m) => +m[1]).filter((x) => x > 160); // a rail on end starts at its right edge
    expect([rails(0).length, rails(1).length]).toEqual([3, 2]);
    for (const x of [...rails(0), ...rails(1)]) expect(x).toBeLessThan(SLICEFORM_SHEET_MM.w - 15);
    setWord(h, p.stopId, 'christmas');
    expect(puzzleProblem({ ...p, widthMm: 100 }, h)).toMatch(/too long/);
    const back = parseHuntFile(JSON.stringify({ ...h, puzzles: [{ ...p, cardMm: 9, strips: 3, marked: true }] }), seedHunt());
    expect(back.ok && back.hunt.puzzles?.[0]).toMatchObject({ kind: 'sliceform', widthMm: 130, strips: 4, cardMm: 1, marked: true });
  }, 30_000); // heavy geometry: about 1 s alone, far longer while the whole suite runs at once

  it('sliceform: a frame of its own squares the strips up: each slit is its strip’s length, so the strip can’t slide across', () => {
    const h = seedHunt();
    for (const [widthMm, strips] of [[160, 8], [100, 4], [130, 6]]) {
      const p: SliceformPuzzle = { id: 'pz7', kind: 'sliceform', name: 'Dome', stopId: h.stops[3].id, widthMm, strips, cardMm: 0.4, answer: 'odd', seed: 's', marked: true };
      h.puzzles = [p];
      setWord(h, p.stopId, 'odd');
      const g = sliceformGeometry(p);
      const rects = [...sliceformFramePath(g, 0, 0).matchAll(/M ([\d.]+) ([\d.]+) h ([\d.-]+) v ([\d.-]+)/g)].map((m) => m.slice(1).map(Number));
      const [outline, ...slits] = rects;
      expect(outline).toEqual([0, 0, g.frameWidth, g.railLength]);
      expect(slits).toHaveLength(strips);
      for (const [x, , len, wide] of slits) {
        expect(len).toBeCloseTo(widthMm + SLICEFORM_FRAME.endPlay, 2); // strip ends butt against the slit's ends
        expect(x).toBeCloseTo(SLICEFORM_FRAME.side - SLICEFORM_FRAME.endPlay / 2, 2);
        expect(wide).toBeCloseTo(g.slot + SLICEFORM_FRAME.slitPlay, 2);
      }
      expect(slits[1][1] - slits[0][1]).toBeCloseTo(12, 1); // the strips' spacing, as the rails' slots
      // Its own file on A4, so pieces already cut need only this; the pieces sheets don't change.
      const variants = puzzleVariants(p, h);
      const files = puzzleFiles(h).filter((f) => f.fileName?.endsWith('-frame.svg'));
      expect(files).toHaveLength(variants.length);
      expect(puzzleFiles(h).filter((f) => /-pieces(-\d+)?\.svg$/.test(f.fileName ?? ''))).toHaveLength(variants.length * sliceformSheetCount(p));
      const svg = sliceformFrameSvg(p, variants[0]);
      for (const m of svg.matchAll(/M ([\d.]+) ([\d.]+) h ([\d.]+) v ([\d.]+)/g)) {
        expect(+m[1] + +m[3]).toBeLessThanOrEqual(SLICEFORM_SHEET_MM.w);
        expect(+m[2] + +m[4]).toBeLessThanOrEqual(SLICEFORM_SHEET_MM.h);
      }
      // A marked strip's notches stay above the frame, so its end is whole where the frame holds it.
      for (let j = 0; j < strips; j++) for (const z of sliceformNotches(g, j)) expect(z - 1.25).toBeGreaterThan(SLICEFORM_FRAME_Z + 0.5);
    }
  });

  it('sliceform: each rail slot opens in a narrow V, so a strip finds its way in', () => {
    const g = sliceformGeometry({ widthMm: 160, strips: 6, cardMm: 0.4 });
    const pts = [...sliceformRailPath(g, 0, 0).matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
    const mouths = pts.filter(([, v]) => v === 0).map(([u]) => u).slice(1, -1); // the slots' corners on the open edge (not the rail's ends)
    expect(mouths).toHaveLength(2 * g.strips);
    for (let i = 0; i < mouths.length; i += 2) expect(mouths[i] - mouths[i + 1]).toBeCloseTo(g.slot + 1.2, 1);
    // Below the V, the slot is its own width, so the strip still fits snugly.
    const sides = pts.filter(([, v]) => v === 1.5).map(([u]) => u);
    for (let i = 0; i < sides.length; i += 2) expect(sides[i] - sides[i + 1]).toBeCloseTo(g.slot, 1);
  });

  it('sliceform: each strip slot opens in a narrow V too, so the rails find their way in', () => {
    const h = seedHunt();
    const p: SliceformPuzzle = { id: 'pz6', kind: 'sliceform', name: 'Dome', stopId: h.stops[3].id, widthMm: 160, strips: 6, cardMm: 0.4, answer: 'odd', seed: 's' };
    h.puzzles = [p];
    setWord(h, p.stopId, 'odd');
    const g = sliceformGeometry(p);
    const strip = sliceformCutSvg(p, puzzleVariants(p, h)[0], 0).match(/<path d="([^"]+)"/)![1].split(' Z')[0];
    const slots = [...strip.matchAll(/H ([\d.]+) L ([\d.]+) [\d.]+ V [\d.]+ H ([\d.]+) V [\d.]+ L ([\d.]+) /g)].map((m) => m.slice(1).map(Number));
    expect(slots).toHaveLength(g.rails.length);
    for (const [mouthL, l, r, mouthR] of slots) {
      expect(mouthR - mouthL).toBeCloseTo(g.slot + 1.2, 1);
      expect(r - l).toBeCloseTo(g.slot, 1);
    }
  });

  it('sliceform: a marked strip has as many notches in its left end as its place from the torch, clear of the holes and slots', () => {
    const h = seedHunt();
    const p: SliceformPuzzle = { id: 'pz5', kind: 'sliceform', name: 'Dome', stopId: h.stops[3].id, widthMm: 100, strips: 8, cardMm: 0.4, answer: 'odd', seed: 's' };
    h.puzzles = [p];
    setWord(h, p.stopId, 'odd');
    const v = puzzleVariants(p, h)[0];
    const l = sliceformLayout(p, v), g = l.g;
    for (let j = 0; j < g.strips; j++) {
      const notches = sliceformNotches(g, j);
      expect(notches).toHaveLength(j + 1);
      for (const z of notches) expect(z - 1.25).toBeGreaterThan(7); // above the slots
      for (const [x] of sliceformHoles(l, j)) expect(x).toBeGreaterThan(5); // the 3 mm notches miss every hole
    }
    // Each sheet's strip outlines carry their notches: a V is three L steps, out 3 mm and back.
    const vs = (svg: string) => [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => {
      const xs = [...m[1].split(' Z')[0].matchAll(/L ([\d.]+) [\d.]+/g)].map((t) => +t[1]);
      return xs.filter((x, i) => Math.abs(xs[i + 1] - x - 3) < 0.01 && xs[i + 2] === x).length;
    });
    const count = sliceformSheetCount(p);
    const marked = Array.from({ length: count }, (_, s) => vs(sliceformCutSvg({ ...p, marked: true }, v, s))).flat().filter((k) => k > 0).sort((a, b) => a - b);
    expect(marked).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(Array.from({ length: count }, (_, s) => vs(sliceformCutSvg(p, v, s))).flat().every((k) => k === 0)).toBe(true);
    expect(sliceformCutSvg({ ...p, marked: true }, v, 0)).toContain('1 · ◀ NOTCHES LEFT · TORCH SIDE');
  });
});

describe('puzzles with no files yet', () => {
  it('says which aren’t at a checkpoint and which need an answer', () => {
    const h = seedHunt();
    const stop = h.stops[1];
    const parcel = (id: string, stopId: string) => ({ id, kind: 'parcel' as const, name: id, stopId, answer: 'HOLLY', seed: id, decoys: '' });
    h.clueSets = [];
    h.puzzles = [parcel('spare', ''), parcel('placed', stop.id)];
    delete stop.answer;
    const ids = () => { const r = puzzlesWithoutFiles(h); return [r.unplaced.map((p) => p.id), r.unready.map((p) => p.id)]; };
    expect(ids()).toEqual([['spare'], ['placed']]);
    expect(puzzleFiles(h)).toEqual([]);
    stop.answer = { value: 'HOLLY', match: 'exact', prompt: '?' };
    expect(ids()).toEqual([['spare'], []]);
    expect(puzzleFiles(h).length).toBeGreaterThan(0);
  });
});
