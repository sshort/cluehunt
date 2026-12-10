import { describe, expect, it } from 'vitest';
import { defaultChallenge, solve, verify, type Proof } from './challenges';
import * as C from './challenges';
import type { Challenge } from './types';
import * as X from './xmas';

const CODES = Array.from({ length: 40 }, (_, i) => `XMAS-${i}`);
const ch = (kind: Challenge['kind'], extra: Partial<Challenge> = {}): Challenge => ({ ...defaultChallenge(kind), ...extra });

describe('Christmas mini-games: every generated puzzle has a solution the server accepts', () => {
  const cases: Challenge[] = [
    ...[2, 3, 5].flatMap((pulls) => (['slow', 'medium', 'fast'] as const).map((speed) => ch('cracker', { pulls, speed }))),
    ...[6, 8, 10, 14].map((bulbs) => ch('lights', { bulbs })),
    ...[4, 5, 6].flatMap((size) => [0, 2, 4].map((blocked) => ch('sleigh', { size, blocked }))),
    ...(['jingle', 'deck', 'wish', 'twelve', 'hark', 'faithful', 'random'] as const).flatMap((melody) => [4, 10].map((notes) => ch('chimes', { melody, notes }))),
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
    // On the first day of Christmas: G G G C C C B C …; Hark! the herald: G C C B C E E D …; O come, all ye faithful: C C G C D G …
    expect(X.chimesTune(ch('chimes', { melody: 'twelve', notes: 10 }), 'any')).toEqual([0, 0, 0, 3, 3, 3, 2, 3, 4, 5]);
    expect(X.chimesTune(ch('chimes', { melody: 'hark', notes: 8 }), 'any')).toEqual([0, 3, 3, 2, 3, 5, 5, 4]);
    expect(X.chimesTune(ch('chimes', { melody: 'faithful', notes: 6 }), 'any')).toEqual([3, 3, 0, 3, 4, 0]);
    expect(X.CHIMES_MELODIES.map((m) => m.label)).toContain('Hark! The Herald Angels Sing');
    // Each carol has a length for every note, in its rhythm; a random tune's are even.
    for (const m of X.CHIMES_MELODIES) {
      const c = ch('chimes', { melody: m.value, notes: 10 });
      expect(X.chimesBeats(c)).toHaveLength(X.chimesTune(c, 'k').length);
    }
    expect(X.chimesBeats(ch('chimes', { melody: 'jingle', notes: 4 }))).toEqual([1, 1, 2, 1]); // Jin-gle bells, jin…
    expect(X.chimesBeats(ch('chimes', { melody: 'random', notes: 4 }))).toEqual([1, 1, 1, 1]);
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

describe('new layouts for marble run, switches, sequence and wrapping', () => {
  const kinds = ['marble', 'switches', 'sequence', 'wrapping'] as const;
  it.each(kinds)('%s: every layout can be solved, and is checked against the layout it names', (kind) => {
    const c = C.defaultChallenge(kind);
    const looks = new Set<string>();
    for (const code of ['WRAP7', 'MARBLE-1', 'SW-22']) {
      for (let v = 0; v <= 25; v++) {
        const proof = { ...C.solve(c, X.layoutKey(code, v)), variant: v } as C.Proof;
        expect(C.verify(c, code, proof), `${code} layout ${v}`).toBe(true);
        looks.add(JSON.stringify(C.solve(c, X.layoutKey(code, v))));
      }
      // Layout 0 is the original puzzle, so proofs made before layouts existed still count.
      expect(C.verify(c, code, C.solve(c, code))).toBe(true);
      expect(C.verify(c, code, { ...C.solve(c, code), variant: X.MAX_LAYOUT_VARIANT + 1 } as C.Proof)).toBe(false);
      expect(C.verify(c, code, { ...C.solve(c, code), variant: 1.5 } as C.Proof)).toBe(false);
    }
    expect(looks.size).toBeGreaterThan(10); // the layouts really differ
  });

  it('a new layout is a different puzzle', () => {
    for (const kind of kinds) {
      const c = C.defaultChallenge(kind);
      const look = (v: number) => JSON.stringify(C.solve(c, X.layoutKey('NEW-LAYOUT', v)));
      const next = X.nextLayout(0, look);
      expect(look(next), kind).not.toBe(look(0));
      // A proof for the new layout doesn't open the original one. (Wrapping is left out: any fold
      // order with each overlapping pair the right way up counts, so one order can suit two parcels.)
      if (kind === 'wrapping') continue;
      const proof = { ...C.solve(c, X.layoutKey('NEW-LAYOUT', next)), variant: 0 } as C.Proof;
      expect(C.verify(c, 'NEW-LAYOUT', proof), kind).toBe(false);
    }
  });
});
