import { describe, expect, it } from 'vitest';
import * as C from './challenges';
import * as X from './xmas';

describe('Rhythm knock', () => {
  const c = C.defaultChallenge('rhythm');
  it('generates a repeatable pattern and accepts human timing tolerance', () => {
    const pattern = C.rhythmPattern(c, 'DOOR-1');
    expect(pattern).toEqual(C.rhythmPattern(c, 'DOOR-1'));
    expect(new Set(pattern).size).toBe(2);
    expect(C.verify(c, 'DOOR-1', { kind: 'rhythm', intervals: pattern.map((ms) => ms + 120) })).toBe(true);
    expect(C.verify(c, 'DOOR-1', { kind: 'rhythm', intervals: pattern.map((ms) => ms + 300) })).toBe(false);
    expect(C.verify(c, 'DOOR-1', { kind: 'rhythm', intervals: pattern.slice(1) })).toBe(false);
    expect(C.verify(c, 'DOOR-1', C.solve(c, 'DOOR-1'))).toBe(true);
  });
  it('supports fresh patterns and a configurable pace and length', () => {
    const c = { ...C.defaultChallenge('rhythm'), beats: 7, pace: 1 };
    const p = C.rhythmPattern(c, X.layoutKey('DOOR-2', 3));
    expect(p).toHaveLength(6);
    expect(C.verify(c, 'DOOR-2', { kind: 'rhythm', intervals: p, variant: 3 })).toBe(true);
    expect(C.verify(c, 'DOOR-2', { kind: 'rhythm', intervals: p, variant: -1 })).toBe(false);
    expect(C.verify(c, 'DOOR-2', C.solve(c, 'DOOR-2'))).toBe(true);
  });
});

describe('Scratch card', () => {
  const c = C.defaultChallenge('scratch');
  const cells = Array.from({ length: C.scratchRequired(c) }, (_, i) => i);
  it('requires enough distinct cleared patches and the revealed code', () => {
    const code = C.scratchCode(c, 'FROST-1');
    expect(code).toMatch(/^\d{4}$/);
    expect(C.verify(c, 'FROST-1', { kind: 'scratch', cells, code })).toBe(true);
    expect(C.verify(c, 'FROST-1', { kind: 'scratch', cells: cells.slice(1), code })).toBe(false);
    expect(C.verify(c, 'FROST-1', { kind: 'scratch', cells: [...cells.slice(0, -1), cells[0]], code })).toBe(false);
    expect(C.verify(c, 'FROST-1', { kind: 'scratch', cells, code: 'xxxx' })).toBe(false);
    expect(C.verify(c, 'FROST-1', C.solve(c, 'FROST-1'))).toBe(true);
  });
  it('supports fresh cards with configurable code length and coverage', () => {
    const c = { ...C.defaultChallenge('scratch'), digits: 6, patches: 40 };
    const code = C.scratchCode(c, X.layoutKey('FROST-2', 2));
    expect(code).toHaveLength(6);
    expect(C.verify(c, 'FROST-2', { kind: 'scratch', cells: Array.from({ length: 40 }, (_, i) => i), code, variant: 2 })).toBe(true);
    expect(C.verify(c, 'FROST-2', { kind: 'scratch', cells: Array.from({ length: 39 }, (_, i) => i), code, variant: 2 })).toBe(false);
    expect(C.verify(c, 'FROST-2', C.solve(c, 'FROST-2'))).toBe(true);
  });
});

describe('Phone motion mini-games', () => {
  it('checks a compass heading held continuously for three seconds', () => {
    const c = C.defaultChallenge('compass');
    const target = C.compassBearing(c, 'NORTH-1');
    const samples = Array.from({ length: 31 }, (_, i) => [i * 100, target] as [number, number]);
    expect(C.verify(c, 'NORTH-1', { kind: 'compass', samples })).toBe(true);
    expect(C.verify(c, 'NORTH-1', { kind: 'compass', samples: samples.slice(0, -2) })).toBe(false);
    expect(C.verify(c, 'NORTH-1', { kind: 'compass', samples: samples.map(([t, h], i) => [t, i === 15 ? (h + 30) % 360 : h]) })).toBe(false);
    expect(C.verify(c, 'NORTH-1', C.solve(c, 'NORTH-1'))).toBe(true);
    const varied = C.compassBearing(c, X.layoutKey('NORTH-1', 4));
    expect(C.verify(c, 'NORTH-1', { kind: 'compass', samples: samples.map(([t]) => [t, varied]), variant: 4 })).toBe(true);
  });
  it('checks a centred bubble held continuously', () => {
    const c = C.defaultChallenge('steady');
    const samples = Array.from({ length: 31 }, (_, i) => [i * 100, 2, -2] as [number, number, number]);
    expect(C.verify(c, 'LEVEL-1', { kind: 'steady', samples })).toBe(true);
    expect(C.verify(c, 'LEVEL-1', { kind: 'steady', samples: samples.map((s, i) => i === 5 ? [s[0], 12, 0] : s) })).toBe(false);
    expect(C.verify(c, 'LEVEL-1', C.solve(c, 'LEVEL-1'))).toBe(true);
    expect(C.verify({ ...c, holdSec: 5, tolerance: 2 }, 'LEVEL-1', C.solve({ ...c, holdSec: 5, tolerance: 2 }, 'LEVEL-1'))).toBe(true);
  });
  it('requires six separate bursts', () => {
    const c = C.defaultChallenge('shake');
    expect(C.verify(c, 'BATTERY-1', { kind: 'shake', bursts: [0, 500, 1000, 1500, 2000, 2500] })).toBe(true);
    expect(C.verify(c, 'BATTERY-1', { kind: 'shake', bursts: [0, 100, 200, 300, 400, 500] })).toBe(false);
    expect(C.verify(c, 'BATTERY-1', C.solve(c, 'BATTERY-1'))).toBe(true);
    expect(C.verify({ ...c, shakes: 9 }, 'BATTERY-1', C.solve({ ...c, shakes: 9 }, 'BATTERY-1'))).toBe(true);
  });
});
