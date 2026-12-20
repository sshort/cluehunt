// Challenges: what a stop's QR / NFC link opens before the stop counts as found
// through. Each puzzle is generated from the stop code (same for every team) and
// the player sends back a "proof" (their moves). The engine replays the proof to
// check it, so the client is never trusted to just say "solved".
import { rng } from './random';
import * as X from './xmas';
import type { Challenge, ChallengeKind, MarbleDir } from './types';

export const CHALLENGE_KINDS: { kind: ChallengeKind; name: string; blurb: string }[] = [
  { kind: 'button', name: 'Hold button', blurb: 'Press and hold a big on-screen button for a few seconds' },
  { kind: 'switches', name: 'Switch puzzle', blurb: 'A row of switches; each flips its neighbours too. Turn them all on' },
  { kind: 'jigsaw', name: 'Jigsaw', blurb: 'Tap two tiles to swap them until the picture is whole' },
  { kind: 'sequence', name: 'Sequence game', blurb: 'Watch the lights, then repeat the pattern. It grows each round' },
  { kind: 'marble', name: 'Marble run', blurb: 'Tilt the phone or use the arrows to roll a marble through the maze' },
  { kind: 'cipher', name: 'Cipher wheel', blurb: 'Turn a letter wheel to decode a secret word, then type it' },
  { kind: 'dial', name: 'Safe dial', blurb: 'Turn a safe dial and set each number of the combination' },
  { kind: 'cryptex', name: 'Cryptex', blurb: 'Turn letter rings to set a secret word and open the lock' },
  { kind: 'rhythm', name: 'Rhythm knock', blurb: 'Listen to a knock pattern, then tap it back' },
  { kind: 'scratch', name: 'Scratch card', blurb: 'Rub away the covering to reveal and enter a hidden code' },
  { kind: 'compass', name: 'Compass lock', blurb: 'Face the target bearing and hold steady for three seconds' },
  { kind: 'steady', name: 'Steady hand', blurb: 'Keep a rolling ball inside the centre ring for three seconds' },
  { kind: 'shake', name: 'Shake to charge', blurb: 'Shake the phone or tap to charge a device' },
  { kind: 'activity', name: 'Activity', blurb: 'A game or activity that isn’t in the app (dominoes, a quiz, a craft): the phone says what to do, and players tap “We’ve done it” when they’ve finished' },
  // Christmas set
  { kind: 'cracker', name: 'Cracker Snap', blurb: 'Pull the cracker while the swinging needle is in the gold band, one pull at a time' },
  { kind: 'lights', name: 'Fairy Light Untangler', blurb: 'Drag the bulbs until none of the wires cross' },
  { kind: 'sleigh', name: 'Sleigh Route', blurb: 'Fly the sleigh over every roof once, ending on the chimney' },
  { kind: 'chimes', name: 'Carol Chimes', blurb: 'Listen to the handbells play a carol, then ring it back' },
  { kind: 'wrapping', name: 'Wrapping Paper Fold', blurb: 'Fold the flaps in the right order to match the finished parcel' },
];

/** The Christmas mini-games, for grouping in the Builder. */
export const XMAS_KINDS: ChallengeKind[] = ['cracker', 'lights', 'sleigh', 'chimes', 'wrapping'];

export function challengeName(kind: ChallengeKind): string {
  return CHALLENGE_KINDS.find((c) => c.kind === kind)?.name ?? kind;
}

