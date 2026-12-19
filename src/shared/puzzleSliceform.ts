// A sliceform to make: card strips slotted into low crossing rails to build a dome, squared up by a
// flat frame dropped over the top. Each strip is
// full of small square holes. Shine a torch through it from about a metre in front and light gets
// through only where every strip has a hole: the answer, lit up in the dark shadow on a wall or card
// behind it. On its own a strip is just random holes (the letters hide among decoys), and every strip
// is symmetric, so it slots in either way round; only the right way lets the word through.
//
// Geometry (mm): x across the strips (0 … width), z up from the table, depth from the torch. Strip j
// stands TORCH + j × GAP from the torch (j = 0 nearest). The letters are a 5 × 7 dot font laid out on
// the back strip's plane; each strip's holes are those cells scaled towards the torch (a torch is a
// point, not the sun), so every cell of the answer lines up through all the strips.
import { CUT, esc, fileSlug, n, puzzleFile, rng, type PuzzleBase, type PuzzlePlace, type PuzzleVariant } from './puzzleKit';
import type { PrintableFile } from './types';

export interface SliceformPuzzle extends PuzzleBase {
  kind: 'sliceform';
  widthMm: number; // the strips' length, 100–160
  strips: number; // strips one behind the other, 4–8
  cardMm: number; // the card's thickness: the slots are a little wider
  marked?: boolean; // easier: notches cut in each strip's left end say where it goes and which way round
}

export const SLICEFORM_LIMITS = { minMm: 100, maxMm: 160, minStrips: 4, maxStrips: 8, minCard: 0.2, maxCard: 1, minGsm: 150, maxGsm: 750 } as const;

/** Card given by weight: about 0.4 mm at 300 gsm. Makers vary, so a measured thickness is better. */
export const sliceformMmFromGsm = (gsm: number) =>
  Math.round(Math.min(SLICEFORM_LIMITS.maxCard, Math.max(SLICEFORM_LIMITS.minCard, gsm / 750)) * 100) / 100;
/** And back, to the nearest 10 gsm: what card that thick roughly weighs. */
export const sliceformGsmFromMm = (mm: number) => Math.round((mm * 750) / 10) * 10;

/** Where the torch goes: this far in front of the nearest strip, level with the middle of the letters. */
export const SLICEFORM_TORCH_MM = 1000;
/** The cut sheets: A4 card. Nothing is printed, so they needn't fit Print Then Cut. */
export const SLICEFORM_SHEET_MM = { w: 210, h: 297 } as const;
const GAP = 12; // between strips
const RAIL = 14; // the crossing rails' height
const RAIL_END = 8; // rails run this far past the front and back strips
/**
 * The frame: flat card that drops over the built dome and rests on the rails' tops, one slit per strip.
 * Slot joints hinge, so on their own the strips and rails rack sideways like a folding sliceform; each
 * slit is the strip's length plus END_PLAY, so the strip's ends butt against its ends and every strip
 * keeps its place across. Its sides run SIDE past the strips' ends; its slits are SLIT_PLAY wider
 * than the slots, to drop over the strips easily (front to back only tilts a strip, which barely shows).
 */
export const SLICEFORM_FRAME = { side: 8, endPlay: 0.3, slitPlay: 0.4 } as const;
const BRIDGE = 1; // card left between neighbouring holes
const DECOYS = 0.75; // the chance a dot that isn't part of the answer is a hole in a strip (but one that blocks it)
const MIN_CELL = 4; // narrowest letter dot, mm
const ROW = 4.5; // a letter dot's height, mm: letters are 7 rows tall at every width

// 5 × 7 capitals, rows top to bottom.
const FONT: Record<string, string> = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01111 10000 10000 10000 10000 10000 01111', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01111 10000 10000 10011 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '11111 00100 00100 00100 00100 00100 11111', J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
};

export interface SliceformGeometry {
  width: number;
  strips: number;
  low: number; // the dome's height at its ends
  rise: number; // and how much higher its middle is
  slot: number; // slot width
  rails: number[]; // the crossing rails' x
  railLength: number;
  frameWidth: number; // the frame across, past both ends of the strips
  z0: number; // the letters' bottom and top
  z1: number;
  torchZ: number; // the torch's height: the middle of the letters
}

