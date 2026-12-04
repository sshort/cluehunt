import { describe, expect, it } from 'vitest';
import * as C from './challenges';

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
});

describe('Scratch card', () => {
  const c = C.defaultChallenge('scratch');
  const cells = Array.from({ length: C.SCRATCH_REQUIRED }, (_, i) => i);
  it('requires enough distinct cleared patches and the revealed code', () => {
    const code = C.scratchCode('FROST-1');
    expect(code).toMatch(/^\d{4}$/);
    expect(C.verify(c, 'FROST-1', { kind: 'scratch', cells, code })).toBe(true);
    expect(C.verify(c, 'FROST-1', { kind: 'scratch', cells: cells.slice(1), code })).toBe(false);
    expect(C.verify(c, 'FROST-1', { kind: 'scratch', cells: [...cells.slice(0, -1), cells[0]], code })).toBe(false);
    expect(C.verify(c, 'FROST-1', { kind: 'scratch', cells, code: 'xxxx' })).toBe(false);
    expect(C.verify(c, 'FROST-1', C.solve(c, 'FROST-1'))).toBe(true);
  });
});