export function defaultChallenge(kind: ChallengeKind): Challenge {
  switch (kind) {
    case 'button':
      return { kind, title: 'Hold to unlock', prompt: 'Press and hold until the ring fills.', holdSec: 3 };
    case 'switches':
      return { kind, title: 'Switch puzzle', prompt: 'Each switch flips itself and its neighbours. Turn every light on.', size: 5 };
    case 'jigsaw':
      return { kind, title: 'Jigsaw', prompt: 'Tap two tiles to swap them. Rebuild the picture.', size: 3 };
    case 'sequence':
      return { kind, title: 'Sequence game', prompt: 'Watch the lights, then tap them back in the same order.', rounds: 4 };
    case 'marble':
      return { kind, title: 'Marble run', prompt: 'Tilt the phone, or use the arrows, to roll the marble to the gold ring.', size: 5, allowTilt: true, rollSpeed: 3 };
    case 'cipher':
      return { kind, title: 'Cipher wheel', prompt: 'Turn the wheel until the key lines up, read off each letter, then type the hidden word.', showKey: true };
    case 'dial':
      return { kind, title: 'Safe dial', prompt: 'Turn the dial slowly. When it clicks, set that number. Find every number to open the safe.', tumblers: 3, clicks: true };
    case 'cryptex':
      return { kind, title: 'Cryptex', prompt: 'Set the letter rings to the code from your clue or prop, then open the lock.', tumblers: 4 };
    case 'rhythm':
      return { kind, title: 'Rhythm knock', prompt: 'Listen to the knock, then tap the same rhythm back.', beats: 5, pace: 2 };
    case 'scratch':
      return { kind, title: 'Scratch card', prompt: 'Rub or tap the frosted card to reveal the code, then enter it.', digits: 4, patches: 30 };
    case 'compass':
      return { kind, title: 'Compass lock', prompt: 'Face the marked bearing and hold the needle steady.', holdSec: 3, tolerance: 15 };
    case 'steady':
      return { kind, title: 'Steady hand', prompt: 'Tilt the phone to keep the rolling ball in the centre ring.', holdSec: 3, tolerance: 5, rollSpeed: 3 };
    case 'activity':
      return { kind, title: 'Activity', prompt: 'Do the activity at this checkpoint, then tap “We’ve done it”.' };
    case 'shake':
      return { kind, title: 'Shake to charge', prompt: 'Shake the phone to charge the device. Tap the button if motion is unavailable.', shakes: 6 };
    case 'cracker':
      return { kind, title: 'Cracker Snap', prompt: 'Tap PULL! while the needle is in the gold band. A miss retries the current pull.', pulls: 3, speed: 'medium' };
    case 'lights':
      return { kind, title: 'Untangle the lights', prompt: 'Drag the bulbs until no wires cross. Crossed wires flicker; clear ones glow.', bulbs: 8, palette: 'multicolour' };
    case 'sleigh':
      return { kind, title: 'Sleigh Route', prompt: 'Fly from the gate over every roof exactly once, one square at a time, and land on the chimney.', size: 5, blocked: 2 };
    case 'chimes':
      return { kind, title: 'Carol Chimes', prompt: 'Listen to the handbells, then ring the tune back in the same order.', melody: 'jingle', notes: 6 };
    case 'wrapping':
      return { kind, title: 'Wrap the present', prompt: 'Tap the flaps to fold them. Match the picture of the finished parcel: a flap folded later lies on top.', flaps: 4, pattern: 'candy' };
  }
}

/* ---------- rhythm knock and scratch card ---------- */

export function rhythmBeats(c: Challenge): number {
  return Math.min(7, Math.max(4, Math.round(c.beats ?? 5)));
}

export function rhythmPace(c: Challenge): number {
  return Math.min(3, Math.max(1, Math.round(c.pace ?? 2)));
}

/** Milliseconds between knocks; short and long gaps form a repeatable pattern. */
export function rhythmPattern(c: Challenge, key: string): number[] {
  const pace = rhythmPace(c);
  const short = [0, 440, 360, 300][pace];
  const long = [0, 860, 700, 600][pace];
  const r = rng(pace === 2 ? `rh:${key}:${rhythmBeats(c)}` : `rh:${key}:${rhythmBeats(c)}:${pace}`);
  const gaps = Array.from({ length: rhythmBeats(c) - 1 }, () => (r() < 0.5 ? short : long));
  if (gaps.every((v) => v === gaps[0])) gaps[gaps.length - 1] = gaps[0] === short ? long : short;
  return gaps;
}

export function rhythmValid(c: Challenge, key: string, intervals: unknown): boolean {
  const pattern = rhythmPattern(c, key);
  return Array.isArray(intervals) && intervals.length === pattern.length && intervals.every((v, i) =>
    Number.isInteger(v) && v >= 100 && v <= 2000 && Math.abs(v - pattern[i]) <= 180);
}

