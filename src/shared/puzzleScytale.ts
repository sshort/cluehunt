// A scytale to make: a long paper strip of letters that only reads when wound round an object of the
// right thickness (a pencil, a can, a drainpipe at the checkpoint…). Wound edge to edge on a rod,
// a strip of width w uses C / √(1 − (w/C)²) of its length per turn (C the circumference). The
// letters are spaced so a whole number of them, k, fill exactly one turn: every kth letter then
// lines up along the rod. One of those lines is the answer; the rest are random letters.
//
// A thinner object works too: players leave small gaps between the turns, which lengthens each turn
// until the letters line up again. A thicker one can't (the strip would have to overlap), so the
// organiser gives the thickest diameter. Long strips come in numbered pieces to tape end to end.
import { CUT, esc, fileSlug, forDesignSpace, LETTERS, n, puzzleFile, rng, type PuzzleBase, type PuzzlePlace, type PuzzleVariant } from './puzzleKit';
import { PRINT_THEN_CUT_MM } from './puzzleJigsaw';
import type { PrintableFile } from './types';
import { cutBy } from './cutMethod';

export interface ScytalePuzzle extends PuzzleBase {
  kind: 'scytale';
  diameterMm: number; // the object's diameter at its thickest
  object: string; // what to wind it round, as players read it: "a pencil", "the drainpipe by the door"
  stripMm?: number; // the strip's width; missing works one out from the diameter
}

export const SCYTALE_LIMITS = { minDiameter: 5, maxDiameter: 150, minStrip: 4, maxStrip: 30 } as const;

/** Things to wind it round, with their usual thickest diameter. */
export const SCYTALE_OBJECTS: { label: string; object: string; diameterMm: number }[] = [
  { label: 'Pencil', object: 'a pencil', diameterMm: 8 },
  { label: 'Broom handle', object: 'a broom handle', diameterMm: 25 },
  { label: 'Kitchen-roll tube', object: 'a kitchen-roll tube', diameterMm: 45 },
  { label: '330 ml drinks can', object: 'a drinks can', diameterMm: 66 },
  { label: 'Round drainpipe', object: 'the drainpipe', diameterMm: 68 },
];

/** How short each printed piece of strip is, to fit Print Then Cut's long side with a margin. */
const PIECE_MAX = PRINT_THEN_CUT_MM.h - 12;
/** The blank start of the strip, with "START" and what to wind it round. */
const LEADER = 26;

export interface ScytaleGeometry {
  circumference: number;
  width: number; // the strip's width, mm
  turn: number; // strip length per turn, mm
  perTurn: number; // k: letters per turn (lines round the rod)
  pitch: number; // mm between letters along the strip
  font: number; // letter size, mm
}

export function scytaleGeometry(p: Pick<ScytalePuzzle, 'diameterMm' | 'stripMm'>): ScytaleGeometry {
  const circumference = Math.PI * p.diameterMm;
  const width = Math.min(p.stripMm ?? Math.min(20, Math.max(5, Math.round(circumference * 0.09))), circumference * 0.45);
  const turn = circumference / Math.sqrt(1 - (width / circumference) ** 2);
  const perTurn = Math.max(2, Math.round(turn / 11));
  const pitch = turn / perTurn;
  return { circumference, width, turn, perTurn, pitch, font: Math.min(pitch * 0.72, width * 0.78) };
}

/** A variant's strip: its letters in order, and which line round the rod (0 … k−1) carries the answer. */
export function scytaleLetters(p: ScytalePuzzle, v: PuzzleVariant): { letters: string; line: number } {
  const { perTurn } = scytaleGeometry(p);
  const rand = rng(`${p.seed}:${v.key}:scytale`);
  const line = Math.floor(rand() * perTurn);
  let out = '';
  for (let i = 0; i < v.answer.length * perTurn; i++) out += i % perTurn === line ? v.answer[Math.floor(i / perTurn)] : LETTERS[Math.floor(rand() * 26)];
  return { letters: out, line };
}

/**
 * What players see wound on a rod of another diameter, edges touching (the answer's line, from its
 * first letter): the letters within half a letter of that line on each turn. The right thickness
 * reads the answer; a thicker rod drifts off the line within a few turns.
 */
