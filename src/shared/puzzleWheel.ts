// A cipher wheel to make: two card discs joined at the centre by a paper fastener (brad). The big
// outer disc has A–Z round its edge; the smaller inner disc has a scrambled alphabet and a ★. A
// message card gives the key ("turn the ★ to K") and the coded answer: players find each code
// letter on the inner disc and read the outer letter beside it. Each Builder team's variant has its
// own scrambled disc and key, so another team's wheel decodes nonsense.
import { CUT, esc, fileSlug, forDesignSpace, LETTERS, n, puzzleFile, rng, type PuzzleBase, type PuzzlePlace, type PuzzleVariant } from './puzzleKit';
import type { PrintableFile } from './types';
import { cutBy } from './cutMethod';

export interface CipherWheelPuzzle extends PuzzleBase {
  kind: 'cipherWheel';
  sizeMm: number; // the outer disc's diameter, 80–200 mm
  clue?: string; // a line for the message card, e.g. "Santa's secret word"
}

export const WHEEL_LIMITS = { minMm: 80, maxMm: 200, maxAnswer: 20 } as const;

export interface WheelLayout {
  inner: string[]; // the inner disc's letters, slot 0 (under the ★) first, clockwise
  key: number; // the outer slot the ★ turns to (0 = A)
  code: string; // the answer, coded
}

/** A variant's scrambled inner ring, key and coded answer. */
export function wheelLayout(p: CipherWheelPuzzle, variant: PuzzleVariant): WheelLayout {
  const rand = rng(`${p.seed}:${variant.key}:wheel`);
  const inner = LETTERS.split('');
  for (let i = inner.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [inner[i], inner[j]] = [inner[j], inner[i]];
  }
  const key = 1 + Math.floor(rand() * 25);
  // Inner slot j sits beside outer slot (j + key) % 26, so outer letter p is coded by inner slot (p - key).
  const code = variant.answer.split('').map((ch) => inner[(LETTERS.indexOf(ch) - key + 26) % 26]).join('');
  return { inner, key, code };
}

/** Decode a code with a layout: the player's side, for tests and the preview. */
export function wheelDecode(layout: WheelLayout, code: string): string {
  return code.split('').map((ch) => LETTERS[(layout.inner.indexOf(ch) + layout.key) % 26]).join('');
}

const FONT = 'font-family="Arial, Helvetica, sans-serif" font-weight="700"';

/** The discs' sizes, in mm. */
export function wheelGeometry(p: CipherWheelPuzzle) {
  const R = p.sizeMm / 2; // outer disc
  const r = R * 0.7; // inner disc
  return { R, r, hole: 2.2, gap: 6 };
}

/** One disc's ring of letters, ticks between them, centred on (cx, cy). */
function ring(cx: number, cy: number, radius: number, letters: string[], size: number, tick: [number, number]): string {
  const parts: string[] = [];
  letters.forEach((ch, i) => {
    const a = (i * 360) / 26;
    parts.push(`<text x="${n(cx)}" y="${n(cy - radius)}" font-size="${n(size)}" text-anchor="middle" dominant-baseline="central" ${FONT} fill="#111" transform="rotate(${n(a)} ${n(cx)} ${n(cy)})">${ch}</text>`);
    const t = a + 180 / 26;
    parts.push(`<line x1="${n(cx)}" y1="${n(cy - tick[0])}" x2="${n(cx)}" y2="${n(cy - tick[1])}" stroke="#999" stroke-width="0.25" transform="rotate(${n(t)} ${n(cx)} ${n(cy)})"/>`);
  });
  return parts.join('\n');
}

const svgOpen = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}mm" height="${n(h)}mm" viewBox="0 0 ${n(w)} ${n(h)}">`;

/** Both discs side by side, outer then inner: print it, then cut along the circles (or use the cut file). */
export function wheelPrintSvg(p: CipherWheelPuzzle, variant: PuzzleVariant): string {
  const { R, r, hole, gap } = wheelGeometry(p);
  const { inner } = wheelLayout(p, variant);
  const W = R * 2 + r * 2 + gap * 3;
  const H = R * 2 + gap * 2;
  const [ox, oy] = [gap + R, gap + R];
  const [ix, iy] = [gap * 2 + R * 2 + r, gap + R];
  const outerSize = R * 0.13;
  const innerSize = r * 0.15;
  return `${svgOpen(W, H)}
<circle cx="${n(ox)}" cy="${n(oy)}" r="${n(R)}" fill="#fff" stroke="#111" stroke-width="0.3"/>
<circle cx="${n(ox)}" cy="${n(oy)}" r="${n(r + 0.6)}" fill="#f3efe6" stroke="#bbb" stroke-width="0.2"/>
${ring(ox, oy, R - outerSize * 0.95, LETTERS.split(''), outerSize, [R, r + 0.6])}
<circle cx="${n(ox)}" cy="${n(oy)}" r="${n(hole)}" fill="none" stroke="#111" stroke-width="0.3"/>
<text x="${n(ox)}" y="${n(oy + R * 0.35)}" font-size="${n(R * 0.06)}" text-anchor="middle" font-family="Arial, sans-serif" fill="#777">${esc(`${p.name} · ${variant.name}`)}</text>
<circle cx="${n(ix)}" cy="${n(iy)}" r="${n(r)}" fill="#fff" stroke="#111" stroke-width="0.3"/>
${ring(ix, iy, r - innerSize * 0.95, inner, innerSize, [r, r - innerSize * 1.9])}
<text x="${n(ix)}" y="${n(iy - r + innerSize * 2.6)}" font-size="${n(innerSize * 1.1)}" text-anchor="middle" dominant-baseline="central" fill="#b8860b">★</text>
<circle cx="${n(ix)}" cy="${n(iy)}" r="${n(hole)}" fill="none" stroke="#111" stroke-width="0.3"/>
</svg>`;
}

