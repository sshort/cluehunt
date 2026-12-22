// How to make a puzzle, step by step: each step's files, card or paper, and any warning, so a puzzle's
// card can walk an organiser through printing, cutting, assembling and testing it. The files are the
// ones puzzleFiles makes (the same as Print → Puzzle files), picked out by name.
import type { PrintableFile } from './types';
import type { MadePuzzle } from './puzzles';
import type { PuzzleVariant } from './puzzleKit';
import { PUZZLE_PARTS, partAdvice } from './printMaterials';
import { PRINT_THEN_CUT_MM, fitsPrintThenCut } from './puzzleJigsaw';
import { parcelSymbol } from './puzzleParcel';
import { SLICEFORM_SHEET_MM, SLICEFORM_TORCH_MM } from './puzzleSliceform';
import { BLEED_MM, cutBy } from './cutMethod';
import { stableJson } from './sameJson';
import { acrosticList } from './puzzleAcrostic';

export interface MakeStep {
  id: string;
  title: string;
  text: string;
  /** Its files (only the team's own, and shared ones, when making for one team). */
  files: PrintableFile[];
  /** What to print or cut it on: the organiser's choice, else our suggestion. */
  material?: { item: string; advice: string };
  /** What does the step: the Cricut, a printer, or hands and a knife. */
  use?: string;
  warning?: string;
  /** Putting it together and checking it reads right: the card shows each team's answer, and a camera or scan test. */
  check?: 'read' | 'sight' | 'scan';
}

const named = (files: PrintableFile[], re: RegExp) => files.filter((f) => re.test(f.fileName ?? ''));
const material = (p: MadePuzzle, key: string) => {
  const part = PUZZLE_PARTS[p.kind].find((x) => x.key === key);
  return part && { item: part.item, advice: partAdvice(p, part) };
};

// What does each step (its Use line).
const PRINT = 'Inkjet printer: the Print button here';
const PTC_PRINT = 'Cricut Design Space (Print Then Cut): it sends the sheet to your inkjet printer, with the marks the Cricut reads';
const PTC_CUT = 'Cricut (Print Then Cut): it reads the printed marks and cuts';
const CUT = 'Cricut (cut)';
const KNIFE = 'By hand: craft knife and steel ruler';

/** A team's files, and those every team shares; all of them for no team. */
export function filesFor(files: PrintableFile[], v?: PuzzleVariant): PrintableFile[] {
  return v?.team ? files.filter((f) => !f.teamPack || f.teamPack === v.team!.name) : files;
}

/**
 * The steps to make a puzzle from its files. `sight`: its checkpoint recognises a picture, so the test is
 * the camera, not a word.
 */
export function makeSteps(p: MadePuzzle, variants: PuzzleVariant[], files: PrintableFile[], sight = false): MakeStep[] {
  return kindSteps(p, variants, files, sight).map((s) => (s.use ? s : { ...s, use: 'By hand' }));
}