export function scytaleRead(p: ScytalePuzzle, v: PuzzleVariant, diameterMm: number): string {
  const g = scytaleGeometry(p);
  const { letters, line } = scytaleLetters(p, v);
  const c = Math.PI * diameterMm;
  if (g.width >= c) return '';
  const turn = c / Math.sqrt(1 - (g.width / c) ** 2);
  const at = (i: number) => (((i + 0.5) * g.pitch) % turn) / turn; // fraction round the rod
  const start = at(line);
  let out = '';
  for (let t = 0; t < v.answer.length; t++) {
    // On turn t, the letter nearest the line's angle.
    let best = -1;
    let gap = Infinity;
    for (let i = 0; i < letters.length; i++) {
      const s = (i + 0.5) * g.pitch;
      if (Math.floor(s / turn) !== t) continue;
      const d = Math.abs(at(i) - start);
      const dd = Math.min(d, 1 - d) * turn;
      if (dd < gap) { gap = dd; best = i; }
    }
    out += best >= 0 && gap <= g.pitch / 2 ? letters[best] : '·';
  }
  return out;
}

export interface ScytalePiece {
  from: number; // the first letter's index
  count: number; // letters on it
  leader: boolean; // the first piece starts with the blank leader
  length: number; // mm
}

/** The strip cut into pieces short enough to print and cut, each ending between two letters. */
export function scytalePieces(p: ScytalePuzzle, v: PuzzleVariant): ScytalePiece[] {
  const g = scytaleGeometry(p);
  const total = v.answer.length * g.perTurn;
  const out: ScytalePiece[] = [];
  let i = 0;
  while (i < total || !out.length) {
    const leader = !out.length;
    const room = Math.max(1, Math.floor((PIECE_MAX - (leader ? LEADER : 0)) / g.pitch));
    const count = Math.min(room, total - i);
    out.push({ from: i, count, leader, length: (leader ? LEADER : 0) + count * g.pitch });
    i += count;
  }
  return out;
}

/** Pieces side by side on Print Then Cut sheets (portrait), as many sheets as it takes. */
function sheets(p: ScytalePuzzle, v: PuzzleVariant): ScytalePiece[][] {
  const g = scytaleGeometry(p);
  const perSheet = Math.max(1, Math.floor((PRINT_THEN_CUT_MM.w - 10) / (g.width + 6)));
  const pieces = scytalePieces(p, v);
  const out: ScytalePiece[][] = [];
  for (let i = 0; i < pieces.length; i += perSheet) out.push(pieces.slice(i, i + perSheet));
  return out;
}

const TOP = 9; // room above each piece for its number
const sheetOpen = () => `<svg xmlns="http://www.w3.org/2000/svg" width="${PRINT_THEN_CUT_MM.w}mm" height="${PRINT_THEN_CUT_MM.h}mm" viewBox="0 0 ${PRINT_THEN_CUT_MM.w} ${PRINT_THEN_CUT_MM.h}">`;
const pieceX = (g: ScytaleGeometry, i: number) => 5 + i * (g.width + 6);

