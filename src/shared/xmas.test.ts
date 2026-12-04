import { describe, expect, it } from 'vitest';
import { defaultChallenge, solve, verify, type Proof } from './challenges';
import type { Challenge } from './types';
import * as X from './xmas';

const CODES = Array.from({ length: 40 }, (_, i) => `XMAS-${i}`);
const ch = (kind: Challenge['kind'], extra: Partial<Challenge> = {}): Challenge => ({ ...defaultChallenge(kind), ...extra });

describe('Christmas mini-games: every generated puzzle has a solution the server accepts', () => {
  const cases: Challenge[] = [
    ...[2, 3, 5].flatMap((pulls) => (['slow', 'medium', 'fast'] as const).map((speed) => ch('cracker', { pulls, speed }))),
    ...[6, 8, 10, 14].map((bulbs) => ch('lights', { bulbs })),
    ...[4, 5, 6].flatMap((size) => [0, 2, 4].map((blocked) => ch('sleigh', { size, blocked }))),
    ...(['jingle', 'deck', 'wish', 'random'] as const).flatMap((melody) => [4, 10].map((notes) => ch('chimes', { melody, notes }))),
    ...[3, 4, 5, 6].map((flaps) => ch('wrapping', { flaps })),
  ];
  for (const c of cases) {
    it(`${c.kind} ${JSON.stringify({ ...c, kind: undefined, title: undefined, prompt: undefined })}`, () => {
      for (const code of CODES) expect(verify(c, code, solve(c, code)), code).toBe(true);
    });
  }
  it('is the same puzzle on every phone (and the server)', () => {
    const c = ch('sleigh', { size: 6, blocked: 4 });
    expect(X.sleighBoard(c, 'ABC')).toEqual(X.sleighBoard(c, 'ABC'));
    expect(X.lightsPuzzle(ch('lights'), 'ABC')).toEqual(X.lightsPuzzle(ch('lights'), 'ABC'));
  });
  it('creates fresh, verifiable layouts while keeping original proofs valid', () => {
    const lights = ch('lights', { bulbs: 8 });
    const sleigh = ch('sleigh', { size: 5, blocked: 2 });
    const lightA = X.lightsPuzzle(lights, X.layoutKey('ABC', 0));
    const lightB = X.lightsPuzzle(lights, X.layoutKey('ABC', 1));
    const sleighA = X.sleighBoard(sleigh, X.layoutKey('ABC', 0));
    const sleighB = X.sleighBoard(sleigh, X.layoutKey('ABC', 1));
    expect(lightB).not.toEqual(lightA);
    expect(sleighB).not.toEqual(sleighA);
    expect(verify(lights, 'ABC', { kind: 'lights', points: lightB.solved, variant: 1 })).toBe(true);
    expect(verify(sleigh, 'ABC', { kind: 'sleigh', path: sleighB.route, variant: 1 })).toBe(true);
    expect(verify(lights, 'ABC', { kind: 'lights', points: lightA.solved })).toBe(true);
    expect(verify(sleigh, 'ABC', { kind: 'sleigh', path: sleighA.route })).toBe(true);
    expect(verify(sleigh, 'ABC', { kind: 'sleigh', path: sleighB.route, variant: 0 })).toBe(false);
    for (const variant of [-1, 1.5, 1000, '1']) {
      expect(verify(lights, 'ABC', { kind: 'lights', points: lightB.solved, variant } as Proof)).toBe(false);
      expect(verify(sleigh, 'ABC', { kind: 'sleigh', path: sleighB.route, variant } as Proof)).toBe(false);
    }
  });
});

describe('Cracker Snap', () => {
  const c = ch('cracker', { pulls: 3 });
  const plan = X.crackerPlan(c, 'CRACK1');
  it('keeps a generous band on the bar for every pull', () => {
    expect(plan[1].width).toBeLessThan(plan[0].width);
    expect(plan.at(-1)!.width).toBeGreaterThan(0.25);
    for (const p of plan) expect([p.center - p.width / 2 > 0, p.center + p.width / 2 < 1]).toEqual([true, true]);
  });
  it('refuses a tap outside the band, too few pulls, and nonsense', () => {
    const taps = X.crackerSolution(plan);
    expect(verify(c, 'CRACK1', { kind: 'cracker', taps: [taps[0], taps[1], 0] })).toBe(false); // needle at the far left
    expect(verify(c, 'CRACK1', { kind: 'cracker', taps: taps.slice(0, 2) })).toBe(false);
    expect(verify(c, 'CRACK1', { kind: 'cracker', taps: 'x' } as unknown as Proof)).toBe(false);
  });
});

