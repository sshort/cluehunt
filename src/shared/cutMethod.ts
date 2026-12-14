// How a puzzle that's both printed and cut gets cut: on a Cricut from the mat's corner (print, stick
// if it's a sticker, then cut: no registration marks, so any size up to the mat), Cricut Print Then
// Cut (Design Space prints registration marks and cuts round them: exact, up to 165 × 228 mm, leaving room for its bleed) or by
// hand (lines printed to cut along). Kinds that are only cut, or only printed, have no choice.
import type { MadePuzzle } from './puzzles';

export type CutBy = 'print' | 'printThenCut' | 'hand';
export const CUT_BYS: CutBy[] = ['print', 'printThenCut', 'hand'];
/** Extra picture printed all round for "print, then cut", so a cut a little off still has picture to its edge. */
export const BLEED_MM = 5;

export interface CutChoice { key: CutBy; label: string; blurb: string }

/** The ways this kind can be cut, the default first; none when there's no choice. */
export function cutChoices(p: MadePuzzle): CutChoice[] {
  const ptc = (what: string): CutChoice => ({ key: 'printThenCut', label: 'Print Then Cut', blurb: `Design Space prints ${what} with registration marks, then the Cricut reads them and cuts exactly round it. Up to 165 × 228 mm (Design Space’s 171 × 235 mm, less its bleed).` });
  if (p.kind === 'jigsaw') return [
    { key: 'print', label: 'Print, stick, cut', blurb: `Print the picture ${BLEED_MM} mm bigger all round on sticker paper, stick it to the board, then cut it on the Cricut from the corner of the mat. No marks to read through the sticker, and any size up to the mat. A jigsaw’s cuts needn’t line up with the picture, so a millimetre or two off doesn’t show.` },
    ptc('the picture'),
    { key: 'hand', label: 'By hand', blurb: 'The piece lines are printed on the picture: cut along them with a craft knife. No Cricut.' },
  ];
  if (p.kind === 'tangram') return [
    ptc(p.face === 'qr' ? 'the code' : 'the picture'),
    { key: 'print', label: 'Print, then cut', blurb: `Print it ${BLEED_MM} mm bigger all round on card, then cut it on the Cricut from the corner of the mat: for a tangram bigger than Print Then Cut takes. The pieces still make the square; the ${p.face === 'qr' ? 'code' : 'picture'} may sit a millimetre or two off centre.` },
    { key: 'hand', label: 'By hand', blurb: 'The piece lines are printed on the square: cut along them with a craft knife and steel ruler. No Cricut.' },
  ];
  if (p.kind === 'cipherWheel') return [ptc('the wheel'), { key: 'hand', label: 'By hand', blurb: 'Cut the two discs out along their printed edges with a circle cutter or scissors. No Cricut.' }];
  if (p.kind === 'acrostic') return [ptc('the board and strips'), { key: 'hand', label: 'By hand', blurb: 'Cut the board and strips out along their printed edges with a craft knife and steel ruler, and cut each printed slit. No Cricut.' }];
  if (p.kind === 'scytale') return [ptc('the strips'), { key: 'hand', label: 'By hand', blurb: 'Cut the strips out along their printed edges with a craft knife and steel ruler. No Cricut.' }];
  return [];
}

/** How it's cut: the organiser's choice, else the kind's default (older jigsaws and tangrams with printed piece lines: by hand). */
export function cutBy(p: MadePuzzle): CutBy | null {
  const choices = cutChoices(p);
  if (!choices.length) return null;
  const chosen = (p as { cutBy?: CutBy }).cutBy;
  if (chosen && choices.some((c) => c.key === chosen)) return chosen;
  if ((p.kind === 'jigsaw' || p.kind === 'tangram') && p.guideLines) return 'hand';
  return choices[0].key;
}