/** One sheet to print: each piece's outline (faint), its letters upright from top to bottom, and its number above it. */
export function scytalePrintSvg(p: ScytalePuzzle, v: PuzzleVariant, sheet: number): string {
  const g = scytaleGeometry(p);
  const { letters } = scytaleLetters(p, v);
  const all = scytalePieces(p, v);
  const parts: string[] = []; // outlines and labels
  const glyphs: string[] = []; // the strip's letters
  sheets(p, v)[sheet]?.forEach((piece, col) => {
    const x = pieceX(g, col);
    const no = all.indexOf(piece) + 1;
    const mid = x + g.width / 2;
    parts.push(`<rect x="${n(x)}" y="${TOP}" width="${n(g.width)}" height="${n(piece.length)}" fill="#fffdf5" stroke="#c6d3cb" stroke-width="0.3"/>`);
    parts.push(`<text x="${n(mid)}" y="${TOP - 2.5}" font-size="3" text-anchor="middle" fill="#8a948f" font-family="Arial, sans-serif">${all.length > 1 ? `${no}/${all.length}` : ''}</text>`);
    let y = TOP;
    if (piece.leader) {
      parts.push(`<text transform="translate(${n(mid)} ${n(TOP + LEADER / 2)}) rotate(90)" font-size="${n(Math.min(3.2, g.width * 0.42))}" text-anchor="middle" dominant-baseline="central" fill="#8a948f" font-family="Arial, sans-serif">START · ${esc(p.object.toUpperCase().slice(0, 28))}</text>`);
      parts.push(`<path d="M ${n(x)} ${n(TOP + LEADER)} h ${n(g.width)}" stroke="#c6d3cb" stroke-width="0.3" stroke-dasharray="1 1"/>`);
      y += LEADER;
    }
    for (let i = 0; i < piece.count; i++) {
      glyphs.push(`<text x="${n(mid)}" y="${n(y + (i + 0.5) * g.pitch)}">${letters[piece.from + i]}</text>`);
    }
  });
  return `${sheetOpen()}
<rect width="${PRINT_THEN_CUT_MM.w}" height="${PRINT_THEN_CUT_MM.h}" fill="#fff"/>
${parts.join('\n')}
<g fill="#152d26" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${n(g.font)}" text-anchor="middle" dominant-baseline="central">
${glyphs.join('\n')}
</g>
<text x="${PRINT_THEN_CUT_MM.w - 4}" y="${PRINT_THEN_CUT_MM.h - 3}" font-size="2.6" text-anchor="end" fill="#8a948f" font-family="Arial, sans-serif">${esc(`${p.name} · ${v.name} · sheet ${sheet + 1}`)}</text>
</svg>`;
}

/** The matching Cricut cut file: one rectangle per piece. */
export function scytaleCutSvg(p: ScytalePuzzle, v: PuzzleVariant, sheet: number): string {
  const g = scytaleGeometry(p);
  const rects = (sheets(p, v)[sheet] ?? []).map((piece, col) => `<rect x="${n(pieceX(g, col))}" y="${TOP}" width="${n(g.width)}" height="${n(piece.length)}" ${CUT}/>`);
  return `${sheetOpen()}
<g id="cut">
${rects.join('\n')}
</g>
</svg>`;
}

export const scytaleSheetCount = (p: ScytalePuzzle, v: PuzzleVariant) => sheets(p, v).length;

export function scytaleProblem(p: ScytalePuzzle, variants: PuzzleVariant[]): string | null {
  if (!p.object.trim()) return 'say what players wind it round.';
  const g = scytaleGeometry(p);
  if (g.font < 3) return 'the letters would be too small to read: make the strip wider, or use a thicker object.';
  for (const v of variants) if (v.answer.length > 20) return `${v.name}’s answer is too long (at most 20 letters: the strip goes round once per letter).`;
  return null;
}

export function scytaleFiles(p: ScytalePuzzle, variants: PuzzleVariant[], place: PuzzlePlace): PrintableFile[] {
  const g = scytaleGeometry(p);
  return variants.flatMap((v) => {
    const base = `${fileSlug(p.name)}-${fileSlug(v.name)}`;
    const count = scytaleSheetCount(p, v);
    const pieces = scytalePieces(p, v).length;
    const total = Math.round(scytalePieces(p, v).reduce((t, x) => t + x.length, 0));
    return Array.from({ length: count }, (_, s) => {
      const of = count > 1 ? ` (sheet ${s + 1} of ${count})` : '';
      return [
        ((f: PrintableFile) => cutBy(p) === 'hand' ? f : forDesignSpace(f))(puzzleFile(place, `${p.name} · ${v.name} strip${of}`, scytalePrintSvg(p, v, s), `${base}-strip${count > 1 ? `-${s + 1}` : ''}.svg`,
          `A ${Math.round(g.width)} mm strip, ${total} mm long${pieces > 1 ? ` in ${pieces} pieces to tape end to end, in number order` : ''}, to wind round ${p.object} (${p.diameterMm} mm). ${cutBy(p) === 'hand' ? 'Print at 100%' : 'Print it from Design Space, with its cut lines attached,'} on plain paper (about 90 gsm).`, v.team)),
        ...(cutBy(p) === 'hand' ? [] : [puzzleFile(place, `${p.name} · ${v.name} strip cut file${of}`, scytaleCutSvg(p, v, s), `${base}-strip${count > 1 ? `-${s + 1}` : ''}-cut.svg`, 'Cricut cut file: attach it to the strip sheet for Print Then Cut, or cut the strips with a craft knife and ruler.', v.team)]),
      ];
    }).flat();
  });
}