export function sliceformGeometry(p: Pick<SliceformPuzzle, 'widthMm' | 'strips' | 'cardMm'>): SliceformGeometry {
  const width = p.widthMm;
  const z0 = RAIL + 3;
  const z1 = z0 + 7 * ROW;
  const low = Math.ceil(z1 + 4);
  const count = Math.max(2, Math.ceil((width - 16) / 40) + 1);
  const rails = Array.from({ length: count }, (_, i) => 8 + ((width - 16) * i) / (count - 1));
  return { width, strips: p.strips, low, rise: Math.round(width * 0.2), slot: p.cardMm + 0.15, rails, railLength: (p.strips - 1) * GAP + RAIL_END * 2, frameWidth: width + 2 * SLICEFORM_FRAME.side, z0, z1, torchZ: (z0 + z1) / 2 };
}

/** Strip j's top edge at x: a dome across the strips and from front to back. */
export function sliceformTop(g: SliceformGeometry, j: number, x: number): number {
  const u = (x - g.width / 2) / (g.width / 2);
  const v = (j - (g.strips - 1) / 2) / ((g.strips - 1) / 2 + 1);
  return g.low + g.rise * Math.max(0, 1 - u * u - v * v);
}

/** The most letters that fit, with dots at least MIN_CELL wide. */
export const sliceformMaxLetters = (widthMm: number) => Math.floor(((widthMm - 20) / MIN_CELL + 1) / 6);

export interface SliceformLayout {
  g: SliceformGeometry;
  cols: number; // dot columns (6 per letter, less the last gap)
  cell: { w: number; h: number; x0: number }; // a dot's size on the back strip, and the first one's x
  word: boolean[][]; // [col][row]: part of the answer
  holes: boolean[][][]; // [strip][col][row]
}

/**
 * A variant's holes. Every strip has a hole at every dot of the answer. Each other dot has one strip,
 * picked at random, that blocks it (so it stays dark), and is a hole in each of the rest by chance.
 */
export function sliceformLayout(p: SliceformPuzzle, v: PuzzleVariant): SliceformLayout {
  const g = sliceformGeometry(p);
  const letters = [...v.answer].filter((c) => FONT[c]);
  const cols = Math.max(1, letters.length * 6 - 1);
  const w = (g.width - 20) / cols;
  const word = Array.from({ length: cols }, (_, c) => Array.from({ length: 7 }, (_, r) => c % 6 !== 5 && FONT[letters[Math.floor(c / 6)]]?.split(' ')[r][c % 6] === '1'));
  const rand = rng(`${p.seed}:${v.key}:sliceform`);
  const holes = Array.from({ length: g.strips }, () => Array.from({ length: cols }, () => Array<boolean>(7).fill(false)));
  for (let c = 0; c < cols; c++) for (let r = 0; r < 7; r++) {
    const blocker = word[c][r] ? -1 : Math.floor(rand() * g.strips);
    for (let j = 0; j < g.strips; j++) holes[j][c][r] = word[c][r] || (j !== blocker && rand() < DECOYS);
  }
  return { g, cols, cell: { w, h: (g.z1 - g.z0) / 7, x0: (g.width - cols * w) / 2 }, word, holes };
}

/** How much strip j's holes shrink towards the torch from the back strip's. */
const scale = (g: SliceformGeometry, j: number) => (SLICEFORM_TORCH_MM + j * GAP) / (SLICEFORM_TORCH_MM + (g.strips - 1) * GAP);

/** Strip j's holes, in its own coordinates (x across, z up), as [x, z, w, h]. */
export function sliceformHoles(l: SliceformLayout, j: number): [number, number, number, number][] {
  const { g, cell } = l;
  const s = scale(g, j);
  const out: [number, number, number, number][] = [];
  for (let c = 0; c < l.cols; c++) for (let r = 0; r < 7; r++) {
    if (!l.holes[j][c][r]) continue;
    const X = cell.x0 + c * cell.w, Z = g.z0 + (6 - r) * cell.h; // the dot on the back strip, bottom left
    const x = g.width / 2 + (X - g.width / 2) * s, z = g.torchZ + (Z - g.torchZ) * s;
    out.push([x + BRIDGE / 2, z + BRIDGE / 2, cell.w * s - BRIDGE, cell.h * s - BRIDGE]);
  }
  return out;
}

