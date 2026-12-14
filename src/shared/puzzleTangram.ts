// A QR tangram to make: the seven classic tangram pieces cut from a square whose face is the answer
// as a QR code (or a picture, like a jigsaw). The code only scans once the square is put back
// together; it's made with the highest error correction, so the thin cut lines don't spoil it.
// Players scan it with the app (Scan accepts a code that is the checkpoint's answer) or read the word
// with a phone camera, then type it. Each Builder team's code carries its own answer.
import QRCode from 'qrcode';
import { asPng, CUT, esc, fileSlug, n, puzzleFile, type PuzzleBase, type PuzzlePlace, type PuzzleVariant } from './puzzleKit';
import type { PrintableFile } from './types';
import { BLEED_MM, cutBy } from './cutMethod';
import { trimLine } from './puzzleJigsaw';

export interface TangramPuzzle extends PuzzleBase {
  kind: 'tangram';
  face: 'qr' | 'picture';
  picture?: string; // face 'picture': an /api/media/… address, web address or data URL
  sizeMm: number; // the square's side
  answerOnPicture: boolean; // face 'picture': print the answer across it
  guideLines: boolean; // also print the piece lines faintly, for cutting by hand
}

/** Up to Cricut Print Then Cut's narrower side, so the square prints and cuts in one go. */
export const TANGRAM_LIMITS = { minMm: 80, maxMm: 170 } as const;

type Pt = [number, number];
/** The seven pieces on a 4 × 4 square: two large triangles, a medium, two small, the square and the parallelogram. */
export const TANGRAM_PIECES: { name: string; pts: Pt[] }[] = [
  { name: 'large triangle', pts: [[0, 0], [4, 0], [2, 2]] },
  { name: 'large triangle', pts: [[0, 0], [2, 2], [0, 4]] },
  { name: 'medium triangle', pts: [[4, 2], [4, 4], [2, 4]] },
  { name: 'small triangle', pts: [[4, 0], [4, 2], [3, 1]] },
  { name: 'small triangle', pts: [[2, 2], [3, 3], [1, 3]] },
  { name: 'square', pts: [[3, 1], [4, 2], [3, 3], [2, 2]] },
  { name: 'parallelogram', pts: [[0, 4], [1, 3], [3, 3], [2, 4]] },
];
/** The cuts inside the square (its outline is cut separately): every edge between two pieces. */
const INNER_CUTS: [Pt, Pt][] = [[[0, 0], [3, 3]], [[4, 0], [0, 4]], [[4, 2], [2, 4]], [[3, 1], [4, 2]], [[1, 3], [3, 3]]];

export function tangramCuts(p: TangramPuzzle): string[] {
  const k = p.sizeMm / 4;
  return INNER_CUTS.map(([a, b]) => `M ${n(a[0] * k)} ${n(a[1] * k)} L ${n(b[0] * k)} ${n(b[1] * k)}`);
}

/** The QR code's modules for an answer (highest error correction). */
export function tangramQr(answer: string): { size: number; dark: (x: number, y: number) => boolean } {
  const qr = QRCode.create(answer, { errorCorrectionLevel: 'H' });
  return { size: qr.modules.size, dark: (x, y) => !!qr.modules.get(y, x) };
}

/**
 * Where the code sits: turned 45° (a diamond) and centred, its corners DIAMOND of the way from the
 * middle to each edge. Laid square, the tangram's corner-to-corner cuts would run through all three
 * finder squares (the big corner squares a scanner looks for first) and it wouldn't scan once cut.
 * As a diamond the finders sit wholly inside the two large triangles and the square piece, and the
 * long diagonal cuts run along the code's rows and columns rather than across them.
 */
const DIAMOND = 0.86;
/** The code's side, and its module, in mm. */
export function tangramModule(p: Pick<TangramPuzzle, 'sizeMm'>, answer: string): { side: number; module: number } {
  const side = (p.sizeMm / 2) * DIAMOND * Math.SQRT2;
  return { side, module: side / tangramQr(answer).size };
}

function qrFace(p: TangramPuzzle, answer: string): string {
  const qr = tangramQr(answer);
  const { side, module: cell } = tangramModule(p, answer);
  // Half a module off centre (the code has an odd number of modules), so the two long cuts run
  // between rows and columns of modules instead of through the middle of one.
  const o = (p.sizeMm - side) / 2 + cell / 2;
  const d: string[] = [];
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) {
      if (!qr.dark(x, y)) continue;
      // A hair wider than a module, so neighbours join with no white seams.
      d.push(`M${n(o + x * cell)} ${n(o + y * cell)}h${n(cell + 0.05)}v${n(cell + 0.05)}h${n(-cell - 0.05)}z`);
    }
  }
  const c = n(p.sizeMm / 2);
  return `<rect width="${p.sizeMm}" height="${p.sizeMm}" fill="#fff"/><path d="${d.join('')}" fill="#111" transform="rotate(45 ${c} ${c})"/>`;
}

function pictureFace(p: TangramPuzzle, answer: string, src?: string, b = 0): string {
  const img = src
    ? `<image href="${esc(src)}" xlink:href="${esc(src)}" x="${n(-b)}" y="${n(-b)}" width="${n(p.sizeMm + 2 * b)}" height="${n(p.sizeMm + 2 * b)}" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect width="${p.sizeMm}" height="${p.sizeMm}" fill="#e8e4da"/><text x="${n(p.sizeMm / 2)}" y="${n(p.sizeMm * 0.2)}" font-size="5" text-anchor="middle" font-family="Arial, sans-serif" fill="#777">Add a picture</text>`;
  if (!p.answerOnPicture || !answer) return img;
  const size = Math.min(p.sizeMm * 0.2, (p.sizeMm * 0.9) / Math.max(answer.length, 1) * 1.5);
  return `${img}<text x="${n(p.sizeMm / 2)}" y="${n(p.sizeMm / 2)}" font-size="${n(size)}" text-anchor="middle" dominant-baseline="central" font-family="Arial Black, Arial, Helvetica, sans-serif" font-weight="900" letter-spacing="${n(size * 0.08)}" fill="#fff" stroke="#111" stroke-width="${n(size * 0.06)}" paint-order="stroke" opacity="0.92">${esc(answer)}</text>`;
}