export const SCRATCH_SIDE = 7;
export const SCRATCH_CELLS = SCRATCH_SIDE ** 2;
export function scratchRequired(c: Challenge): number { return Math.min(40, Math.max(20, Math.round(c.patches ?? 30))); }
export function scratchDigits(c: Challenge): number { return Math.min(6, Math.max(3, Math.round(c.digits ?? 4))); }

export function scratchCode(c: Challenge, key: string): string {
  const r = rng(scratchDigits(c) === 4 ? `sc:${key}` : `sc:${key}:${scratchDigits(c)}`);
  return Array.from({ length: scratchDigits(c) }, () => Math.floor(r() * 10)).join('');
}

export function scratchValid(c: Challenge, key: string, cells: unknown, code: unknown): boolean {
  return Array.isArray(cells) && cells.length >= scratchRequired(c) && cells.length <= SCRATCH_CELLS &&
    cells.every((v) => Number.isInteger(v) && v >= 0 && v < SCRATCH_CELLS) &&
    new Set(cells).size === cells.length && typeof code === 'string' && code === scratchCode(c, key);
}

/* ---------- phone motion puzzles ---------- */

export function compassBearing(c: Challenge, key: string): number {
  return Number.isInteger(c.bearing) && c.bearing! >= 0 && c.bearing! < 360
    ? c.bearing! : Math.floor(rng(`cp:${key}`)() * 24) * 15;
}

export function headingGap(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180);
}

export function holdSeconds(c: Challenge): number { return Math.min(5, Math.max(2, Math.round(c.holdSec ?? 3))); }
export function compassTolerance(c: Challenge): number { return Math.min(25, Math.max(5, Math.round(c.tolerance ?? 15))); }
export function steadyTolerance(c: Challenge): number { return Math.min(12, Math.max(2, Math.round(c.tolerance ?? 5))); }
export function shakeCount(c: Challenge): number { return Math.min(10, Math.max(4, Math.round(c.shakes ?? 6))); }

function timedSamples(v: unknown, seconds: number, good: (row: unknown[]) => boolean): boolean {
  if (!Array.isArray(v) || v.length < 12 || v.length > 120) return false;
  let prev = -1;
  for (const row of v) {
    if (!Array.isArray(row) || !good(row) || !Number.isInteger(row[0])) return false;
    const t = row[0] as number;
    if (t < 0 || t > 10_000 || (prev >= 0 && (t - prev < 50 || t - prev > 300))) return false;
    prev = t;
  }
  return (v.at(-1)[0] as number) - (v[0][0] as number) >= seconds * 1000 - 100;
}

export function compassValid(c: Challenge, key: string, samples: unknown): boolean {
  const target = compassBearing(c, key);
  return timedSamples(samples, holdSeconds(c), (r) => r.length === 2 && typeof r[1] === 'number' && Number.isFinite(r[1]) && r[1] >= 0 && r[1] < 360 && headingGap(r[1], target) <= compassTolerance(c));
}

export function steadyValid(c: Challenge, samples: unknown): boolean {
  return timedSamples(samples, holdSeconds(c), (r) => r.length === 3 && [r[1], r[2]].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= steadyTolerance(c)));
}

export function shakeValid(c: Challenge, bursts: unknown): boolean {
  return Array.isArray(bursts) && bursts.length === shakeCount(c) && bursts.every((t, i) => Number.isInteger(t) && t >= 0 && t <= 80_000 && (i === 0 || (t - bursts[i - 1] >= 250 && t - bursts[i - 1] <= 8_000)));
}

/* ---------- deterministic randomness from the stop code ---------- */

export { rng } from './random';

/* ---------- switch puzzle ---------- */

export function switchSize(c: Challenge): number {
  return Math.min(8, Math.max(3, c.size ?? 5));
}

/** Pressing switch i flips i-1, i and i+1. */
export function pressSwitch(state: boolean[], i: number): boolean[] {
  return state.map((v, j) => (Math.abs(j - i) <= 1 ? !v : v));
}

/** Start from all-on and scramble with real presses, so it is always solvable. */
export function switchStart(c: Challenge, key: string): boolean[] {
  const n = switchSize(c);
  const r = rng(`sw:${key}`);
  let s = Array<boolean>(n).fill(true);
  for (let k = 0; k < n; k++) if (r() < 0.5) s = pressSwitch(s, k);
  return s.every(Boolean) ? pressSwitch(s, Math.floor(r() * n)) : s;
}