/**
 * What the shadow shows: for each dot of the layout, how much of it the torch lights (0 … 1), through
 * every strip. `flipped` strips went in the wrong way round (their holes mirrored); `torch` moves the
 * torch (mm across, mm up, and its distance).
 */
export function sliceformLight(l: SliceformLayout, opts: ShadowOptions = {}): number[][] {
  const { g, cell } = l;
  const flipped = new Set(opts.flipped ?? []);
  const holes = l.holes.map((_, j) => sliceformHoles(l, j));
  const lx = g.width / 2 + (opts.torch?.dx ?? 0), lz = g.torchZ + (opts.torch?.dz ?? 0), ly = -(opts.torch?.distance ?? SLICEFORM_TORCH_MM);
  const back = (g.strips - 1) * GAP;
  const K = 5;
  return Array.from({ length: l.cols }, (_, c) => Array.from({ length: 7 }, (_, r) => {
    let lit = 0;
    // Rays from the torch through a grid of points across this dot on the back strip.
    for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) {
      const X = cell.x0 + (c + (a + 0.5) / K) * cell.w, Z = g.z0 + (6 + (b + 0.5) / K - r) * cell.h;
      if (holes.every((hs, j) => {
        const t = (j * GAP - ly) / (back - ly);
        let x = lx + (X - lx) * t;
        const z = lz + (Z - lz) * t;
        if (flipped.has(j)) x = g.width - x;
        return hs.some(([hx, hz, hw, hh]) => x > hx && x < hx + hw && z > hz && z < hz + hh);
      })) lit++;
    }
    return lit / (K * K);
  }));
}

export interface ShadowOptions { flipped?: number[]; torch?: { dx?: number; dz?: number; distance?: number } }

/** Which dots show as light: a tenth of the dot lit is a clear bright spot in the dark shadow (nothing else gets any). */
export const sliceformShadow = (l: SliceformLayout, opts: ShadowOptions = {}): boolean[][] => sliceformLight(l, opts).map((col) => col.map((x) => x >= 0.1));

/** The letters the shadow spells: each letter whose dots all match, or "·". */
export function sliceformRead(l: SliceformLayout, lit: boolean[][], answer: string): string {
  return [...answer].map((ch, i) => {
    for (let c = i * 6; c < i * 6 + 5; c++) for (let r = 0; r < 7; r++) if (lit[c]?.[r] !== l.word[c]?.[r]) return '·';
    return ch;
  }).join('');
}

/* ---------------- pieces and sheets ---------------- */

interface Piece { kind: 'strip' | 'rail'; index: number; w: number; h: number; x: number; y: number; sheet: number; turned?: boolean }

/** A marked strip's notches: V cuts in its left end, as many as its place from the torch (1 nearest). */
const NOTCH = { depth: 3, half: 1.25, pitch: 4.5, below: 5 } as const;
export function sliceformNotches(g: SliceformGeometry, j: number): number[] {
  const top = sliceformTop(g, j, 0);
  return Array.from({ length: j + 1 }, (_, k) => top - NOTCH.below - k * NOTCH.pitch);
}

/**
 * A narrow V at the mouth of every slot, so pieces find their way together: this much wider each side,
 * narrowing over this depth (mm). The rails' Vs line a strip up front to back, the strips' line the
 * rails up across; below the V a slot is its own snug width.
 */
const LEAD_IN = { flare: 0.6, depth: 1.5 } as const;

