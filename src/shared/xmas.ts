// The Christmas link mini-games: Cracker Snap, Fairy Light Untangler, Sleigh
// Route, Carol Chimes and Wrapping Paper Fold. Like the other puzzles, each is
// generated from the stop code and optional layout number. The server recreates
// the same board and checks the player's proof rather than trusting "solved".
import { rng, shuffled } from './random';
import type { Challenge, ChimesMelody, CrackerSpeed } from './types';

const clampInt = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/* ---------------- Cracker Snap ---------------- */

/**
 * A tension needle swings across a bar; PULL! while it is in the gold band.
 * Each pull has its own swing time and band, and the band narrows slightly.
 * The needle starts at the left end (0) when each pull begins.
 */
export interface CrackerPull {
  periodMs: number; // one full swing, left → right → left
  center: number; // 0–1 along the bar
  width: number; // 0–1
}

const CRACKER_PERIOD: Record<CrackerSpeed, number> = { slow: 2000, medium: 1600, fast: 1100 };
const CRACKER_BAND: Record<CrackerSpeed, number> = { slow: 0.32, medium: 0.3, fast: 0.27 };
export const CRACKER_SPEEDS: { value: CrackerSpeed; label: string }[] = [
  { value: 'slow', label: 'Slow' },
  { value: 'medium', label: 'Medium' },
  { value: 'fast', label: 'Fast' },
];

export function crackerPulls(c: Challenge): number {
  return clampInt(c.pulls, 2, 5, 3);
}

export function crackerSpeed(c: Challenge): CrackerSpeed {
  return c.speed === 'slow' || c.speed === 'fast' ? c.speed : 'medium';
}

export function crackerPlan(c: Challenge, key: string): CrackerPull[] {
  const n = crackerPulls(c);
  const speed = crackerSpeed(c);
  const r = rng(`cr:${key}:${n}:${speed}`);
  return Array.from({ length: n }, (_, i) => {
    const width = CRACKER_BAND[speed] * 0.95 ** i;
    const margin = 0.1;
    return {
      periodMs: Math.round(CRACKER_PERIOD[speed] * (0.9 + 0.2 * r())),
      width,
      center: margin + width / 2 + r() * (1 - 2 * margin - width),
    };
  });
}

/** Where the needle is (0–1) `ms` after the pull began. */
export function crackerNeedle(pull: CrackerPull, ms: number): number {
  return (1 - Math.cos((2 * Math.PI * ms) / pull.periodMs)) / 2;
}

export function crackerHit(pull: CrackerPull, ms: number): boolean {
  return isNum(ms) && ms >= 0 && ms <= 120_000 && Math.abs(crackerNeedle(pull, ms) - pull.center) <= pull.width / 2 + 1e-9;
}

/** The first moment in each pull that the needle is dead centre in the band. */
export function crackerSolution(plan: CrackerPull[]): number[] {
  return plan.map((p) => Math.round((p.periodMs * Math.acos(1 - 2 * p.center)) / (2 * Math.PI)));
}

/* ---------------- Fairy Light Untangler ---------------- */

export const MAX_LAYOUT_VARIANT = 999;

/** Layout zero preserves the original stop-code puzzle and existing proofs. */
export function layoutKey(key: string, variant: number): string {
  return variant === 0 ? key : `${key}:layout:${variant}`;
}

export function validLayoutVariant(variant: unknown): variant is number {
  return Number.isInteger(variant) && (variant as number) >= 0 && (variant as number) <= MAX_LAYOUT_VARIANT;
}

/**
 * The next layout number after `variant` whose puzzle looks different, for a
 * player's "New layout" button. `look` describes a layout's puzzle; if none of
 * the next 50 differ (a puzzle with few possible layouts), the next number is used.
 */
