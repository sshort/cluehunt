// A jigsaw to make: a picture printed at an exact size, and a Cricut cut file of classic tab-and-blank
// pieces the same size (Print Then Cut, or print it and cut by hand along printed lines). The answer
// is printed across the picture, so it only reads once the jigsaw is done. Each Builder team's
// variant has its own piece shapes (pieces from two tables don't fit together) and its own answer.
import { CUT, esc, fileSlug, n, puzzleFile, rng, type PuzzleBase, type PuzzlePlace, type PuzzleVariant } from './puzzleKit';
import type { PrintableFile } from './types';

export interface JigsawPuzzle extends PuzzleBase {
  kind: 'jigsaw';
  picture?: string; // an /api/media/… address, web address or data URL
  rows: number; // 2–10
  cols: number; // 2–10
  widthMm: number; // 50–250
  heightMm: number; // 50–250
  answerOnPicture: boolean; // print the answer across the picture (else players find it another way, e.g. on the back)
  guideLines: boolean; // also print the piece lines faintly, for cutting by hand
}

export const JIGSAW_LIMITS = { minPieces: 2, maxPieces: 10, minMm: 50, maxMm: 250 } as const;
/** Cricut Print Then Cut's largest printable area (portrait), mm. */
export const PRINT_THEN_CUT_MM = { w: 171, h: 235 } as const;

type Pt = [number, number];

/**
 * One edge between two pieces, from a to b: a curve with a tab that bulges to one side. The shape
 * (after Draradech's jigsaw generator) has a little random jitter so no two edges match.
 */
function edgePath(a: Pt, b: Pt, flip: number, rand: () => number, first: boolean): string {
  const t = 0.1; // tab size
  const j = () => (rand() * 2 - 1) * 0.04; // jitter
  const [aa, bb, cc, dd, ee] = [j(), j(), j(), j(), j()];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  const at = (l: number, w: number): string => {
    const x = a[0] + ux * l * len - uy * w * len * flip;
    const y = a[1] + uy * l * len + ux * w * len * flip;
    return `${n(x)} ${n(y)}`;
  };
  return `${first ? `M ${at(0, 0)} ` : ''}C ${at(0.2, aa)} ${at(0.5 + bb + dd, -t + cc)} ${at(0.5 - t + bb, t + cc)} C ${at(0.5 - 2 * t + bb - dd, 3 * t + cc)} ${at(0.5 + 2 * t + bb - dd, 3 * t + cc)} ${at(0.5 + t + bb, t + cc)} C ${at(0.5 + bb + dd, -t + cc)} ${at(0.8, ee)} ${at(1, 0)}`;
}

/** The inside piece lines of a variant: one path per row line and per column line. */
export function jigsawCuts(p: JigsawPuzzle, variant: PuzzleVariant): string[] {
  const rand = rng(`${p.seed}:${variant.key}:jigsaw`);
  const cw = p.widthMm / p.cols;
  const ch = p.heightMm / p.rows;
  const paths: string[] = [];
  for (let r = 1; r < p.rows; r++) paths.push(Array.from({ length: p.cols }, (_, c) => edgePath([c * cw, r * ch], [(c + 1) * cw, r * ch], rand() < 0.5 ? 1 : -1, rand, c === 0)).join(' '));
  for (let c = 1; c < p.cols; c++) paths.push(Array.from({ length: p.rows }, (_, r) => edgePath([c * cw, r * ch], [c * cw, (r + 1) * ch], rand() < 0.5 ? 1 : -1, rand, r === 0)).join(' '));
  return paths;
}