/** Strip j's outline (with its slots from the bottom, each with a V lead-in, and notches if marked), as an SVG path at (ox, oy), top left. */
function stripPath(g: SliceformGeometry, j: number, ox: number, oy: number, h: number, marked = false): string {
  const Y = (z: number) => n(oy + h - z);
  const d: string[] = [`M ${n(ox)} ${Y(0)}`];
  for (const rx of g.rails) {
    const a = ox + rx - g.slot / 2, b = ox + rx + g.slot / 2;
    d.push(`H ${n(a - LEAD_IN.flare)} L ${n(a)} ${Y(LEAD_IN.depth)} V ${Y(RAIL / 2)} H ${n(b)} V ${Y(LEAD_IN.depth)} L ${n(b + LEAD_IN.flare)} ${Y(0)}`);
  }
  d.push(`H ${n(ox + g.width)} V ${Y(sliceformTop(g, j, g.width))}`);
  for (let x = g.width - 2; x > 0; x -= 2) d.push(`L ${n(ox + x)} ${Y(sliceformTop(g, j, x))}`);
  d.push(`L ${n(ox)} ${Y(sliceformTop(g, j, 0))}`);
  if (marked) for (const z of sliceformNotches(g, j)) d.push(`L ${n(ox)} ${Y(z + NOTCH.half)} L ${n(ox + NOTCH.depth)} ${Y(z)} L ${n(ox)} ${Y(z - NOTCH.half)}`);
  d.push('Z');
  return d.join(' ');
}

/** A rail's outline, with its slots from one long edge (each with a V lead-in, as the strips'); turned stands it on end (its slots open to the left). */
export function sliceformRailPath(g: SliceformGeometry, ox: number, oy: number, turned = false): string {
  const pts: [number, number][] = [[0, RAIL], [g.railLength, RAIL], [g.railLength, 0]];
  for (let j = g.strips - 1; j >= 0; j--) {
    const y = RAIL_END + j * GAP;
    const a = y + g.slot / 2, b = y - g.slot / 2;
    pts.push([a + LEAD_IN.flare, 0], [a, LEAD_IN.depth], [a, RAIL / 2], [b, RAIL / 2], [b, LEAD_IN.depth], [b - LEAD_IN.flare, 0]);
  }
  pts.push([0, 0]);
  const at = ([u, v]: [number, number]) => (turned ? `${n(ox + v)} ${n(oy + u)}` : `${n(ox + u)} ${n(oy + v)}`);
  return `M ${pts.map(at).join(' L ')} Z`;
}

/**
 * The frame's outline and slits, at (ox, oy), top left: across is x (the strips' length), down is
 * front to back, strip 0's slit nearest the top. It's the rails' length front to back, so it sits
 * square on them.
 */
export function sliceformFramePath(g: SliceformGeometry, ox: number, oy: number): string {
  const { side, endPlay, slitPlay } = SLICEFORM_FRAME;
  const d = [`M ${n(ox)} ${n(oy)} h ${n(g.frameWidth)} v ${n(g.railLength)} h ${n(-g.frameWidth)} Z`];
  const half = (g.slot + slitPlay) / 2, len = g.width + endPlay;
  for (let j = 0; j < g.strips; j++) {
    const y = oy + RAIL_END + j * GAP;
    d.push(`M ${n(ox + side - endPlay / 2)} ${n(y - half)} h ${n(len)} v ${n(2 * half)} h ${n(-len)} Z`);
  }
  return d.join(' ');
}

/** How high the frame sits: on the rails' tops. A marked strip's notches stay above it. */
export const SLICEFORM_FRAME_Z = RAIL;

/**
 * Every piece on A4 sheets: the strips in rows, then each rail stood on end in the space beside a
 * row of strips when it fits there (one a row, so the rails spread over the sheets and stay clear of
 * the sheet's edge), or else in rows of its own.
 */
function packed(g: SliceformGeometry): Piece[] {
  const W = SLICEFORM_SHEET_MM.w, H = SLICEFORM_SHEET_MM.h, M = 6, GAPM = 5;
  const out: Piece[] = [];
  const rows: { sheet: number; y: number; h: number; x: number; rail?: boolean }[] = [];
  let sheet = 0, x = M, y = M, row = 0;
  const flow = (it: Omit<Piece, 'x' | 'y' | 'sheet'>) => {
    if (x > M && x + it.w > W - M) { x = M; y += row + GAPM; row = 0; }
    if (y + it.h > H - M) { sheet++; x = M; y = M; row = 0; }
    out.push({ ...it, x, y, sheet });
    if (x === M) rows.push({ sheet, y, h: it.h, x: 0 });
    const r = rows[rows.length - 1];
    x += it.w + GAPM;
    r.x = x;
    r.h = Math.max(r.h, it.h);
    row = Math.max(row, it.h);
  };
  const stripH = Math.ceil(g.low + g.rise);
  for (let j = 0; j < g.strips; j++) flow({ kind: 'strip', index: j, w: g.width, h: stripH });
  g.rails.forEach((_, i) => {
    const r = rows.find((r) => !r.rail && r.x + RAIL <= W - M && g.railLength <= r.h);
    if (!r) return flow({ kind: 'rail', index: i, w: g.railLength, h: RAIL });
    out.push({ kind: 'rail', index: i, w: RAIL, h: g.railLength, x: r.x, y: r.y, sheet: r.sheet, turned: true });
    r.x += RAIL + GAPM;
    r.rail = true;
  });
  return out;
}

