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
  // Christmas set
  { kind: 'cracker', name: 'Cracker Snap', blurb: 'Pull the cracker while the swinging needle is in the gold band, several times in a row' },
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
    case 'cracker':
      return { kind, title: 'Cracker Snap', prompt: 'Tap PULL! while the needle is in the gold band. Make every pull in a row; a miss starts again.', pulls: 3, speed: 'medium' };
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

/**
 * Roll from `from` until the next cell is blocked. Returns the cells entered
 * (not the starting cell), so a blocked move returns [].
 */
export function marbleSlide(board: MarbleBoard, from: number, dir: MarbleDir): number[] {
  const step = DIR_STEP[dir](board.n);
  const path: number[] = [];
  let pos = from;
  while (true) {
    const next = pos + step;
    if (!canStep(pos, next, dir, board.n) || !board.open[next]) break;
    pos = next;
    path.push(pos);
    if (pos === board.goal) break;
  }
  return path;
}

/** Shortest route to the goal, or null if this board is unsolvable. */
export function marbleSolution(board: MarbleBoard): MarbleDir[] | null {
  const seen = new Set<number>([board.start]);
  const queue: { pos: number; moves: MarbleDir[] }[] = [{ pos: board.start, moves: [] }];
  for (let head = 0; head < queue.length && head < 2000; head++) {
    const { pos, moves } = queue[head];
    if (pos === board.goal) return moves;
    for (const dir of MARBLE_DIRS) {
      const path = marbleSlide(board, pos, dir);
      if (!path.length) continue;
      const next = path[path.length - 1];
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
 * Generate a board from the stop code. Random boards must need at least four
 * moves, so "right then down" is not usually the answer. If none passes we use a
 * guaranteed three-move route; the same code and size always give the same board.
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
    if (route && route.length >= 4) return board;
  }
  // Fallback: right one cell, down column 1, then right along the bottom row.
  const open = Array<boolean>(n * n).fill(false);
  open[start] = true;
  if (n > 1) open[1] = true;
  for (let y = 0; y < n; y++) open[y * n + 1] = true;
  for (let x = 1; x < n; x++) open[(n - 1) * n + x] = true;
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

/* ---------- proofs ---------- */

export type Proof =
  | { kind: 'button'; heldMs: number }
  | { kind: 'switches'; presses: number[] }
  | { kind: 'jigsaw'; swaps: [number, number][] }
  | { kind: 'sequence'; input: number[] }
  | { kind: 'marble'; moves: MarbleDir[] }
  | { kind: 'cipher'; text: string }
  | { kind: 'dial'; final: number[] }
  | { kind: 'cracker'; taps: number[] } // ms into each pull when PULL! was tapped
  | { kind: 'lights'; points: [number, number][] } // where each bulb ended up (0–100)
  | { kind: 'sleigh'; path: number[] } // the cells flown over, gate first
  | { kind: 'chimes'; notes: number[] } // the bells rung, in order
  | { kind: 'wrapping'; order: number[] }; // the flaps folded, first to last

export function verify(c: Challenge, key: string, proof: Proof): boolean {
  if (proof.kind !== c.kind) return false;
  switch (proof.kind) {
    case 'button':
      return proof.heldMs >= (c.holdSec ?? 3) * 1000 - 150;
    case 'switches': {
      const n = switchSize(c);
      if (proof.presses.length > 200 || proof.presses.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) return false;
      return proof.presses.reduce(pressSwitch, switchStart(c, key)).every(Boolean);
    }
    case 'jigsaw': {
      const n = jigsawSize(c) ** 2;
      if (proof.swaps.length > 400 || proof.swaps.some((s) => s.some((i) => !Number.isInteger(i) || i < 0 || i >= n))) return false;
      return proof.swaps.reduce((o, [a, b]) => swapTiles(o, a, b), jigsawStart(c, key)).every((v, i) => v === i);
    }
    case 'sequence': {
      const seq = sequenceFor(c, key);
      return proof.input.length === seq.length && proof.input.every((v, i) => v === seq[i]);
    }
    case 'marble': {
      const board = marbleBoard(c, key);
      if (proof.moves.length > 200) return false;
      let pos = board.start;
      for (const move of proof.moves) {
        if (!MARBLE_DIRS.includes(move) || pos === board.goal) return false;
        const path = marbleSlide(board, pos, move);
        if (!path.length) return false;
        pos = path[path.length - 1];
      }
      return pos === board.goal;
    }
    case 'cipher':
      return typeof proof.text === 'string' && proof.text.length <= 100 && letters(proof.text) === letters(cipherWord(c, key));
    case 'dial': {
      const combo = dialCombo(c, key);
      return Array.isArray(proof.final) && proof.final.length === combo.length && proof.final.every((v, i) => v === combo[i]);
    }
    case 'cracker': {
      const plan = X.crackerPlan(c, key);
      return Array.isArray(proof.taps) && proof.taps.length === plan.length && plan.every((p, i) => X.crackerHit(p, proof.taps[i]));
    }
    case 'lights':
      return X.lightsValid(X.lightsPuzzle(c, key), proof.points);
    case 'sleigh':
      return X.sleighProblem(X.sleighBoard(c, key), proof.path) === '';
    case 'chimes': {
      const tune = X.chimesTune(c, key);
      return Array.isArray(proof.notes) && proof.notes.length === tune.length && proof.notes.every((v, i) => v === tune[i]);
    }
    case 'wrapping':
      return X.wrapWrongPair(X.wrapPlan(c, key), proof.order) === null;
  }
}

/** A valid proof, for tests, the tabletop playtest and the sample teams. */
export function solve(c: Challenge, key: string): Proof {
  switch (c.kind) {
    case 'button':
      return { kind: 'button', heldMs: (c.holdSec ?? 3) * 1000 };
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