/* ---------- jigsaw ---------- */

export function jigsawSize(c: Challenge): number {
  return Math.min(5, Math.max(2, c.size ?? 3));
}

/** order[slot] = piece index; solved when order[i] === i. */
export function jigsawStart(c: Challenge, key: string): number[] {
  const n = jigsawSize(c) ** 2;
  const r = rng(`jg:${key}`);
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (order.every((v, i) => v === i)) [order[0], order[1]] = [order[1], order[0]];
  return order;
}

export function swapTiles(order: number[], a: number, b: number): number[] {
  const next = [...order];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

/* ---------- sequence game ---------- */

export const PADS = 4;

export function sequenceRounds(c: Challenge): number {
  return Math.min(8, Math.max(2, c.rounds ?? 4));
}

/** The full sequence; round k shows the first k + 2 steps. */
export function sequenceFor(c: Challenge, key: string): number[] {
  const r = rng(`sq:${key}`);
  return Array.from({ length: sequenceRounds(c) + 1 }, () => Math.floor(r() * PADS));
}

/* ---------- marble run ---------- */

export const MARBLE_DIRS: MarbleDir[] = ['up', 'right', 'down', 'left'];

export interface MarbleBoard {
  n: number;
  open: boolean[]; // open[cell] = the marble can enter this cell
  start: number;
  goal: number;
}

export function marbleSize(c: Challenge): number {
  return Math.min(7, Math.max(4, c.size ?? 5));
}

/** Roll speed 1 (slowest) to 5 (fastest). */
export function marbleSpeed(c: Challenge): number {
  return Math.min(5, Math.max(1, Math.round(c.rollSpeed ?? 3)));
}

const MARBLE_ROLL_MS = [260, 215, 175, 140, 110]; // milliseconds per cell, slowest to fastest
export const MARBLE_SPEED_LABELS = ['Slowest', 'Slow', 'Steady', 'Brisk', 'Fastest'];

export function marbleSpeedLabel(c: Challenge): string {
  return MARBLE_SPEED_LABELS[marbleSpeed(c) - 1];
}

/** How long the ball takes per cell, from the stop's speed setting. */
export function marbleRollMs(c: Challenge): number {
  return MARBLE_ROLL_MS[marbleSpeed(c) - 1];
}

/** Steady hand: how lively the ball is, 1 (gentlest) to 5 (wildest), from the same setting as the marble's speed. */
export const STEADY_MOTION_LABELS = ['Gentlest', 'Gentle', 'Lively', 'Wobbly', 'Wildest'];
export function steadyMotion(c: Challenge): number {
  return marbleSpeed(c);
}

/**
 * The steady hand ball's physics, per setting (gentlest to wildest): how hard a degree of tilt pushes
 * it, how strongly it rolls off the centre (it sits on a gentle dome, so it never rests), how quickly
 * it slows, and a little wobble.
 */
export const STEADY_PHYSICS = {
  // Tuned with a simulated player (0.3 s to react, a slightly shaky hand), starting near the rim: a
  // gentle player holds Gentlest to Lively in 6–9 s; Wobbly and Wildest need firm steering (5–6 s).
  push: [1.8, 1.9, 2.0, 2.2, 2.4], // units/s² per degree of tilt
  dome: [0.3, 0.7, 1.2, 1.9, 2.8], // units/s² per unit from the centre, outwards
  drag: [3.0, 2.3, 1.7, 1.2, 0.8], // per second
  wobble: [2, 5, 9, 14, 20], // units/s², random
} as const;

/** One step of the ball: position and velocity (units; the ring's edge is 25) after `dt` seconds of `tilt` (degrees). */
export function steadyStep(c: Challenge, pos: [number, number], vel: [number, number], tilt: [number, number], dt: number, rand: () => number = Math.random): { pos: [number, number]; vel: [number, number] } {
  const i = steadyMotion(c) - 1;
  const P = STEADY_PHYSICS;
  const a = [0, 1].map((k) => tilt[k] * P.push[i] + pos[k] * P.dome[i] + (rand() - 0.5) * P.wobble[i] - vel[k] * P.drag[i]);
  let v: [number, number] = [vel[0] + a[0] * dt, vel[1] + a[1] * dt];
  let p: [number, number] = [pos[0] + v[0] * dt, pos[1] + v[1] * dt];
  const r = Math.hypot(p[0], p[1]);
  if (r > 25) {
    // Off the rim: back onto it, bouncing softly.
    const n: [number, number] = [p[0] / r, p[1] / r];
    p = [n[0] * 25, n[1] * 25];
    const out = v[0] * n[0] + v[1] * n[1];
    if (out > 0) v = [v[0] - 1.5 * out * n[0], v[1] - 1.5 * out * n[1]];
  }
  return { pos: p, vel: v };
}

const DIR_STEP: Record<MarbleDir, (n: number) => number> = {
  up: (n) => -n,
  down: (n) => n,
  left: () => -1,
  right: () => 1,
};

/** Whether moving from `from` in `dir` stays on the same row/column. */
function canStep(from: number, to: number, dir: MarbleDir, n: number): boolean {
  if (to < 0 || to >= n * n) return false;
  const row = Math.floor(from / n);
  const col = from % n;
  switch (dir) {
    case 'left':
      return to === from - 1 && col > 0;
    case 'right':
      return to === from + 1 && col < n - 1;
    case 'up':
      return to === from - n && row > 0;
    case 'down':
      return to === from + n && row < n - 1;
  }
}

/** One steerable cell of movement; a wall or board edge returns null. */
export function marbleStep(board: MarbleBoard, from: number, dir: MarbleDir): number | null {
  const step = DIR_STEP[dir](board.n);
  const next = from + step;
  return canStep(from, next, dir, board.n) && board.open[next] ? next : null;
}

/** Shortest route to the goal, or null if this board is unsolvable. */
export function marbleSolution(board: MarbleBoard): MarbleDir[] | null {
  const seen = new Set<number>([board.start]);
  const queue: { pos: number; moves: MarbleDir[] }[] = [{ pos: board.start, moves: [] }];
  for (let head = 0; head < queue.length && head < 2000; head++) {
    const { pos, moves } = queue[head];
    if (pos === board.goal) return moves;
    for (const dir of MARBLE_DIRS) {
      const next = marbleStep(board, pos, dir);
      if (next === null) continue;
      if (seen.has(next)) continue;
      seen.add(next);
      const nextMoves = [...moves, dir];
      if (next === board.goal) return nextMoves;
      queue.push({ pos: next, moves: nextMoves });
    }
  }
  return null;
}

/**
 * Generate a board from the stop code. Require several turns so steering is
 * part of the puzzle. If none passes we use a guaranteed winding route; the
 * same code and size always give the same board.
 */
export function marbleBoard(c: Challenge, key: string): MarbleBoard {
  const n = marbleSize(c);
  const start = 0;
  const goal = n * n - 1;
  const r = rng(`mb:${key}:${n}`);
  for (let attempt = 0; attempt < 120; attempt++) {
    const open = Array<boolean>(n * n).fill(false);
    open[start] = true;
    open[goal] = true;
    for (let i = 1; i < n * n - 1; i++) open[i] = r() < 0.58;
    const board = { n, open, start, goal };
    const route = marbleSolution(board);
    if (route && route.reduce((turns, dir, i) => turns + (i > 0 && dir !== route[i - 1] ? 1 : 0), 0) >= 3) return board;
  }
  // Fallback: right, down, right, down, right through a narrow winding track.
  const open = Array<boolean>(n * n).fill(false);
  open[start] = true;
  open[1] = true;
  open[n + 1] = true;
  for (let y = 1; y < n; y++) open[y * n + 2] = true;
  for (let x = 2; x < n; x++) open[(n - 1) * n + x] = true;
  open[goal] = true;
  return { n, open, start, goal };
}

/* ---------- cipher wheel ---------- */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const CIPHER_WORDS = ['LANTERN', 'COMPASS', 'TREASURE', 'RIDDLE', 'ANCHOR', 'CANDLE', 'HARBOUR', 'FEATHER', 'ORCHARD', 'MIRROR', 'COMET', 'VELVET', 'MEADOW', 'BEACON'];

/** Letters and single spaces only, upper case, at most 24 letters. */
export function cleanCipherWord(v: string): string {
  return v.toUpperCase().replace(/[^A-Z ]/g, '').replace(/ +/g, ' ').trim().slice(0, 24).trim();
}

/** The word to decode: the host's, or one picked from the stop code. */
export function cipherWord(c: Challenge, key: string): string {
  const own = cleanCipherWord(c.word ?? '');
  if (own.replace(/ /g, '').length >= 2) return own;
  const r = rng(`cw:${key}`);
  return CIPHER_WORDS[Math.floor(r() * CIPHER_WORDS.length)];
}

/** Caesar shift 1–25: the host's, or one picked from the stop code. */
export function cipherShift(c: Challenge, key: string): number {
  if (c.shift !== undefined && Number.isFinite(c.shift)) {
    const s = ((Math.round(c.shift) % 26) + 26) % 26;
    if (s !== 0) return s;
  }
  return 1 + Math.floor(rng(`cs:${key}`)() * 25);
}

/** Shift each letter forward by `shift`; spaces stay put. */
export function caesar(text: string, shift: number): string {
  return text.replace(/[A-Z]/g, (ch) => ALPHABET[(ALPHABET.indexOf(ch) + shift + 26) % 26]);
}

/** What the player sees: the word encoded with the shift. */
export function cipherText(c: Challenge, key: string): string {
  return caesar(cipherWord(c, key), cipherShift(c, key));
}

/** Compare letters only, ignoring case, spaces and punctuation. */
function letters(v: string): string {
  return v.toUpperCase().replace(/[^A-Z]/g, '');
}

/* ---------- safe dial ---------- */

export const DIAL_NUMBERS = 40; // 0–39, like a real safe

export function dialTumblers(c: Challenge): number {
  if (c.target && c.target.length >= 2) return Math.min(5, c.target.length);
  return Math.min(5, Math.max(2, Math.round(c.tumblers ?? 3)));
}

/** The combination: the host's, or generated from the stop code (no repeats in a row). */
export function dialCombo(c: Challenge, key: string): number[] {
  if (c.target && c.target.length >= 2) {
    return c.target.slice(0, 5).map((v) => ((Math.round(v) % DIAL_NUMBERS) + DIAL_NUMBERS) % DIAL_NUMBERS);
  }
  const n = dialTumblers(c);
  const r = rng(`dl:${key}:${n}`);
  const out: number[] = [];
  while (out.length < n) {
    const v = Math.floor(r() * DIAL_NUMBERS);
    // Skip 0 for the first number (the dial starts there) and repeats in a row.
    if ((out.length === 0 && v === 0) || v === out[out.length - 1]) continue;
    out.push(v);
  }
  return out;
}

/* ---------- cryptex ---------- */

const CRYPTEX_WORDS: Record<number, string[]> = {
  3: ['KEY', 'SUN', 'MAP', 'OWL'],
  4: ['OPEN', 'NOEL', 'STAR', 'GIFT', 'MOON', 'GATE'],
  5: ['NORTH', 'CROWN', 'LIGHT', 'GLOVE'],
  6: ['CANDLE', 'WINTER', 'SECRET', 'RIBBON'],
  7: ['LANTERN', 'MYSTERY', 'COMPASS', 'PRESENT'],
  8: ['TREASURE', 'SNOWFALL', 'MIDNIGHT', 'FIREWORK'],
};

export function cryptexLetters(c: Challenge): number {
  const own = (c.word ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8);
  return own.length >= 3 ? own.length : Math.min(8, Math.max(3, Math.round(c.tumblers ?? 4)));
}

export function cryptexCode(c: Challenge, key: string): string {
  const own = (c.word ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8);
  if (own.length >= 3) return own;
  const choices = CRYPTEX_WORDS[cryptexLetters(c)];
  return choices[Math.floor(rng(`cx:${key}:${cryptexLetters(c)}`)() * choices.length)];
}

/* ---------- proofs ---------- */

export type Proof =
  | { kind: 'button'; heldMs: number }
  | { kind: 'switches'; presses: number[]; variant?: number }
  | { kind: 'jigsaw'; swaps: [number, number][] }
  | { kind: 'sequence'; input: number[]; variant?: number }
  | { kind: 'marble'; moves: MarbleDir[]; variant?: number }
  | { kind: 'cipher'; text: string }
  | { kind: 'dial'; final: number[] }
  | { kind: 'cryptex'; code: string }
  | { kind: 'rhythm'; intervals: number[]; variant?: number }
  | { kind: 'scratch'; cells: number[]; code: string; variant?: number }
  | { kind: 'compass'; samples: [number, number][]; variant?: number }
  | { kind: 'steady'; samples: [number, number, number][] }
  | { kind: 'shake'; bursts: number[] }
  | { kind: 'activity' } // done away from the phone: nothing to check (the Games Master can approve it)
  | { kind: 'cracker'; taps: number[] } // ms into each pull when PULL! was tapped
  | { kind: 'lights'; points: [number, number][]; variant?: number } // bulb positions and layout number
  | { kind: 'sleigh'; path: number[]; variant?: number } // cells flown over and layout number
  | { kind: 'chimes'; notes: number[] } // the bells rung, in order
  | { kind: 'wrapping'; order: number[]; variant?: number }; // the flaps folded, first to last

export function verify(c: Challenge, key: string, proof: Proof): boolean {
  if (proof.kind !== c.kind) return false;
  switch (proof.kind) {
    case 'button':
      return proof.heldMs >= (c.holdSec ?? 3) * 1000 - 150;
    case 'switches': {
      const n = switchSize(c);
      if (!X.validLayoutVariant(proof.variant ?? 0)) return false;
      if (proof.presses.length > 200 || proof.presses.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) return false;
      return proof.presses.reduce(pressSwitch, switchStart(c, X.layoutKey(key, proof.variant ?? 0))).every(Boolean);
    }
    case 'jigsaw': {
      const n = jigsawSize(c) ** 2;
      if (proof.swaps.length > 400 || proof.swaps.some((s) => s.some((i) => !Number.isInteger(i) || i < 0 || i >= n))) return false;
      return proof.swaps.reduce((o, [a, b]) => swapTiles(o, a, b), jigsawStart(c, key)).every((v, i) => v === i);
    }
    case 'sequence': {
      if (!X.validLayoutVariant(proof.variant ?? 0)) return false;
      const seq = sequenceFor(c, X.layoutKey(key, proof.variant ?? 0));
      return proof.input.length === seq.length && proof.input.every((v, i) => v === seq[i]);
    }
    case 'marble': {
      if (!X.validLayoutVariant(proof.variant ?? 0)) return false;
      const board = marbleBoard(c, X.layoutKey(key, proof.variant ?? 0));
      if (proof.moves.length > 200) return false;
      let pos = board.start;
      for (const move of proof.moves) {
        if (!MARBLE_DIRS.includes(move) || pos === board.goal) return false;
        const next = marbleStep(board, pos, move);
        if (next === null) return false;
        pos = next;
      }
      return pos === board.goal;
    }
    case 'cipher':
      return typeof proof.text === 'string' && proof.text.length <= 100 && letters(proof.text) === letters(cipherWord(c, key));
    case 'dial': {
      const combo = dialCombo(c, key);
      return Array.isArray(proof.final) && proof.final.length === combo.length && proof.final.every((v, i) => v === combo[i]);
    }
    case 'cryptex':
      return typeof proof.code === 'string' && proof.code.trim().toUpperCase() === cryptexCode(c, key);
    case 'rhythm':
      return X.validLayoutVariant(proof.variant ?? 0) && rhythmValid(c, X.layoutKey(key, proof.variant ?? 0), proof.intervals);
    case 'scratch':
      return X.validLayoutVariant(proof.variant ?? 0) && scratchValid(c, X.layoutKey(key, proof.variant ?? 0), proof.cells, proof.code);
    case 'compass':
      return X.validLayoutVariant(proof.variant ?? 0) && compassValid(c, X.layoutKey(key, proof.variant ?? 0), proof.samples);
    case 'steady':
      return steadyValid(c, proof.samples);
    case 'shake':
      return shakeValid(c, proof.bursts);
    case 'activity':
      return true;
    case 'cracker': {
      const plan = X.crackerPlan(c, key);
      return Array.isArray(proof.taps) && proof.taps.length === plan.length && plan.every((p, i) => X.crackerHit(p, proof.taps[i]));
    }
    case 'lights':
      return X.validLayoutVariant(proof.variant ?? 0) && X.lightsValid(X.lightsPuzzle(c, X.layoutKey(key, proof.variant ?? 0)), proof.points);
    case 'sleigh':
      return X.validLayoutVariant(proof.variant ?? 0) && X.sleighProblem(X.sleighBoard(c, X.layoutKey(key, proof.variant ?? 0)), proof.path) === '';
    case 'chimes': {
      const tune = X.chimesTune(c, key);
      return Array.isArray(proof.notes) && proof.notes.length === tune.length && proof.notes.every((v, i) => v === tune[i]);
    }
    case 'wrapping':
      return X.validLayoutVariant(proof.variant ?? 0) && X.wrapWrongPair(X.wrapPlan(c, X.layoutKey(key, proof.variant ?? 0)), proof.order) === null;
  }
}

/** A valid proof, for tests, the tabletop playtest and the sample teams. */
export function solve(c: Challenge, key: string): Proof {
  switch (c.kind) {
    case 'button':
      return { kind: 'button', heldMs: (c.holdSec ?? 3) * 1000 };
    case 'activity':
      return { kind: 'activity' };
    case 'switches': {
      const n = switchSize(c);
      const start = switchStart(c, key);
      for (let mask = 0; mask < 1 << n; mask++) {
        const presses = Array.from({ length: n }, (_, i) => i).filter((i) => mask & (1 << i));
        if (presses.reduce(pressSwitch, start).every(Boolean)) return { kind: 'switches', presses };
      }
      return { kind: 'switches', presses: [] };
    }
    case 'jigsaw': {
      let order = jigsawStart(c, key);
      const swaps: [number, number][] = [];
      for (let i = 0; i < order.length; i++) {
        if (order[i] === i) continue;
        const j = order.indexOf(i);
        swaps.push([i, j]);
        order = swapTiles(order, i, j);
      }
      return { kind: 'jigsaw', swaps };
    }
    case 'sequence':
      return { kind: 'sequence', input: sequenceFor(c, key) };
    case 'marble': {
      const moves = marbleSolution(marbleBoard(c, key));
      return { kind: 'marble', moves: moves ?? [] };
    }
    case 'cipher':
      return { kind: 'cipher', text: cipherWord(c, key) };
    case 'dial':
      return { kind: 'dial', final: dialCombo(c, key) };
    case 'cryptex':
      return { kind: 'cryptex', code: cryptexCode(c, key) };
    case 'rhythm':
      return { kind: 'rhythm', intervals: rhythmPattern(c, key) };
    case 'scratch':
      return { kind: 'scratch', cells: Array.from({ length: scratchRequired(c) }, (_, i) => i), code: scratchCode(c, key) };
    case 'compass':
      return { kind: 'compass', samples: Array.from({ length: holdSeconds(c) * 10 + 1 }, (_, i) => [i * 100, compassBearing(c, key)] as [number, number]) };
    case 'steady':
      return { kind: 'steady', samples: Array.from({ length: holdSeconds(c) * 10 + 1 }, (_, i) => [i * 100, 0, 0] as [number, number, number]) };
    case 'shake':
      return { kind: 'shake', bursts: Array.from({ length: shakeCount(c) }, (_, i) => i * 500) };
    case 'cracker':
      return { kind: 'cracker', taps: X.crackerSolution(X.crackerPlan(c, key)) };
    case 'lights':
      return { kind: 'lights', points: X.lightsPuzzle(c, key).solved };
    case 'sleigh':
      return { kind: 'sleigh', path: X.sleighBoard(c, key).route };
    case 'chimes':
      return { kind: 'chimes', notes: X.chimesTune(c, key) };
    case 'wrapping':
      return { kind: 'wrapping', order: X.wrapPlan(c, key).stack };
  }
}