export const sliceformSheetCount = (p: SliceformPuzzle) => Math.max(...packed(sliceformGeometry(p)).map((x) => x.sheet)) + 1;

const sheetOpen = () => `<svg xmlns="http://www.w3.org/2000/svg" width="${SLICEFORM_SHEET_MM.w}mm" height="${SLICEFORM_SHEET_MM.h}mm" viewBox="0 0 ${SLICEFORM_SHEET_MM.w} ${SLICEFORM_SHEET_MM.h}">`;

function pieceShapes(l: SliceformLayout, piece: Piece, marked = false): string {
  const { g } = l;
  if (piece.kind === 'rail') return sliceformRailPath(g, piece.x, piece.y, piece.turned);
  const holes = sliceformHoles(l, piece.index).map(([x, z, w, h]) => {
    const X = piece.x + x, Y = piece.y + piece.h - z - h;
    return `M ${n(X)} ${n(Y)} h ${n(w)} v ${n(h)} h ${n(-w)} Z`;
  });
  return [stripPath(g, piece.index, piece.x, piece.y, piece.h, marked), ...holes].join(' ');
}

/**
 * One sheet's Cricut cut file: every outline, slot and hole in red. Marked strips have notches cut in
 * their left end (strip 1, nearest the torch, has one), which work on black card with no pen, and a
 * grey label (a Cricut pen draws it, or hide it) saying the same.
 */
export function sliceformCutSvg(p: SliceformPuzzle, v: PuzzleVariant, sheet: number): string {
  const l = sliceformLayout(p, v);
  const pieces = packed(l.g).filter((x) => x.sheet === sheet);
  const labels = p.marked ? pieces.filter((x) => x.kind === 'strip').map((x) => `<text x="${n(x.x + 5)}" y="${n(x.y + x.h - 2)}">${x.index + 1} · ◀ NOTCHES LEFT · TORCH SIDE</text>`) : [];
  return `${sheetOpen()}
<g id="cut">
${pieces.map((x) => `<path d="${pieceShapes(l, x, p.marked)}" ${CUT}/>`).join('\n')}
</g>
<g id="label" fill="#8a948f" font-family="Arial, sans-serif" font-size="2.6">
${labels.join('\n')}
<text x="${SLICEFORM_SHEET_MM.w - 4}" y="${SLICEFORM_SHEET_MM.h - 3}" text-anchor="end">${esc(`${p.name} · ${v.name} · sheet ${sheet + 1}`)}</text>
</g>
</svg>`;
}

/**
 * The frame's own Cricut cut file, on an A4 sheet of its own: a separate file, so it can be cut for
 * pieces already made (it fits any set cut for the same width, strips and card).
 */
export function sliceformFrameSvg(p: SliceformPuzzle, v: PuzzleVariant): string {
  const g = sliceformGeometry(p);
  const ox = (SLICEFORM_SHEET_MM.w - g.frameWidth) / 2, oy = 20;
  return `${sheetOpen()}
<g id="cut">
<path d="${sliceformFramePath(g, ox, oy)}" ${CUT}/>
</g>
<g id="label" fill="#8a948f" font-family="Arial, sans-serif" font-size="2.6">
<text x="${n(ox)}" y="${n(oy - 3)}">FRAME · drop it over the built dome, flat, onto the rails (either way round)</text>
<text x="${SLICEFORM_SHEET_MM.w - 4}" y="${SLICEFORM_SHEET_MM.h - 3}" text-anchor="end">${esc(`${p.name} · ${v.name} · frame`)}</text>
</g>
</svg>`;
}

