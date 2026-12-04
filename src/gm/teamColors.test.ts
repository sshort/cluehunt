import { expect, it } from 'vitest';
import { teamColors } from './teamColors';

it('gives active teams distinct colours independent of display order', () => {
  const ids = Array.from({ length: 16 }, (_, i) => `team-${i}`);
  const first = teamColors(ids);
  const reversed = teamColors([...ids].reverse());
  expect([...first.values()].every(Boolean)).toBe(true);
  expect(new Set(first.values()).size).toBe(ids.length);
  expect([...first]).toEqual([...reversed]);
});