describe('Fairy Light Untangler', () => {
  it('starts tangled, with the string and some cross wires', () => {
    for (const code of CODES) {
      const p = X.lightsPuzzle(ch('lights', { bulbs: 8 }), code);
      expect(p.edges.length).toBeGreaterThan(8);
      expect(X.lightsCrossings(p.edges, p.start).size).toBeGreaterThan(0);
    }
  });
  it('refuses crossings, bulbs piled together, and points off the board', () => {
    const c = ch('lights', { bulbs: 6 });
    const p = X.lightsPuzzle(c, 'L1');
    expect(verify(c, 'L1', { kind: 'lights', points: p.start })).toBe(false);
    expect(verify(c, 'L1', { kind: 'lights', points: p.solved.map(() => [50, 50]) })).toBe(false);
    expect(verify(c, 'L1', { kind: 'lights', points: p.solved.map(([x, y]) => [x + 200, y]) })).toBe(false);
    expect(verify(c, 'L1', { kind: 'lights', points: p.solved.slice(1) })).toBe(false);
  });
  it('accepts any untangled layout, not just the circle', () => {
    const c = ch('lights', { bulbs: 6 });
    const p = X.lightsPuzzle(c, 'L2');
    const squashed = p.solved.map(([x, y]) => [x, 50 + (y - 50) * 0.5] as [number, number]);
    expect(verify(c, 'L2', { kind: 'lights', points: squashed })).toBe(true);
  });
});

describe('Sleigh Route', () => {
  const c = ch('sleigh', { size: 5, blocked: 3 });
  const b = X.sleighBoard(c, 'SLEIGH5');
  it('has the asked-for trees, away from the gate', () => {
    expect(b.blocked).toHaveLength(3);
    expect(b.blocked).not.toContain(0);
  });
  it('explains what is wrong with a route', () => {
    expect(X.sleighProblem(b, [1])).toMatch(/gate/);
    expect(X.sleighProblem(b, b.route.slice(0, -1))).toMatch(/waiting/);
    expect(X.sleighProblem(b, [0, 0])).toMatch(/already/);
    expect(X.sleighProblem(b, [0, b.n + 1])).toMatch(/one roof|can’t land/i);
    expect(X.sleighProblem(b, b.route)).toBe('');
  });
});

describe('Carol Chimes', () => {
  it('rings the start of the carol', () => {
    expect(X.chimesTune(ch('chimes', { melody: 'jingle', notes: 8 }), 'any')).toEqual([5, 5, 5, 5, 5, 5, 5, 7]);
    expect(X.chimesTune(ch('chimes', { melody: 'deck', notes: 4 }), 'any')).toEqual([7, 6, 5, 4]);
  });
  it('refuses a wrong note', () => {
    const c = ch('chimes', { melody: 'wish', notes: 5 });
    const notes = X.chimesTune(c, 'C');
    expect(verify(c, 'C', { kind: 'chimes', notes: [...notes.slice(0, 4), (notes[4] + 1) % 8] })).toBe(false);
  });
});

describe('Wrapping Paper Fold', () => {
  it('every flap overlaps another, so the order matters', () => {
    for (const code of CODES) {
      const p = X.wrapPlan(ch('wrapping', { flaps: 5 }), code);
      const touched = new Set(p.over.flat());
      expect(touched.size, code).toBe(5);
    }
  });
  it('refuses the parcel upside down, repeats and missing flaps', () => {
    const c = ch('wrapping', { flaps: 4 });
    const p = X.wrapPlan(c, 'WRAP7');
    expect(verify(c, 'WRAP7', { kind: 'wrapping', order: [...p.stack].reverse() })).toBe(false);
    expect(verify(c, 'WRAP7', { kind: 'wrapping', order: [0, 0, 1, 2] })).toBe(false);
    expect(verify(c, 'WRAP7', { kind: 'wrapping', order: p.stack.slice(1) })).toBe(false);
  });
});