export function nextLayout(variant: number, look: (v: number) => string): number {
  const now = look(variant);
  let next = variant;
  for (let i = 0; i < 50; i++) {
    next = (next + 1) % (MAX_LAYOUT_VARIANT + 1);
    if (look(next) !== now) return next;
  }
  return (variant + 1) % (MAX_LAYOUT_VARIANT + 1);
}

/**
 * Bulbs joined by wires, drawn on a 0–100 square. The wires are a light string
 * (a loop) plus a few cross wires, made so that the bulbs around a circle in
 * the right order cross nowhere; the puzzle starts with the bulbs round the
 * circle in a scrambled order. Players may drag bulbs anywhere.
 */
export type Pt = [number, number];
export interface LightsPuzzle {
  edges: [number, number][];
  start: Pt[];
  solved: Pt[];
}

export const LIGHTS_MIN_GAP = 5; // bulbs closer than this count as on top of each other
export const LIGHTS_EDGE_GAP = 2.5; // a bulb this close to someone else's wire is "on" it

export function lightsBulbs(c: Challenge): number {
  return clampInt(c.bulbs, 6, 14, 8);
}

const circlePt = (k: number, n: number): Pt => {
  const a = (2 * Math.PI * k) / n - Math.PI / 2;
  return [+(50 + 38 * Math.cos(a)).toFixed(2), +(50 + 38 * Math.sin(a)).toFixed(2)];
};

export function lightsPuzzle(c: Challenge, key: string): LightsPuzzle {
  const n = lightsBulbs(c);
  const r = rng(`fl:${key}:${n}`);
  // Solved order round the circle: order[k] is the bulb at position k.
  const order = shuffled(Array.from({ length: n }, (_, i) => i), r);
  const at = new Map(order.map((b, k) => [b, k]));
  const edges: [number, number][] = order.map((b, k) => [b, order[(k + 1) % n]]);
  // Cross wires: some diagonals of a random triangulation of the polygon (never crossing).
  const diagonals: [number, number][] = [];
  const split = (poly: number[]) => {
    if (poly.length < 4) return;
    const k = 1 + Math.floor(r() * (poly.length - 2));
    if (k > 1) diagonals.push([poly[0], poly[k]]);
    if (k < poly.length - 2) diagonals.push([poly[k], poly[poly.length - 1]]);
    split(poly.slice(0, k + 1));
    split(poly.slice(k));
  };
  split(Array.from({ length: n }, (_, i) => i));
  const keep = diagonals.filter((_, i) => i === 0 || r() < 0.55);
  for (const [a, b] of keep) edges.push([order[a], order[b]]);
  const solved = Array.from({ length: n }, (_, b) => circlePt(at.get(b)!, n));
  // Scramble round the same circle until the string is properly tangled.
  let start = solved;
  for (let tries = 0; tries < 200; tries++) {
    const pos = shuffled(Array.from({ length: n }, (_, i) => i), r);
    const cand = Array.from({ length: n }, (_, b) => circlePt(pos[b], n));
    start = cand;
    if (lightsCrossings(edges, cand).size >= Math.min(4, n - 3)) break;
  }
  return { edges, start, solved };
}

function orient(a: Pt, b: Pt, c: Pt): number {
  const v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return Math.abs(v) < 1e-9 ? 0 : Math.sign(v);
}
function onSegment(a: Pt, b: Pt, p: Pt): boolean {
  return Math.min(a[0], b[0]) - 1e-9 <= p[0] && p[0] <= Math.max(a[0], b[0]) + 1e-9 && Math.min(a[1], b[1]) - 1e-9 <= p[1] && p[1] <= Math.max(a[1], b[1]) + 1e-9;
}
export function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  // Touching, or overlapping along a line, counts as crossing.
  return (o1 === 0 && onSegment(a, b, c)) || (o2 === 0 && onSegment(a, b, d)) || (o3 === 0 && onSegment(c, d, a)) || (o4 === 0 && onSegment(c, d, b));
}
function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** The indices of wires that cross another wire (or have a bulb sitting on them). */
export function lightsCrossings(edges: [number, number][], pts: Pt[]): Set<number> {
  const bad = new Set<number>();
  for (let i = 0; i < edges.length; i++) {
    const [a, b] = edges[i];
    for (let j = i + 1; j < edges.length; j++) {
      const [c, d] = edges[j];
      if (a === c || a === d || b === c || b === d) continue; // wires meeting at a bulb
      if (segmentsCross(pts[a], pts[b], pts[c], pts[d])) bad.add(i).add(j);
    }
    for (let k = 0; k < pts.length; k++) {
      if (k !== a && k !== b && distToSegment(pts[k], pts[a], pts[b]) < LIGHTS_EDGE_GAP) bad.add(i);
    }
  }
  return bad;
}