function kindSteps(p: MadePuzzle, variants: PuzzleVariant[], files: PrintableFile[], sight: boolean): MakeStep[] {
  const pack = (text: string): MakeStep => ({ id: 'pack', title: 'Pack it', text, files: [] });
  switch (p.kind) {
    case 'gridMask': return [
      { id: 'grids', title: 'Print the grids', use: PRINT, text: `Print at 100% (no “fit to page”). Check a grid measures ${p.sizeMm} mm.${p.shareGrids ? ' Print each team card too.' : ''}`, files: named(files, /-(grid|card)\.(svg|png)$/), material: material(p, 'grid') },
      { id: 'masks', title: 'Cut the masks', use: CUT, text: `Upload each mask to Cricut Design Space and keep it at ${p.sizeMm} × ${p.sizeMm} mm. Every red shape is a cut; hide or delete the grey label. Cut one, and check it on its grid, before the rest.`, files: named(files, /-mask\.(svg|png)$/), material: material(p, 'mask') },
      { id: 'check', title: 'Test it', text: p.hideOrientation
        ? 'Turn and flip each mask on its grid until the windows spell a word. The masks have no markings on purpose: don’t write on them. A hint such as “Your mask fits more than one way” helps.'
        : 'Lay each mask on its grid, the triangle cut in the mask over the triangle printed on the grid, and read the windows.', files: [], check: 'read' },
      pack('Give each team its own grid and mask: the files are named by team.'),
    ];
    case 'jigsaw': {
      const how = cutBy(p);
      const big = how === 'printThenCut' && !fitsPrintThenCut(p);
      const sheet = `${p.widthMm + 2 * BLEED_MM} × ${p.heightMm + 2 * BLEED_MM} mm`;
      const print: MakeStep = how === 'printThenCut'
        ? { id: 'picture', title: 'Print the picture', use: PTC_PRINT, files: named(files, /-picture\.(svg|png)$/), material: material(p, 'picture'),
          text: `Cricut Print Then Cut: in Design Space upload the picture, then its pieces file (step 3). Set both to ${p.widthMm} × ${p.heightMm} mm and line them up. Then select both and click Attach (bottom of the Layers panel), so the pieces are cut out of the printed picture: if they aren’t attached, Design Space prints the picture and cuts the pieces on a separate, blank mat. Print the picture from Design Space, with its registration marks, on full-sheet sticker paper.`,
          ...(big ? { warning: `At ${p.widthMm} × ${p.heightMm} mm it’s bigger than Print Then Cut allows (${PRINT_THEN_CUT_MM.w} × ${PRINT_THEN_CUT_MM.h} mm): make it smaller, or choose Print, stick, cut.` } : {}) }
        : { id: 'picture', title: 'Print the picture', use: PRINT, files: named(files, /-picture\.(svg|png)$/), material: material(p, 'picture'),
          text: how === 'hand'
            ? 'Print at 100% (no “fit to page”) on full-sheet sticker paper. The white piece lines are printed on it, to cut along.'
            : `Print at 100% (no “fit to page”) on full-sheet sticker paper. It prints at ${sheet}: the jigsaw and a ${BLEED_MM} mm border all round, inside a thin grey line.` };
      return [
        print,
        { id: 'stick', title: 'Stick it to the board', files: [], material: material(p, 'backing'),
          text: how === 'print'
            ? 'Trim the sticker along the grey line. Peel it and stick it smoothly onto the board, top-left corners together and no bubbles; trim the board to the sticker if it’s bigger.'
            : `Peel the sheet and stick it smoothly onto the board, the same size, with no bubbles${how === 'printThenCut' ? ', so the registration marks are still on top' : ''}.` },
        how === 'hand'
          ? { id: 'cut', title: 'Cut the pieces', use: 'By hand: craft knife, and a steel ruler for the straight parts', files: [], text: 'Cut along the white lines with a craft knife, through sticker and board: a steel ruler for the straight parts, freehand round the tabs.' }
          : how === 'print'
            ? { id: 'cut', title: 'Cut the pieces', use: CUT, files: named(files, /-pieces\.(svg|png)$/),
              text: `Upload the pieces file to Design Space and keep its size, ${sheet} (it includes the border). Put the board on the mat with its top-left corner on the corner of the mat’s grid. In the mat preview the design sits in the top-left corner too: leave it there. Cut with a fresh blade (a knife blade for chipboard). The first time, cut a plain-paper print placed the same way, to check it lines up.` }
            : { id: 'cut', title: 'Cut the pieces', use: PTC_CUT, files: named(files, /-pieces\.(svg|png)$/), text: 'Put the stuck sheet on the mat: Design Space reads the marks and cuts the pieces through both layers. Use a fresh blade (a knife blade for chipboard).' },
        { id: 'check', title: 'Test it', use: sight ? 'By hand, then the camera test below' : 'By hand', files: [], check: sight ? 'sight' : 'read',
          text: sight ? 'Put it together, then point the camera at it the way players will: it should be recognised.' : p.answerOnPicture ? 'Put it together and read the word across the picture.' : 'Put it together: every piece fits, and the picture is whole.' },
        pack('Bag each team’s pieces separately: pieces from two teams’ jigsaws don’t fit together.'),
      ];
    }
    case 'parcel': return [
      { id: 'pattern', title: 'Print a wrapping pattern (optional)', use: PRINT, files: named(files, /-pattern-[a-z-]+\.(svg|png)$/), material: material(p, 'wrapper'),
        text: 'Skip this if you have card patterned on one side, or want plain parcels. Otherwise pick a pattern and print one sheet per team with the Print button at 100% (“Actual size”, not “Fit to page”) on A4 plain matte 216–250 gsm card, '
          + 'fed through the printer’s rear or manual feed. Print straight onto the card, not onto vinyl: the Cricut scores the side facing up, which must be the plain side, and vinyl cracks along the folds. '
          + 'If your printer can’t take card that thick, print on matte sticker paper and stick it smoothly onto the card. Let the ink dry before cutting.' },
      { id: 'wrapper', title: 'Cut the wrappers', use: 'Cricut (cut and score)', files: named(files, /-wrapper\.(svg|png)$/), material: material(p, 'wrapper'),
        text: (p.cutWrappers ? 'Skip this if you already have a wrapper per team: this one matches them (the tick and the old windows). ' : '') + 'One per team. For a parcel that looks wrapped, use card patterned on one side (about 216–250 gsm), or a sheet you printed in step 1, and put it on the mat pattern side down: the plain side is scored and goes inside, and the pattern ends up outside. '
          + 'On a printed sheet, the pattern doesn’t reach the paper’s edges: in Design Space’s mat preview, drag the wrapper to the middle of the A4 sheet (about 3 cm from its left edge and 3.6 cm from its top). '
          + `Upload the wrapper to Design Space and keep it at 150 × 225 mm: Design Space measures in centimetres, so W 15 cm, H 22.5 cm (type 150 there and it’s 1.5 m wide, and too large to cut). Ungroup it, set the red lines to Cut and the blue dashed lines to Score (a scoring stylus or wheel), then Attach them so the folds and the ${p.cutWrappers ? 'tick' : 'corner mark'} stay in place. Hide or delete the grey label: uploaded text would be cut. `
          + 'Check every window is cut right out, and fold along the score lines. Thicker card: check one folds neatly round its insert first.' },
      { id: 'symbols', title: 'Print the symbol sides', use: 'Inkjet printer: the Print button here, or Design Space', files: named(files, /-symbols\.(svg|png)$/), material: material(p, 'insert'),
        text: 'One per team. Every team’s is the same, just the four symbols with no words, so nothing on it says which symbol is the team’s, or even which way up it goes. The clue tells players their symbol. Print it with the Print button here at 100% (“Actual size”, not “Fit to page”): it should measure 97 × 97 mm, and two fit on a sheet of A4, one above the other. Or upload the PNG to Design Space and use Print Then Cut: it prints the card and cuts it out, so there’s nothing to trim. The PNG comes in at the wrong size: with the padlock locked, set W to 9.7 cm (Design Space measures in centimetres). Two cards fit on one Print Then Cut sheet, one above the other.' },
      { id: 'letters', title: 'Print the letter sides', use: 'Inkjet printer: the Print button here, or Design Space', files: named(files, /-letters\.(svg|png)$/), material: material(p, 'insert'),
        text: 'Each team’s own file, one each, printed the same way as the symbol sides (97 × 97 mm, or W 9.7 cm in Design Space, on the same paper or card). Keep them out of sight.' },
      { id: 'glue', title: 'Make the insert cards', use: 'By hand: adhesive, and scissors or a craft knife and steel ruler', files: [],
        material: { item: 'Adhesive', advice: 'Thin double-sided tape or adhesive sheet, or a dry glue stick: wet glue wrinkles the paper and can let the letters show through.' },
        text: 'Glue each team’s letter side to a symbol side (any: they’re all the same), plain backs together so both printed sides face out. Neither side says which way up it goes (that would give a symbol away), so before you cut or trim them, while each sheet is still the way it printed, pencil a small arrow on the plain back of each card pointing to its top edge. Glue each pair with the two arrows together, pointing the same way: the arrows end up hidden inside. Check it against the pictures beside the files: with the holly upright on the symbol side, the letter side is the way up its picture shows. Trim to the border if you printed them yourself, and hold it to the light: the letters mustn’t show through the symbol side.' },
      { id: 'check', title: 'Test it', use: 'By hand', files: [], check: 'read',
        text: `Make one as players will: lay the card symbol side up on the wrapper’s central square, turned so the team’s symbol (its clue says which) is ${p.cutWrappers ? 'at the middle of the edge under the scored tick' : 'in the corner with the scored L mark'}. Fold the sides in, then the bottom and the top, turn it over and read the windows top to bottom. Try the other symbol${p.cutWrappers ? '' : 's'} there too: ${p.cutWrappers ? 'it' : 'each'} should spell a different word.` },
      { ...pack(`Give each team its own insert card (its symbol: ${variants.slice(0, 4).map((x) => `${x.name}, the ${parcelSymbol(variants, x).name}`).join('; ') || 'the first team, the holly'}). Hand out the wrapper flat and the insert card symbol side up, with a sticker or ribbon to close the parcel. The card doesn’t mark the team’s symbol: make sure each team’s clue does, in words or a riddle.`), use: 'By hand' },
    ];
    case 'cipherWheel': return [
      { id: 'wheels', title: 'Print the wheels', use: cutBy(p) === 'hand' ? PRINT : PTC_PRINT, files: named(files, /-wheel\.(svg|png)$/), material: material(p, 'discs'),
        text: cutBy(p) === 'hand' ? 'Print each team’s wheel at 100% (no “fit to page”).' : 'Cricut Print Then Cut: in Design Space upload a team’s wheel and the wheel cut file (step 2) and line them up. Select both and click Attach (bottom of the Layers panel), so the discs are cut from the printed wheel and not on a separate mat. Then print it from Design Space.' },
      cutBy(p) === 'hand'
        ? { id: 'cut', title: 'Cut out the discs', use: 'By hand: circle cutter or scissors, and a small hole punch or pin', files: [], text: 'Cut out both discs along their printed edges with a circle cutter or scissors, and make the centre holes with a small hole punch or a pin.' }
        : { id: 'cut', title: 'Cut out the discs', use: PTC_CUT, files: named(files, /-wheel-cut\.(svg|png)$/), text: 'Put the printed sheet on the mat: Design Space reads the marks and cuts both discs and their centre holes.' },
      { id: 'join', title: 'Put it together', use: 'By hand: a paper fastener (brad)', files: [], text: 'Put the small disc on the big one, push a paper fastener (brad) through both centre holes and open its legs at the back. The inner disc should turn freely.' },
      { id: 'cards', title: 'Print the message cards', use: PRINT, files: named(files, /-card\.(svg|png)$/), text: 'Print each team’s message card: it gives the key and the coded answer for that team’s wheel only.' },
      { id: 'check', title: 'Test it', files: [], check: 'read', text: 'Set the wheel to the key on the message card and decode the message.' },
      pack('Give each team its own wheel and message card: the files are named by team.'),
    ];
    case 'tangram': {
      const qr = p.face === 'qr';
      const how = cutBy(p);
      const what = qr ? 'QR code' : 'picture';
      const both = named(files, /-(qr|picture|pieces)\.(svg|png)$/);
      return [
        how === 'hand'
          ? { id: 'cut', title: `Print and cut the ${what}`, use: `${PRINT}, then ${KNIFE.toLowerCase()}`, files: both, material: material(p, 'pieces'), text: 'Print at 100% (no “fit to page”) and cut along the lines with a craft knife and steel ruler.' }
          : how === 'print'
            ? { id: 'cut', title: `Print and cut the ${what}`, use: `${PRINT}, then the Cricut (cut)`, files: both, material: material(p, 'pieces'),
              text: `Print the ${what} at 100% (no “fit to page”) on card${qr ? ' (matte: gloss glares and stops the code scanning)' : ''}: it prints ${p.sizeMm + 2 * BLEED_MM} mm square, with a ${BLEED_MM} mm border inside a thin grey line. Trim along the grey line. Upload the pieces file to Design Space and keep its size (it includes the border); put the card on the mat with its top-left corner on the corner of the mat’s grid, leave the design in the top-left corner of the mat preview, and cut.` }
            : { id: 'cut', title: `Print and cut the ${what}`, use: `${PTC_PRINT}; then the Cricut reads the marks and cuts`, files: both, material: material(p, 'pieces'),
              text: `Cricut Print Then Cut: upload the ${what}, then the pieces file; set both to ${p.sizeMm} × ${p.sizeMm} mm and line them up. Select both and click Attach (bottom of the Layers panel): if they aren’t attached, Design Space prints the square and cuts the seven pieces on a separate, blank mat. Attached, Design Space prints the square with registration marks, then cuts the seven pieces. A fresh blade keeps the edges clean, so the pieces meet with no gaps.${qr ? ' Use matte card: gloss glares and stops the code scanning.' : ''}` },
        { id: 'check', title: 'Test it', use: qr ? 'By hand, then the app’s Scan button or a phone camera' : 'By hand', files: [], check: qr ? 'scan' : 'read',
          text: qr ? 'Put a set back together and scan it with the app’s Scan button (it answers the checkpoint) or a phone camera (it shows the word).' : p.answerOnPicture ? 'Put it together and read the word across the picture.' : 'Put it together: the seven pieces make the square.' },
        pack(`Shuffle each team’s pieces into its own bag${qr ? ': every set has the same shapes, so mixed pieces make a code that doesn’t scan' : ''}.`),
      ];
    }
    case 'scytale': return [
      { id: 'strips', title: 'Print the strips', use: cutBy(p) === 'hand' ? PRINT : PTC_PRINT, files: named(files, /-strip(-\d+)?\.(svg|png)$/), material: material(p, 'strip'),
        text: cutBy(p) === 'hand' ? 'Print each team’s strip sheets at 100% (no “fit to page”) on plain paper: card won’t wind tightly.' : 'Cricut Print Then Cut: in Design Space upload each strip sheet and its cut file (step 2). Select both and click Attach (bottom of the Layers panel), one sheet at a time, so each cut file stays with its own sheet and doesn’t go on a separate mat. Then print it from Design Space on plain paper (card won’t wind tightly).' },
      cutBy(p) === 'hand'
        ? { id: 'cut', title: 'Cut the strips', use: KNIFE, files: [], text: 'Cut the strips out along their printed edges with a craft knife and steel ruler.' }
        : { id: 'cut', title: 'Cut the strips', use: PTC_CUT, files: named(files, /-strip(-\d+)?-cut\.(svg|png)$/), text: 'Put the printed sheet on the mat: Design Space reads the marks and cuts the strips.' },
      { id: 'tape', title: 'Tape them end to end', use: 'By hand: clear tape', files: [], text: 'Tape the pieces end to end in number order (1/3, 2/3, …), on the back, ends butted together with no gap.' },
      { id: 'check', title: 'Test it', files: [], check: 'read',
        use: `By hand, with ${p.object}`, text: `Hold ${p.object} level (or stand facing it), START end at the left, and wind the strip down over the front and round, each turn just to the right of the last, edges touching with no overlap. One line along it reads the answer, left to right. On a slightly thinner object, leave small even gaps between turns.` },
      pack(`Roll each strip up loosely and give it to its team${/^(a|an) /i.test(p.object) ? `, with ${p.object} if they won’t have one` : `; the clue tells them to find ${p.object}`}.`),
    ];
    case 'acrostic': {
      const hand = cutBy(p) === 'hand';
      const attach = (what: string, file: string) => `Cricut Print Then Cut: in Design Space upload ${what} and its cut file (step 3). The picture comes in too big (Make It then says the image is too large): set its width as shown beside the file, padlock locked. Line the two up, select both and click Attach (bottom of the Layers panel), so the cuts stay with the print: if they aren’t attached, Design Space prints ${what} and cuts on a separate, blank mat. Then print it from Design Space${file}.`;
      return [
        { id: 'board', title: 'Print the board', use: hand ? PRINT : PTC_PRINT, files: named(files, /-board\.(svg|png)$/), material: material(p, 'board'),
          text: `The board is the clues: numbered, a slit beside each, and the shaded column that reads down. ${hand ? 'Print each team’s board at 100% (no “fit to page”) on card.' : attach('each team’s board', ' on card')}` },
        { id: 'strips', title: 'Print the strips', use: hand ? PRINT : PTC_PRINT, files: named(files, /-strips(-\d+)?\.(svg|png)$/), material: material(p, 'strips'),
          text: `The strips are the words, one to a strip, with any decoys mixed in. ${hand ? 'Print each team’s strip sheets at 100% (no “fit to page”) on paper or thin card.' : attach('each strip sheet', ' on paper or thin card, one sheet at a time')}` },
        hand
          ? { id: 'cut', title: 'Cut them out', use: KNIFE, files: [], text: 'Cut out the board and every strip along their printed edges with a craft knife and steel ruler. Cut each slit along its dark line, right to both ends, so a strip slides through.' }
          : { id: 'cut', title: 'Cut them out', use: PTC_CUT, files: named(files, /-(board|strips(-\d+)?)-cut\.(svg|png)$/), text: 'Put each printed sheet on the mat: Design Space reads the marks and cuts the board’s outline and slits, or the strips. Each slit is a 1 mm opening: push out the thin sliver of card if it stays in.' },
        { id: 'check', title: 'Test it', files: [], check: 'read',
          text: 'Solve the clues and tuck the blank end of each word’s strip into the slit beside its clue, letters up, so the strip lies along its row. Read the shaded column top to bottom: it spells the answer. The decoy strips are left over.' },
        pack('Take the strips out, shuffle each team’s strips (decoys included) and put them in an envelope with that team’s board. Every team’s board and strips are different, so keep them together.'),
      ];
    }
    case 'sliceform': return [
      { id: 'cut', title: 'Cut the pieces', use: CUT, files: named(files, /-pieces(-\d+)?\.(svg|png)$/), material: material(p, 'pieces'),
        text: `Each pieces sheet is A4. Upload each to Cricut Design Space at 100% (${SLICEFORM_SHEET_MM.w} × ${SLICEFORM_SHEET_MM.h} mm), put an A4 sheet of card on the mat and cut it: light must only get through the holes. Use a fresh blade${p.marked ? '; draw the grey labels with a Cricut pen, or hide them (the notches cut in each strip’s left end say the same)' : ' and hide the grey label'}. The holes are small, so a Cricut Maker’s blade does best.` },
      { id: 'weed', title: 'Weed the holes', use: 'By hand: a weeding hook or pin', files: [], text: 'Push out every hole: a blocked hole is a missing bit of a letter in the shadow.' },
      { id: 'frame', title: 'Cut the frame', use: CUT, files: named(files, /-frame\.(svg|png)$/), material: material(p, 'pieces'),
        text: 'Cut the frame from the same card: a flat sheet with a slit for each strip. Push out the slits. Pieces you’ve already cut need only this: it fits any set cut for the same width, strips and card.' },
      { id: 'check', title: 'Test it', use: 'By hand, and a phone torch', files: [], check: 'read',
        text: `Slot the strips into the rails (the strips’ slots go down over the rails’ slots), tallest strips in the middle${p.marked ? ': seen from the torch, the strip with one notch nearest, then two, and so on, every notched end on the left' : ''}. Then line the strips up end to end and drop the frame over the top, flat, until it rests on the rails: each strip's ends sit against the ends of its slit, so no strip can slide sideways. If it won't go down, a strip is out of line. In a dim room, shine a phone torch at it from about ${SLICEFORM_TORCH_MM / 1000} m in front, level with the middle of the strips, and look at the shadow on a wall or white card just behind. ${p.marked ? 'If a letter is missing, check that strip’s place and notches' : 'Turn any strip that blocks the light round (end for end) until the whole word shows'}.` },
      pack(`Take it apart and bag each team’s set${p.marked ? '' : ': the strips look alike, which is the puzzle'}. Bag the frame with them. Tell players (in the checkpoint’s instruction or clue) to drop the frame over the built dome, and to bring a phone torch and shine it through the finished dome from about a metre away.`),
    ];
  }
}

/** What a team's puzzle is made from: ticked steps go out of date when it changes (its name or card choice doesn't count). */
export function makeFingerprint(p: MadePuzzle, variants: PuzzleVariant[], v: PuzzleVariant): string {
  const { id: _i, name: _n, stopId: _s, libraryId: _l, libraryAt: _a, materials: _m, ...design } = p as MadePuzzle & Record<string, unknown>;
  // A parcel's letter sides depend on every team's word; the rest on the team's own.
  // An acrostic's lists are each team's own: another team's changes don't make this one again.
  if (p.kind === 'acrostic') delete (design as Record<string, unknown>).words;
  const words = p.kind === 'parcel' ? variants.map((x) => [x.key, x.answer]) : [[v.key, v.answer, v.card ?? '', ...(p.kind === 'acrostic' ? [acrosticList(p, v)] : [])]];
  const s = stableJson({ design, words });
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
