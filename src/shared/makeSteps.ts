// How to make a puzzle, step by step: each step's files, card or paper, and any warning, so a puzzle's
// card can walk an organiser through printing, cutting, assembling and testing it. The files are the
// ones puzzleFiles makes (the same as Print → Downloads), picked out by name.
import type { PrintableFile } from './types';
import type { MadePuzzle } from './puzzles';
import type { PuzzleVariant } from './puzzleKit';
import { PUZZLE_PARTS, partAdvice } from './printMaterials';
import { PRINT_THEN_CUT_MM, fitsPrintThenCut } from './puzzleJigsaw';
import { parcelSymbol } from './puzzleParcel';
import { SLICEFORM_TORCH_MM } from './puzzleSliceform';
import { stableJson } from './sameJson';

export interface MakeStep {
  id: string;
  title: string;
  text: string;
  /** Its files (only the team's own, and shared ones, when making for one team). */
  files: PrintableFile[];
  /** What to print or cut it on: the organiser's choice, else our suggestion. */
  material?: { item: string; advice: string };
  warning?: string;
  /** Putting it together and checking it reads right: the card shows each team's answer, and a camera or scan test. */
  check?: 'read' | 'sight' | 'scan';
}

const named = (files: PrintableFile[], re: RegExp) => files.filter((f) => re.test(f.fileName ?? ''));
const material = (p: MadePuzzle, key: string) => {
  const part = PUZZLE_PARTS[p.kind].find((x) => x.key === key);
  return part && { item: part.item, advice: partAdvice(p, part) };
};

/** A team's files, and those every team shares; all of them for no team. */
export function filesFor(files: PrintableFile[], v?: PuzzleVariant): PrintableFile[] {
  return v?.team ? files.filter((f) => !f.teamPack || f.teamPack === v.team!.name) : files;
}

/**
 * The steps to make a puzzle from its files. `sight`: its checkpoint recognises a picture, so the test is
 * the camera, not a word.
 */