export function lightsValid(puzzle: LightsPuzzle, pts: unknown): boolean {
  if (!Array.isArray(pts) || pts.length !== puzzle.solved.length) return false;
  if (!pts.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => isNum(v) && v >= 0 && v <= 100))) return false;
  const P = pts as Pt[];
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) if (Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]) < LIGHTS_MIN_GAP) return false;
  return lightsCrossings(puzzle.edges, P).size === 0;
}

/* ---------------- Sleigh Route ---------------- */

/**
 * A grid of snowy roofs. The sleigh starts at the gate (top-left) and must
 * land on every open roof exactly once, one step up, down, left or right at a
 * time, finishing on the chimney. Snowy trees block some squares.
 */
export interface SleighBoard {
  n: number;
  blocked: number[];
  start: number;
  end: number; // the chimney
  route: number[]; // one solution (host only)
}

export function sleighSize(c: Challenge): number {
  return clampInt(c.size, 4, 6, 5);
}
export function sleighBlocked(c: Challenge): number {
  return clampInt(c.blocked, 0, 4, 2);
}

export function sleighNeighbours(cell: number, n: number): number[] {
  const x = cell % n, y = Math.floor(cell / n);
  const out: number[] = [];
  if (y > 0) out.push(cell - n);
  if (x < n - 1) out.push(cell + 1);
  if (y < n - 1) out.push(cell + n);
  if (x > 0) out.push(cell - 1);
  return out;
}

/** A route through every open cell from `start`, or null (depth-first, fewest-exits-first, with a step budget). */
function hamiltonPath(n: number, blocked: Set<number>, start: number, r: () => number): number[] | null {
  const total = n * n - blocked.size;
  const seen = new Set<number>([start]);
  const path = [start];
  let budget = 20_000;
  const exits = (c: number) => sleighNeighbours(c, n).filter((x) => !blocked.has(x) && !seen.has(x)).length;
  const go = (c: number): boolean => {
    if (path.length === total) return true;
    if (--budget < 0) return false;
    const next = shuffled(sleighNeighbours(c, n).filter((x) => !blocked.has(x) && !seen.has(x)), r).sort((a, b) => exits(a) - exits(b));
    for (const x of next) {
      seen.add(x);
      path.push(x);
      if (go(x)) return true;
      path.pop();
      seen.delete(x);
      if (budget < 0) return false;
    }
    return false;
  };
  return go(start) ? path : null;
}

const sleighCache = new Map<string, SleighBoard>();

export function sleighBoard(c: Challenge, key: string): SleighBoard {
  const id = `${key}:${sleighSize(c)}:${sleighBlocked(c)}`;
  let b = sleighCache.get(id);
  if (!b) {
    b = makeSleighBoard(c, key);
    if (sleighCache.size > 500) sleighCache.clear();
    sleighCache.set(id, b);
  }
  return { ...b, blocked: [...b.blocked], route: [...b.route] };
}