/** The same sheet as the card will look once cut: dark pieces with their holes, for the preview. */
export function sliceformSheetPreviewSvg(p: SliceformPuzzle, v: PuzzleVariant, sheet: number): string {
  const l = sliceformLayout(p, v);
  const pieces = packed(l.g).filter((x) => x.sheet === sheet);
  return `${sheetOpen()}
<rect width="${SLICEFORM_SHEET_MM.w}" height="${SLICEFORM_SHEET_MM.h}" fill="#fff"/>
${pieces.map((x) => `<path d="${pieceShapes(l, x, p.marked)}" fill="#24302b" fill-rule="evenodd"/>`).join('\n')}
</svg>`;
}

/** What players see: the shadow on a wall behind, with the torch where it should be (or moved). */
export function sliceformShadowSvg(p: SliceformPuzzle, v: PuzzleVariant, opts: ShadowOptions = {}): string {
  const l = sliceformLayout(p, v);
  const { g, cell } = l;
  const lit = sliceformLight(l, opts);
  const H = g.low + g.rise + 8;
  const back = g.strips - 1;
  const dome: string[] = [];
  for (let x = 0; x <= g.width; x += 2) dome.push(`${n(x)},${n(H - Math.max(...Array.from({ length: g.strips }, (_, j) => sliceformTop(g, j, x))))}`);
  const dots: string[] = [];
  for (let c = 0; c < l.cols; c++) for (let r = 0; r < 7; r++) if (lit[c][r] > 0.04) {
    const s = scale(g, back);
    dots.push(`<rect x="${n(cell.x0 + c * cell.w + BRIDGE / 2 / s)}" y="${n(H - (g.z0 + (7 - r) * cell.h) + BRIDGE / 2 / s)}" width="${n(cell.w - BRIDGE / s)}" height="${n(cell.h - BRIDGE / s)}" opacity="${n(Math.min(1, lit[c][r] * 1.6))}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -6 ${n(g.width + 24)} ${n(H + 6)}">
<rect x="-12" y="-6" width="${n(g.width + 24)}" height="${n(H + 6)}" fill="#efe9d8"/>
<polygon points="0,${n(H)} ${dome.join(' ')} ${n(g.width)},${n(H)}" fill="#2a2a26"/>
<g fill="#fff7c8">${dots.join('')}</g>
</svg>`;
}

/* ---------------- checks and files ---------------- */

export function sliceformProblem(p: SliceformPuzzle, variants: PuzzleVariant[]): string | null {
  const most = sliceformMaxLetters(p.widthMm);
  for (const v of variants) if (v.answer.length > most) return `${v.name}’s answer is too long: at ${p.widthMm} mm wide it fits ${most} letters. Make it wider, or the answer shorter.`;
  return null;
}

export function sliceformFiles(p: SliceformPuzzle, variants: PuzzleVariant[], place: PuzzlePlace): PrintableFile[] {
  const count = sliceformSheetCount(p);
  const g = sliceformGeometry(p);
  return variants.flatMap((v) => {
    const base = `${fileSlug(p.name)}-${fileSlug(v.name)}`;
    const card = `${p.materials?.pieces ? 'card' : 'black card'}, ${p.cardMm} mm thick${p.materials?.pieces ? '' : ` (about ${sliceformGsmFromMm(p.cardMm)} gsm)`}`;
    return [
      ...Array.from({ length: count }, (_, s) => {
        const of = count > 1 ? ` (sheet ${s + 1} of ${count})` : '';
        return puzzleFile(place, `${p.name} · ${v.name} pieces${of}`, sliceformCutSvg(p, v, s), `${base}-pieces${count > 1 ? `-${s + 1}` : ''}.svg`,
          `Cricut cut file: ${g.strips} strips full of holes and ${g.rails.length} slotted rails${of ? ', across all the sheets' : ''}. Cut from ${card}.`, v.team);
      }),
      puzzleFile(place, `${p.name} · ${v.name} frame`, sliceformFrameSvg(p, v), `${base}-frame.svg`,
        `Cricut cut file: the flat frame that drops over the built dome and keeps every strip in its place across (${n(g.frameWidth)} × ${n(g.railLength)} mm). A file of its own, so it can be cut for pieces already made. Cut from ${card}.`, v.team),
    ];
  });
}