/** The square, plus `b` mm all round (the bleed): drawing stays in the square's own mm. */
const svgOpen = (mm: number, b = 0) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${n(mm + 2 * b)}mm" height="${n(mm + 2 * b)}mm" viewBox="${n(-b)} ${n(-b)} ${n(mm + 2 * b)} ${n(mm + 2 * b)}">`;
/** The bleed for "print, then cut", else none. */
const bleed = (p: TangramPuzzle) => (cutBy(p) === 'print' ? BLEED_MM : 0);

/** The square to print, at its exact size: the QR code (or the picture), and faint piece lines if asked. */
export function tangramPrintSvg(p: TangramPuzzle, variant: PuzzleVariant, picture?: string): string {
  const b = bleed(p);
  const face = p.face === 'qr' ? qrFace(p, variant.answer) : pictureFace(p, variant.answer, picture ?? p.picture, b);
  const guides = cutBy(p) === 'hand'
    ? `<g fill="none" stroke="${p.face === 'qr' ? '#d33' : '#fff'}" stroke-opacity="0.75" stroke-width="0.3">${tangramCuts(p).map((d) => `<path d="${d}"/>`).join('')}<rect x="0.15" y="0.15" width="${n(p.sizeMm - 0.3)}" height="${n(p.sizeMm - 0.3)}"/></g>`
    : '';
  return `${svgOpen(p.sizeMm, b)}
${face}
${guides}
${b ? trimLine(p.sizeMm, p.sizeMm, b) : ''}
</svg>`;
}

/** The Cricut cut file: the square and the five lines between its pieces, the same size as the print. */
export function tangramCutSvg(p: TangramPuzzle): string {
  const b = bleed(p);
  return `${svgOpen(p.sizeMm, b)}
<g id="cut">
${b ? `<rect x="${n(-b)}" y="${n(-b)}" width="${n(p.sizeMm + 2 * b)}" height="${n(p.sizeMm + 2 * b)}" ${CUT}/>` : ''}
<rect x="0" y="0" width="${p.sizeMm}" height="${p.sizeMm}" ${CUT}/>
${tangramCuts(p).map((d) => `<path d="${d}" ${CUT}/>`).join('\n')}
</g>
</svg>`;
}

/** The smallest module a phone reads reliably once the pieces are back together, mm. */
export const TANGRAM_MIN_MODULE_MM = 2.5;

export function tangramProblem(p: TangramPuzzle, variants: PuzzleVariant[]): string | null {
  if (p.face === 'picture') {
    if (!p.picture) return 'add a picture, or use the QR code face.';
    if (p.answerOnPicture) for (const v of variants) if (v.answer.length > 14) return `${v.name}’s answer is too long to print across the picture (at most 14 letters).`;
    return null;
  }
  for (const v of variants) {
    const { module } = tangramModule(p, v.answer);
    if (module < TANGRAM_MIN_MODULE_MM) return `${v.name}’s code is too fine to scan at ${p.sizeMm} mm: make the square bigger or the answer shorter.`;
  }
  return null;
}

export function tangramFiles(p: TangramPuzzle, variants: PuzzleVariant[], place: PuzzlePlace, pictures: Record<string, string>): PrintableFile[] {
  const picture = p.picture ? pictures[p.picture] ?? p.picture : undefined;
  const how = cutBy(p);
  const b = bleed(p);
  const size = `${p.sizeMm} × ${p.sizeMm} mm, 7 pieces${b ? `, printed ${p.sizeMm + 2 * b} mm square with a ${b} mm border` : ''}`;
  return variants.flatMap((v) => {
    const base = `${fileSlug(p.name)}-${fileSlug(v.name)}`;
    return [
      // A picture inside an SVG comes out black in Design Space: for Print Then Cut, a picture face is a PNG.
      ((f: PrintableFile) => how === 'printThenCut' && p.face !== 'qr' ? asPng(f) : f)(puzzleFile(place, `${p.name} · ${v.name} ${p.face === 'qr' ? 'QR code' : 'picture'}`, tangramPrintSvg(p, v, picture), `${base}-${p.face === 'qr' ? 'qr' : 'picture'}.svg`,
        how === 'printThenCut' && p.face !== 'qr' ? `${size}. Print Then Cut: upload this PNG to Design Space (Upload Image), check it is ${p.sizeMm} mm square, attach its pieces file and print it from there on card.`
          : `${size}. Print at 100% on card${p.face === 'qr' ? ' (matte, so the code doesn’t glare)' : ''}${how === 'hand' ? '; cut along the lines' : b ? '; trim along the grey line' : how === 'printThenCut' ? ', from Design Space with its pieces file (Print Then Cut)' : ''}.`, v.team)),
      ...(how === 'hand' ? [] : [puzzleFile(place, `${p.name} · ${v.name} pieces`, tangramCutSvg(p), `${base}-pieces.svg`, b ? `${size}. Cricut cut file, the size of the printed sheet: cut from the corner of the mat.` : `${size}. Cricut cut file: attach it to the ${p.face === 'qr' ? 'code' : 'picture'} for Print Then Cut.`, v.team)]),
    ];
  });
}