function makeSleighBoard(c: Challenge, key: string): SleighBoard {
  const n = sleighSize(c);
  const want = sleighBlocked(c);
  const r = rng(`sl:${key}:${n}:${want}`);
  for (let tries = 0; tries < 60; tries++) {
    const pool = shuffled(Array.from({ length: n * n - 1 }, (_, i) => i + 1), r);
    const blocked = new Set(pool.slice(0, want));
    // A route alternates light and dark squares from the gate (dark): the open
    // squares must be as many dark as light, or one more dark. Skip the rest.
    let dark = 0, light = 0;
    for (let i = 0; i < n * n; i++) if (!blocked.has(i)) ((i % n) + Math.floor(i / n)) % 2 ? light++ : dark++;
    if (dark - light !== 0 && dark - light !== 1) continue;
    const route = hamiltonPath(n, blocked, 0, r);
    // The chimney shouldn't sit right beside the gate: that's no flight at all.
    if (route && sleighNeighbours(0, n).indexOf(route[route.length - 1]) < 0) {
      return { n, blocked: [...blocked].sort((a, b) => a - b), start: 0, end: route[route.length - 1], route };
    }
  }
  const route = hamiltonPath(n, new Set(), 0, r)!; // an open grid always has one
  return { n, blocked: [], start: 0, end: route[route.length - 1], route };
}

/** Why a route isn't a full delivery yet, or '' if it is. */
export function sleighProblem(board: SleighBoard, path: unknown): string {
  if (!Array.isArray(path) || path.length === 0 || path[0] !== board.start) return 'Start at the gate.';
  const blocked = new Set(board.blocked);
  const seen = new Set<number>();
  for (let i = 0; i < path.length; i++) {
    const c = path[i];
    if (!Number.isInteger(c) || c < 0 || c >= board.n * board.n || blocked.has(c)) return 'The sleigh can’t land there.';
    if (seen.has(c)) return 'That roof already has its presents.';
    if (i > 0 && !sleighNeighbours(path[i - 1], board.n).includes(c)) return 'One roof at a time: up, down, left or right.';
    seen.add(c);
  }
  if (seen.size < board.n * board.n - board.blocked.length) return 'Some roofs are still waiting.';
  if (path[path.length - 1] !== board.end) return 'Every roof done, but the sleigh must finish on the chimney.';
  return '';
}

/* ---------------- Carol Chimes ---------------- */

/** Eight handbells, low G to high G. */
export const BELL_NOTES = ['G', 'A', 'B', 'C', 'D', 'E', 'F', 'G′'];
export const BELL_HZ = [196.0, 220.0, 246.94, 261.63, 293.66, 329.63, 349.23, 392.0];

