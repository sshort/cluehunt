import { describe, expect, it } from 'vitest';
import { BLEED_MM, cutBy, cutChoices } from './cutMethod';
import { jigsawFiles } from './puzzleJigsaw';
import { svgSizeMm, type PuzzleVariant } from './puzzleKit';
import { tangramFiles } from './puzzleTangram';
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