/** The Cricut cut file: both discs' circles and centre holes, laid out as in the print. */
export function wheelCutSvg(p: CipherWheelPuzzle): string {
  const { R, r, hole, gap } = wheelGeometry(p);
  const W = R * 2 + r * 2 + gap * 3;
  const H = R * 2 + gap * 2;
  const [ox, oy] = [gap + R, gap + R];
  const [ix, iy] = [gap * 2 + R * 2 + r, gap + R];
  return `${svgOpen(W, H)}
<g id="cut">
<circle cx="${n(ox)}" cy="${n(oy)}" r="${n(R)}" ${CUT}/>
<circle cx="${n(ox)}" cy="${n(oy)}" r="${n(hole)}" ${CUT}/>
<circle cx="${n(ix)}" cy="${n(iy)}" r="${n(r)}" ${CUT}/>
<circle cx="${n(ix)}" cy="${n(iy)}" r="${n(hole)}" ${CUT}/>
</g>
</svg>`;
}

/** The message card, 120 × 70 mm: the key and the coded answer, in boxes. */
export function wheelCardSvg(p: CipherWheelPuzzle, variant: PuzzleVariant): string {
  const { key, code } = wheelLayout(p, variant);
  const W = 120;
  const H = 70;
  const box = Math.min(9, (W - 16) / Math.max(code.length, 1));
  const left = (W - box * code.length) / 2;
  const boxes = code.split('').map((ch, i) => `<rect x="${n(left + i * box)}" y="34" width="${n(box)}" height="${n(box)}" fill="#fff" stroke="#111" stroke-width="0.3"/><text x="${n(left + i * box + box / 2)}" y="${n(34 + box / 2)}" font-size="${n(box * 0.6)}" text-anchor="middle" dominant-baseline="central" ${FONT} fill="#111">${ch}</text><rect x="${n(left + i * box)}" y="${n(36 + box)}" width="${n(box)}" height="${n(box)}" fill="none" stroke="#bbb" stroke-width="0.25" stroke-dasharray="1 0.8"/>`);
  return `${svgOpen(W, H)}
<rect x="0.2" y="0.2" width="${W - 0.4}" height="${H - 0.4}" rx="3" fill="#fffdf6" stroke="#111" stroke-width="0.3"/>
<text x="${W / 2}" y="10" font-size="5" text-anchor="middle" ${FONT} fill="#111">${esc(p.clue?.trim() || 'Secret message')}</text>
<text x="${W / 2}" y="19" font-size="3.6" text-anchor="middle" font-family="Arial, sans-serif" fill="#333">Turn the inner disc until its ★ points at <tspan font-weight="700" font-size="4.6">${LETTERS[key]}</tspan></text>
<text x="${W / 2}" y="25.5" font-size="3" text-anchor="middle" font-family="Arial, sans-serif" fill="#555">Find each letter on the inner disc; write the outer letter beside it below.</text>
${boxes.join('\n')}
<text x="${W - 4}" y="${H - 3}" font-size="2.4" text-anchor="end" font-family="Arial, sans-serif" fill="#999">${esc(`${p.name} · ${variant.name}`)}</text>
</svg>`;
}

export function wheelProblem(_p: CipherWheelPuzzle, variants: PuzzleVariant[]): string | null {
  for (const v of variants) if (v.answer.length > WHEEL_LIMITS.maxAnswer) return `${v.name}’s answer is too long for the message card (at most ${WHEEL_LIMITS.maxAnswer} letters).`;
  return null;
}

export function wheelFiles(p: CipherWheelPuzzle, variants: PuzzleVariant[], place: PuzzlePlace): PrintableFile[] {
  const { R, r } = wheelGeometry(p);
  return variants.flatMap((v) => {
    const base = `${fileSlug(p.name)}-${fileSlug(v.name)}`;
    return [
      ((f: PrintableFile) => cutBy(p) === 'hand' ? f : forDesignSpace(f))(puzzleFile(place, `${p.name} · ${v.name} wheel`, wheelPrintSvg(p, v), `${base}-wheel.svg`,
        `Discs ${n(R * 2)} mm and ${n(r * 2)} mm. ${cutBy(p) === 'hand' ? 'Print at 100% on white card' : 'Print it from Design Space on white card, with the wheel’s cut lines attached'}; join at the centre with a paper fastener.`, v.team)),
      puzzleFile(place, `${p.name} · ${v.name} message card`, wheelCardSvg(p, v), `${base}-card.svg`, '120 × 70 mm. The key and the coded answer.', v.team),
    ];
  }).concat(variants.length && cutBy(p) !== 'hand' ? [puzzleFile(place, `${p.name} · wheel cut file`, wheelCutSvg(p), `${fileSlug(p.name)}-wheel-cut.svg`, 'Cricut cut file for every wheel: two circles and their centre holes. Attach it to a wheel print for Print Then Cut.')] : []);
}