// Each tune: its bells, and how long each note lasts in beats (1 a crotchet), so it plays as it's sung.
const MELODIES: Record<Exclude<ChimesMelody, 'random'>, { name: string; notes: number[]; beats: number[] }> = {
  // E E E, E E E, E G C D E, F F F F F E E E E E D D E D G
  jingle: { name: 'Jingle Bells', notes: [5, 5, 5, 5, 5, 5, 5, 7, 3, 4, 5, 6, 6, 6, 6, 6, 5, 5, 5, 5, 5, 4, 4, 5, 4, 7],
    beats: [1, 1, 2, 1, 1, 2, 1, 1, 1.5, 0.5, 4, 1, 1, 1.5, 0.5, 1, 1, 1, 0.5, 0.5, 1, 1, 1, 1, 2, 2] },
  // G F E D C D E C, D E F D E D C B C
  deck: { name: 'Deck the Halls', notes: [7, 6, 5, 4, 3, 4, 5, 3, 4, 5, 6, 4, 5, 4, 3, 2, 3],
    beats: [1.5, 0.5, 1, 1, 1, 1, 1, 1, 0.5, 0.5, 0.5, 0.5, 1.5, 0.5, 1, 1, 2] },
  // G C C D C B A A, A D D E D C B G, G E E F E D C A, G G A D B C
  wish: { name: 'We Wish You a Merry Christmas', notes: [0, 3, 3, 4, 3, 2, 1, 1, 1, 4, 4, 5, 4, 3, 2, 0, 0, 5, 5, 6, 5, 4, 3, 1, 0, 0, 1, 4, 2, 3],
    beats: [1, 1, 0.5, 0.5, 0.5, 0.5, 1, 1, 1, 1, 0.5, 0.5, 0.5, 0.5, 1, 1, 1, 1, 0.5, 0.5, 0.5, 0.5, 1, 1, 0.5, 0.5, 1, 1, 1, 3] },
  // On the first day of Christ-mas my true love sent to me: G G G C C C B C D E F D E
  twelve: { name: 'The Twelve Days of Christmas', notes: [0, 0, 0, 3, 3, 3, 2, 3, 4, 5, 6, 4, 5],
    beats: [0.5, 0.5, 1, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 2] },
  // Hark! the her-ald an-gels sing, Glo-ry to the new-born King: G C C B C E E D, G G G F E D E
  hark: { name: 'Hark! The Herald Angels Sing', notes: [0, 3, 3, 2, 3, 5, 5, 4, 7, 7, 7, 6, 5, 4, 5],
    beats: [1, 1, 1.5, 0.5, 1, 1, 1, 1, 1, 1, 1.5, 0.5, 1, 1, 2] },
  // O come, all ye faith-ful, joy-ful and tri-umph-ant: C C G C D G, E D E F E D
  faithful: { name: 'O Come, All Ye Faithful', notes: [3, 3, 0, 3, 4, 0, 5, 4, 5, 6, 5, 4],
    beats: [1, 2, 1, 1, 2, 2, 1, 1, 1, 1, 2, 1] },
};
const CAROLS = Object.keys(MELODIES) as Exclude<ChimesMelody, 'random'>[];
export const CHIMES_MELODIES: { value: ChimesMelody; label: string }[] = [
  ...CAROLS.map((value) => ({ value, label: MELODIES[value].name })),
  { value: 'random', label: 'Random tune' },
];
/** Whether a value is one of the tunes (for reading hunt files). */
export const isChimesMelody = (v: unknown): v is ChimesMelody => v === 'random' || CAROLS.includes(v as Exclude<ChimesMelody, 'random'>);

export function chimesLength(c: Challenge): number {
  return clampInt(c.notes, 4, 10, 6);
}
export function chimesMelody(c: Challenge): ChimesMelody {
  return isChimesMelody(c.melody) ? c.melody : 'jingle';
}
export function chimesMelodyName(c: Challenge): string {
  const m = chimesMelody(c);
  return m === 'random' ? 'a random tune' : MELODIES[m].name;
}

/** How long each note of the tune lasts, in beats (1 a crotchet): the carol's rhythm; a random tune's are even. */
export function chimesBeats(c: Challenge): number[] {
  const len = chimesLength(c);
  const m = chimesMelody(c);
  return m === 'random' ? Array(len).fill(1) : MELODIES[m].beats.slice(0, len);
}

/** The notes to ring back: the start of the carol, or a seeded tune (no note three times running). */
export function chimesTune(c: Challenge, key: string): number[] {
  const len = chimesLength(c);
  const m = chimesMelody(c);
  if (m !== 'random') return MELODIES[m].notes.slice(0, len);
  const r = rng(`ch:${key}:${len}`);
  const out: number[] = [];
  while (out.length < len) {
    const v = Math.floor(r() * BELL_HZ.length);
    if (out.length >= 2 && out[out.length - 1] === v && out[out.length - 2] === v) continue;
    out.push(v);
  }
  return out;
}

/* ---------------- Wrapping Paper Fold ---------------- */

/**
 * A square of paper with flaps sticking out from its sides. Folding a flap
 * lays it over the square, on top of everything folded before it. The picture
 * of the finished parcel shows which flap lies over which where they overlap;
 * fold them in an order that gives the same layers. Flaps that don't touch can
 * go in any order.
 */
