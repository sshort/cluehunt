import { describe, expect, it } from 'vitest';
import { sameJson } from './sameJson';

describe('sameJson', () => {
  it('ignores key order at any depth, and undefined values', () => {
    expect(sameJson({ a: 1, b: { y: [1, { p: 1, q: 2 }], x: 2 } }, { b: { x: 2, y: [1, { q: 2, p: 1 }] }, a: 1, c: undefined })).toBe(true);
  });
  it('still sees a real change, and array order', () => {
    expect(sameJson({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameJson({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(sameJson({ a: 1 }, { a: 1, b: null })).toBe(false);
  });
});