export function makeSteps(p: MadePuzzle, variants: PuzzleVariant[], files: PrintableFile[], sight = false): MakeStep[] {
  const pack = (text: string): MakeStep => ({ id: 'pack', title: 'Pack it', text, files: [] });
  switch (p.kind) {
    case 'gridMask': return [
      { id: 'grids', title: 'Print the grids', text: `Print at 100% (no “fit to page”). Check a grid measures ${p.sizeMm} mm.${p.shareGrids ? ' Print each team card too.' : ''}`, files: named(files, /-(grid|card)\.svg$/), material: material(p, 'grid') },
      { id: 'masks', title: 'Cut the masks', text: `Upload each mask to Cricut Design Space and keep it at ${p.sizeMm} × ${p.sizeMm} mm. Every red shape is a cut; hide or delete the grey label. Cut one, and check it on its grid, before the rest.`, files: named(files, /-mask\.svg$/), material: material(p, 'mask') },
      { id: 'check', title: 'Test it', text: p.hideOrientation
        ? 'Turn and flip each mask on its grid until the windows spell a word. The masks have no markings on purpose: don’t write on them. A hint such as “Your mask fits more than one way” helps.'
        : 'Lay each mask on its grid, the triangle cut in the mask over the triangle printed on the grid, and read the windows.', files: [], check: 'read' },
      pack('Give each team its own grid and mask: the files are named by team.'),
    ];
    case 'jigsaw': {
      const big = !p.guideLines && !fitsPrintThenCut(p);
      return [
        { id: 'picture', title: 'Print the picture', files: named(files, /-picture\.svg$/), material: material(p, 'picture'),
          text: p.guideLines
            ? 'Print at 100% (no “fit to page”) on full-sheet sticker paper. The white piece lines are printed on it, to cut along.'
            : `Cricut Print Then Cut: in Design Space upload the picture, then its pieces file (step 3). Set both to ${p.widthMm} × ${p.heightMm} mm, line them up, select both and Attach. Print the picture, with its registration marks, on full-sheet sticker paper.`,
          ...(big ? { warning: `At ${p.widthMm} × ${p.heightMm} mm it’s bigger than Print Then Cut allows (${PRINT_THEN_CUT_MM.w} × ${PRINT_THEN_CUT_MM.h} mm): make it smaller, or tick Print the piece lines and cut by hand.` } : {}) },
        { id: 'stick', title: 'Stick it to card', files: [], material: material(p, 'backing'),
          text: `Peel the sheet and stick it smoothly onto the backing card, the same size, with no bubbles${p.guideLines ? '' : ', so the registration marks are still on top'}.` },
        p.guideLines
          ? { id: 'cut', title: 'Cut the pieces', files: named(files, /-pieces\.svg$/), text: 'Cut along the white lines with a craft knife, through sticker and card: a steel ruler for the straight parts, freehand round the tabs. (The pieces file is the Cricut cut, for Print Then Cut without the lines.)' }
          : { id: 'cut', title: 'Cut the pieces', files: named(files, /-pieces\.svg$/), text: 'Put the stuck sheet on the mat: Design Space reads the marks and cuts the pieces through both layers. Use a fresh blade (a knife blade for chipboard).' },
        { id: 'check', title: 'Test it', files: [], check: sight ? 'sight' : 'read',
          text: sight ? 'Put it together, then point the camera at it the way players will: it should be recognised.' : p.answerOnPicture ? 'Put it together and read the word across the picture.' : 'Put it together: every piece fits, and the picture is whole.' },
        pack('Bag each team’s pieces separately: pieces from two teams’ jigsaws don’t fit together.'),
      ];
    }
    case 'parcel': return [
      { id: 'wrapper', title: 'Cut the wrappers', files: named(files, /-wrapper\.svg$/), material: material(p, 'wrapper'),
        text: 'Upload the wrapper to Cricut Design Space and keep it at 150 × 225 mm. Set the blue dashed lines to Score (a scoring stylus or wheel) and the red lines to Cut, then Attach them. Cut one per team.' },
      { id: 'symbols', title: 'Print the symbol sides', files: named(files, /-symbols\.svg$/), material: material(p, 'insert'),
        text: 'Print at 100% (60 × 100 mm), one per team: every team’s is the same.' },
      { id: 'letters', title: 'Print the letter sides', files: named(files, /-letters\.svg$/), material: material(p, 'insert'),
        text: 'Print each team’s own letter side at 100% (60 × 100 mm). Keep them out of sight.' },
      { id: 'glue', title: 'Make the insert cards', files: [],
        text: 'Glue each team’s letter side to a symbol side, plain backs together and top edges level, so both printed sides face out. Trim to the border.' },
      { id: 'check', title: 'Test it', files: [], check: 'read',
        text: 'Make one as players will: lay the card symbol side up on the wrapper’s central square, top edge on the top fold, the team’s symbol under the tick. Fold the sides in, then the bottom and the top, turn it over and read the windows top to bottom.' },
      pack(`Tell each team its symbol in its clue (${variants.slice(0, 4).map((x) => `${x.name}: the ${parcelSymbol(variants, x).name}`).join(', ') || 'the first team: the holly'}). Hand out the wrapper and insert card symbol side up.`),
    ];
    case 'cipherWheel': return [
      { id: 'wheels', title: 'Print the wheels', files: named(files, /-wheel\.svg$/), material: material(p, 'discs'), text: 'Print each team’s wheel at 100% (no “fit to page”).' },
      { id: 'cut', title: 'Cut out the discs', files: named(files, /-wheel-cut\.svg$/), text: 'Cut out both discs: with the cut file (Print Then Cut, attached to the wheel), a circle cutter or scissors.' },
      { id: 'join', title: 'Put it together', files: [], text: 'Put the small disc on the big one, push a paper fastener (brad) through both centre holes and open its legs at the back. The inner disc should turn freely.' },
      { id: 'cards', title: 'Print the message cards', files: named(files, /-card\.svg$/), text: 'Print each team’s message card: it gives the key and the coded answer for that team’s wheel only.' },
      { id: 'check', title: 'Test it', files: [], check: 'read', text: 'Set the wheel to the key on the message card and decode the message.' },
      pack('Give each team its own wheel and message card: the files are named by team.'),
    ];
    case 'tangram': {
      const qr = p.face === 'qr';
      return [
        { id: 'cut', title: `Print and cut the ${qr ? 'QR code' : 'picture'}`, files: named(files, /-(qr|picture|pieces)\.svg$/), material: material(p, 'pieces'),
          text: p.guideLines
            ? 'Print at 100% (no “fit to page”) and cut along the lines with a craft knife and steel ruler.'
            : `Cricut Print Then Cut: upload the ${qr ? 'QR code' : 'picture'}, then the pieces file; set both to ${p.sizeMm} × ${p.sizeMm} mm, line them up, select both and Attach. Design Space prints the square with registration marks, then cuts the seven pieces. A fresh blade keeps the edges clean, so the pieces meet with no gaps.${qr ? ' Use matte card: gloss glares and stops the code scanning.' : ''}` },
        { id: 'check', title: 'Test it', files: [], check: qr ? 'scan' : 'read',
          text: qr ? 'Put a set back together and scan it with the app’s Scan button (it answers the checkpoint) or a phone camera (it shows the word).' : p.answerOnPicture ? 'Put it together and read the word across the picture.' : 'Put it together: the seven pieces make the square.' },
        pack(`Shuffle each team’s pieces into its own bag${qr ? ': every set has the same shapes, so mixed pieces make a code that doesn’t scan' : ''}.`),
      ];
    }
    case 'scytale': return [
      { id: 'strips', title: 'Print the strips', files: named(files, /-strip(-\d+)?\.svg$/), material: material(p, 'strip'), text: 'Print each team’s strip sheets at 100% (no “fit to page”) on plain paper: card won’t wind tightly.' },
      { id: 'cut', title: 'Cut the strips', files: named(files, /-strip(-\d+)?-cut\.svg$/), text: 'Cut the strips out with the cut file (Print Then Cut, attached to its sheet) or a craft knife and ruler.' },
      { id: 'tape', title: 'Tape them end to end', files: [], text: 'Tape the pieces end to end in number order (1/3, 2/3, …), on the back, ends butted together with no gap.' },
      { id: 'check', title: 'Test it', files: [], check: 'read',
        text: `Hold ${p.object} level (or stand facing it), START end at the left, and wind the strip down over the front and round, each turn just to the right of the last, edges touching with no overlap. One line along it reads the answer, left to right. On a slightly thinner object, leave small even gaps between turns.` },
      pack(`Roll each strip up loosely and give it to its team${/^(a|an) /i.test(p.object) ? `, with ${p.object} if they won’t have one` : `; the clue tells them to find ${p.object}`}.`),
    ];
    case 'sliceform': return [
      { id: 'cut', title: 'Cut the pieces', files: named(files, /-pieces(-\d+)?\.svg$/), material: material(p, 'pieces'),
        text: `Upload each pieces sheet to Cricut Design Space at 100% (${PRINT_THEN_CUT_MM.w} × ${PRINT_THEN_CUT_MM.h} mm) and cut it: light must only get through the holes. Use a fresh blade${p.marked ? '; draw the grey labels with a Cricut pen, or hide them' : ' and hide the grey label'}. The holes are small, so a Cricut Maker’s blade does best.` },
      { id: 'weed', title: 'Weed the holes', files: [], text: 'Push out every hole: a blocked hole is a missing bit of a letter in the shadow.' },
      { id: 'check', title: 'Test it', files: [], check: 'read',
        text: `Slot the strips into the rails (the strips’ slots go down over the rails’ slots), tallest strips in the middle. In a dim room, shine a phone torch at it from about ${SLICEFORM_TORCH_MM / 1000} m in front, level with the middle of the strips, and look at the shadow on a wall or white card just behind. Turn any strip that blocks the light round (end for end) until the whole word shows.` },
      pack(`Take it apart and bag each team’s set${p.marked ? '' : ': the strips look alike, which is the puzzle'}. Tell players (in the checkpoint’s instruction or clue) to bring a phone torch and shine it through the finished dome from about a metre away.`),
    ];
  }
}

/** What a team's puzzle is made from: ticked steps go out of date when it changes (its name or card choice doesn't count). */
export function makeFingerprint(p: MadePuzzle, variants: PuzzleVariant[], v: PuzzleVariant): string {
  const { id: _i, name: _n, stopId: _s, libraryId: _l, libraryAt: _a, materials: _m, ...design } = p as MadePuzzle & Record<string, unknown>;
  // A parcel's letter sides depend on every team's word; the rest on the team's own.
  const words = p.kind === 'parcel' ? variants.map((x) => [x.key, x.answer]) : [[v.key, v.answer, v.card ?? '']];
  const s = stableJson({ design, words });
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