export type WrapSide = 'top' | 'right' | 'bottom' | 'left';
export interface WrapFlap {
  side: WrapSide;
  at: number; // where the flap starts along its side (0–100)
  width: number; // along the side
  depth: number; // how far it reaches over the square when folded
}
export interface WrapPlan {
  flaps: WrapFlap[];
  stack: number[]; // the finished parcel, bottom → top
  over: [number, number][]; // [upper, lower] for every pair that overlaps
}
export const WRAP_SYMBOLS = ['★', '❄', '♥', '●', '▲', '◆'];
export const WRAP_NAMES = ['Star', 'Snowflake', 'Heart', 'Bauble', 'Tree', 'Diamond'];

export function wrapFlapCount(c: Challenge): number {
  return clampInt(c.flaps, 3, 6, 4);
}

/** The flap's rectangle when folded over the 0–100 square: [x0, y0, x1, y1]. */
export function wrapRect(f: WrapFlap): [number, number, number, number] {
  switch (f.side) {
    case 'left':
      return [0, f.at, f.depth, f.at + f.width];
    case 'right':
      return [100 - f.depth, f.at, 100, f.at + f.width];
    case 'top':
      return [f.at, 0, f.at + f.width, f.depth];
    case 'bottom':
      return [f.at, 100 - f.depth, f.at + f.width, 100];
  }
}

function overlaps(a: WrapFlap, b: WrapFlap): boolean {
  const [ax0, ay0, ax1, ay1] = wrapRect(a);
  const [bx0, by0, bx1, by1] = wrapRect(b);
  return Math.min(ax1, bx1) - Math.max(ax0, bx0) > 4 && Math.min(ay1, by1) - Math.max(ay0, by0) > 4;
}

export function wrapPlan(c: Challenge, key: string): WrapPlan {
  const n = wrapFlapCount(c);
  const r = rng(`wp:${key}:${n}`);
  const sides: WrapSide[] = ['top', 'right', 'bottom', 'left'];
  let flaps: WrapFlap[] = [];
  for (let tries = 0; tries < 80; tries++) {
    const order = [...shuffled(sides, r), ...shuffled(sides, r)].slice(0, n);
    flaps = order.map((side) => {
      const two = order.filter((s) => s === side).length === 2;
      const width = 18 + Math.round(r() * 8);
      return { side, at: two ? 0 : 50 - width / 2 + Math.round((r() - 0.5) * 30), width, depth: 55 + Math.round(r() * 30) };
    });
    // Two flaps on one side share it: one in each half.
    for (const side of sides) {
      const same = flaps.filter((f) => f.side === side);
      if (same.length === 2) {
        same[0].at = 25 - same[0].width / 2 + Math.round((r() - 0.5) * 10);
        same[1].at = 75 - same[1].width / 2 + Math.round((r() - 0.5) * 10);
      }
    }
    if (flaps.every((f, i) => flaps.some((g, j) => i !== j && overlaps(f, g)))) break;
  }
  const stack = shuffled(Array.from({ length: n }, (_, i) => i), r);
  const level = new Map(stack.map((f, i) => [f, i]));
  const over: [number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (!overlaps(flaps[i], flaps[j])) continue;
    over.push(level.get(i)! > level.get(j)! ? [i, j] : [j, i]);
  }
  return { flaps, stack, over };
}

/** The first pair a fold order gets the wrong way round, or null if it matches the parcel. */
export function wrapWrongPair(plan: WrapPlan, order: unknown): [number, number] | null {
  const n = plan.flaps.length;
  if (!Array.isArray(order) || order.length !== n || new Set(order).size !== n || !order.every((i) => Number.isInteger(i) && i >= 0 && i < n)) return [-1, -1];
  const pos = new Map((order as number[]).map((f, i) => [f, i]));
  return plan.over.find(([up, low]) => pos.get(up)! < pos.get(low)!) ?? null;
}
