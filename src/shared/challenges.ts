// Challenges: what a stop's QR / NFC link opens before the stop counts as found
// through. Each puzzle is generated from the stop code (same for every team) and
// the player sends back a "proof" (their moves). The engine replays the proof to
// check it, so the client is never trusted to just say "solved".
import type { Challenge, ChallengeKind } from './types';

export const CHALLENGE_KINDS: { kind: ChallengeKind; name: string; blurb: string }[] = [
  { kind: 'button', name: 'Hold button', blurb: 'Press and hold a big on-screen button for a few seconds' },
  { kind: 'switches', name: 'Switch puzzle', blurb: 'A row of switches; each flips its neighbours too. Turn them all on' },
  { kind: 'jigsaw', name: 'Jigsaw', blurb: 'Tap two tiles to swap them until the picture is whole' },
  { kind: 'sequence', name: 'Sequence game', blurb: 'Watch the lights, then repeat the pattern. It grows each round' },
];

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
  }
}

/* ---------- deterministic randomness from the stop code ---------- */

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function rng(key: string): () => number {
  let a = hash(key) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

/* ---------- proofs ---------- */

export type Proof =
  | { kind: 'button'; heldMs: number }
  | { kind: 'switches'; presses: number[] }
  | { kind: 'jigsaw'; swaps: [number, number][] }
  | { kind: 'sequence'; input: number[] };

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
  }
}
