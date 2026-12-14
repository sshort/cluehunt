import { describe, expect, it } from 'vitest';
import { BLEED_MM, cutBy, cutChoices } from './cutMethod';
import { jigsawFiles, PRINT_THEN_CUT_MM } from './puzzleJigsaw';
import { svgSizeMm, type PuzzleVariant } from './puzzleKit';
import { tangramFiles } from './puzzleTangram';
import { acrosticFiles, type AcrosticPuzzle } from './puzzleAcrostic';
import { isCutFile } from '../build/PrintableDownloads';
import type { JigsawPuzzle } from './puzzleJigsaw';
import type { TangramPuzzle } from './puzzleTangram';
import type { MadePuzzle } from './puzzles';

const v: PuzzleVariant = { key: '', name: 'Elves', answer: 'HOLLY' };
const place = { where: 'Checkpoint 1' };
const jig = (cut?: JigsawPuzzle['cutBy'], guideLines = false) => ({ id: 'j', kind: 'jigsaw', name: 'Jig', stopId: '', rows: 4, cols: 5, widthMm: 160, heightMm: 120, answer: '', answerOnPicture: true, guideLines, seed: 's', picture: 'data:image/png;base64,AA', ...(cut ? { cutBy: cut } : {}) }) as JigsawPuzzle;

describe('how a puzzle is cut', () => {
  it('offers a choice only where a puzzle is both printed and cut', () => {
    expect(cutChoices(jig()).map((c) => c.key)).toEqual(['print', 'printThenCut', 'hand']);
    expect(cutChoices({ kind: 'sliceform' } as MadePuzzle)).toEqual([]);
    expect(cutBy({ kind: 'parcel' } as MadePuzzle)).toBeNull();
  });

  it('reads older puzzles: printed piece lines were by hand; else the kind’s suggestion', () => {
    expect(cutBy(jig(undefined, true))).toBe('hand');
    expect(cutBy(jig())).toBe('print');
    expect(cutBy({ kind: 'tangram', guideLines: false } as MadePuzzle)).toBe('printThenCut');
  });

  it('prints a jigsaw with a border, and cuts from the sheet’s corner, for print, stick, cut', () => {
    const [picture, pieces] = jigsawFiles(jig('print'), [v], place, {});
    expect(svgSizeMm(picture.path)).toEqual({ w: 160 + 2 * BLEED_MM, h: 120 + 2 * BLEED_MM });
    expect(svgSizeMm(pieces.path)).toEqual({ w: 160 + 2 * BLEED_MM, h: 120 + 2 * BLEED_MM });
    expect(decodeURIComponent(picture.path)).toContain('stroke="#999"'); // the trim line
  });

  it('keeps Print Then Cut at the jigsaw’s exact size, and by hand has no Cricut file', () => {
    const files = jigsawFiles(jig('printThenCut'), [v], place, {});
    expect(files.map((f) => svgSizeMm(f.path))).toEqual([{ w: 160, h: 120 }, { w: 160, h: 120 }]);
    expect(jigsawFiles(jig('hand'), [v], place, {}).map((f) => f.fileName)).toEqual(['jig-elves-picture.svg']);
  });

  it('saves a Print Then Cut picture as a 300 dpi PNG (Design Space shows a picture inside an SVG as black)', () => {
    const [picture, pieces] = jigsawFiles(jig('printThenCut'), [v], place, {});
    expect([picture.fileName, picture.png]).toEqual(['jig-elves-picture.png', 300]);
    expect([pieces.fileName, pieces.png]).toEqual(['jig-elves-pieces.svg', undefined]);
    expect(jigsawFiles(jig('print'), [v], place, {}).map((f) => f.png)).toEqual([undefined, undefined]);
  });

  it('gives a tangram the same border when printed, then cut', () => {
    const t = { id: 't', kind: 'tangram', name: 'Tan', stopId: '', face: 'qr', sizeMm: 120, answer: '', answerOnPicture: true, guideLines: false, seed: 's', cutBy: 'print' } as TangramPuzzle;
    expect(tangramFiles(t, [v], place, {}).map((f) => svgSizeMm(f.path))).toEqual([{ w: 130, h: 130 }, { w: 130, h: 130 }]);
  });
});

describe('files that go into Design Space', () => {
  // Design Space can't use the text or pictures inside an SVG: a print file it prints (Print Then Cut) is a PNG.
  const acro = (cut?: 'hand') => ({ id: 'a', kind: 'acrostic', name: 'Yule', stopId: '', seed: 's', answer: '', words: { '': 'HAT: On your head\nOAK: A tree\nLOG: For the fire\nLID: On a pot\nYAK: Hairy ox' }, decoys: 'CAT', ...(cut ? { cutBy: cut } : {}) }) as unknown as AcrosticPuzzle;
  const holly: PuzzleVariant = { key: '', name: 'Elves', answer: 'HOLLY' };

  it('gives an acrostic for Print Then Cut its board and strips as PNGs, its cut files as SVGs', () => {
    const files = acrosticFiles(acro(), [holly], place);
    expect(files.map((f) => [f.fileName, f.png ?? null])).toEqual([
      ['yule-elves-board.png', 300], ['yule-elves-board-cut.svg', null], ['yule-elves-strips.png', 300], ['yule-elves-strips-cut.svg', null]]);
    expect(files.filter((f) => f.png).map((f) => isCutFile(f))).toEqual([false, false]); // still print files: they keep Make it's Print button
    expect(files[0].description).toMatch(/set W to 6\.50 in \(16\.5 cm\), so it is 165 × 109 mm/);
  });

  it('crops the board and strips to what is on them, each cut file to the same size as its print', () => {
    const [board, boardCut, strips, stripsCut] = acrosticFiles(acro(), [holly], place);
    expect(svgSizeMm(board.path)).toEqual({ w: 165, h: 109 }); // not the whole sheet
    expect(svgSizeMm(boardCut.path)).toEqual(svgSizeMm(board.path));
    expect(svgSizeMm(stripsCut.path)).toEqual(svgSizeMm(strips.path));
    expect(svgSizeMm(strips.path)!.h).toBeLessThan(PRINT_THEN_CUT_MM.h);
    // Design Space's 6.75 × 9.25 in limit includes the ⅛ in bleed it adds on every side.
    for (const f of [board, strips]) { const z = svgSizeMm(f.path)!; expect(z.w / 25.4 + 0.25).toBeLessThanOrEqual(6.75); expect(z.h / 25.4 + 0.25).toBeLessThanOrEqual(9.25); }
  });

  it('keeps them SVG when made by hand', () => {
    expect(acrosticFiles(acro('hand'), [holly], place).map((f) => f.fileName)).toEqual(['yule-elves-board.svg', 'yule-elves-strips.svg']);
  });
});