const svgOpen = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`;

/** The answer across the middle of the picture: big, white with a dark outline, readable on any picture. */
function answerText(p: JigsawPuzzle, answer: string): string {
  const size = Math.min(p.heightMm * 0.22, (p.widthMm * 0.9) / Math.max(answer.length, 1) * 1.5);
  return `<text x="${n(p.widthMm / 2)}" y="${n(p.heightMm / 2)}" font-size="${n(size)}" text-anchor="middle" dominant-baseline="central" font-family="Arial Black, Arial, Helvetica, sans-serif" font-weight="900" letter-spacing="${n(size * 0.08)}" fill="#fff" stroke="#111" stroke-width="${n(size * 0.06)}" paint-order="stroke" opacity="0.92">${esc(answer)}</text>`;
}

/** The picture to print, at its exact size, with the answer across it (and faint piece lines, if asked). */
export function jigsawPrintSvg(p: JigsawPuzzle, variant: PuzzleVariant, picture?: string): string {
  const src = picture ?? p.picture;
  const img = src
    ? `<image href="${esc(src)}" xlink:href="${esc(src)}" x="0" y="0" width="${p.widthMm}" height="${p.heightMm}" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect width="${p.widthMm}" height="${p.heightMm}" fill="#e8e4da"/><text x="${n(p.widthMm / 2)}" y="${n(p.heightMm * 0.2)}" font-size="5" text-anchor="middle" font-family="Arial, sans-serif" fill="#777">Add a picture</text>`;
  const guides = p.guideLines ? `<g fill="none" stroke="#fff" stroke-opacity="0.75" stroke-width="0.3">${jigsawCuts(p, variant).map((d) => `<path d="${d}"/>`).join('')}<rect x="0.15" y="0.15" width="${n(p.widthMm - 0.3)}" height="${n(p.heightMm - 0.3)}"/></g>` : '';
  return `${svgOpen(p.widthMm, p.heightMm)}
${img}
${p.answerOnPicture && variant.answer ? answerText(p, variant.answer) : ''}
${guides}
</svg>`;
}

/** The Cricut cut file: the outline and every piece line, the same size as the print. */
export function jigsawCutSvg(p: JigsawPuzzle, variant: PuzzleVariant): string {
  return `${svgOpen(p.widthMm, p.heightMm)}
<g id="cut">
<rect x="0" y="0" width="${p.widthMm}" height="${p.heightMm}" ${CUT}/>
${jigsawCuts(p, variant).map((d) => `<path d="${d}" ${CUT}/>`).join('\n')}
</g>
</svg>`;
}

export function jigsawProblem(p: JigsawPuzzle, variants: PuzzleVariant[]): string | null {
  if (!p.picture) return 'add a picture.';
  if (p.answerOnPicture) for (const v of variants) if (v.answer.length > 14) return `${v.name}’s answer is too long to print across the picture (at most 14 letters).`;
  return null;
}

/** Whether the jigsaw fits Cricut Print Then Cut (either way round). */
export function fitsPrintThenCut(p: JigsawPuzzle): boolean {
  const [a, b] = [Math.max(p.widthMm, p.heightMm), Math.min(p.widthMm, p.heightMm)];
  return a <= PRINT_THEN_CUT_MM.h && b <= PRINT_THEN_CUT_MM.w;
}

export function jigsawFiles(p: JigsawPuzzle, variants: PuzzleVariant[], place: PuzzlePlace, pictures: Record<string, string>): PrintableFile[] {
  const picture = p.picture ? pictures[p.picture] ?? p.picture : undefined;
  const size = `${p.widthMm} × ${p.heightMm} mm, ${p.rows * p.cols} pieces`;
  return variants.flatMap((v) => {
    const base = `${fileSlug(p.name)}-${fileSlug(v.name)}`;
    return [
      puzzleFile(place, `${p.name} · ${v.name} picture`, jigsawPrintSvg(p, v, picture), `${base}-picture.svg`, `${size}. Print at 100% on sticker paper and stick it onto the backing card${p.guideLines ? ', then cut along the white lines' : ''}.`, v.team),
      puzzleFile(place, `${p.name} · ${v.name} pieces`, jigsawCutSvg(p, v), `${base}-pieces.svg`, `${size}. Cricut cut file: attach it to the picture for Print Then Cut, and cut the sticker and its backing card together.`, v.team),
    ];
  });
}
