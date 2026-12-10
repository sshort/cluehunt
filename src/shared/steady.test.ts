// Steady hand: a rolling ball that drifts off the centre unless steered, livelier at each setting,
// and held in the ring by a player who steers (reacting 0.3 s late) at every setting.
import { describe, expect, it } from 'vitest';
import * as C from './challenges';
import type { Challenge } from './types';

const game = (rollSpeed: number): Challenge => ({ ...C.defaultChallenge('steady'), rollSpeed });
const seeded = (n: number) => { let s = n; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

/** Seconds until the ball has stayed in the ring for 3 s, steered with `gain`; 99 if it never does in 30 s. */
function hold(c: Challenge, gain: number, seed: number): number {
  const rand = seeded(seed);
  let s = { pos: [14, -11] as [number, number], vel: [0, 0] as [number, number] };
  const seen: (typeof s)[] = [];
  let held = 0;
  for (let t = 0; t < 30; t += 1 / 60) {
    seen.push(s);
    const late = seen[Math.max(0, seen.length - 18)];
    const tilt = [0, 1].map((k) => Math.max(-20, Math.min(20, -gain * late.pos[k] - 0.5 * gain * late.vel[k]))) as [number, number];
    s = C.steadyStep(c, s.pos, s.vel, tilt, 1 / 60, rand);
    held = Math.abs(s.pos[0]) <= 5 && Math.abs(s.pos[1]) <= 5 ? held + 1 / 60 : 0;
    if (held >= 3) return t;
  }
  return 99;
}

describe('Steady hand', () => {
  it('keeps rolling: left alone near the centre it drifts away, further at livelier settings', () => {
    const drift = [1, 3, 5].map((m) => {
      let s = { pos: [1, 0] as [number, number], vel: [0, 0] as [number, number] };
      const rand = seeded(3);
      for (let t = 0; t < 3; t += 1 / 60) s = C.steadyStep(game(m), s.pos, s.vel, [0, 0], 1 / 60, rand);
      return Math.hypot(...s.pos);
    });
    expect(drift[0]).toBeGreaterThan(1);
    expect(drift[1]).toBeGreaterThan(drift[0]);
    expect(drift[2]).toBeGreaterThan(drift[1]);
  });

  it('stays on the board, and can be held in the ring at every setting', () => {
    for (let m = 1; m <= 5; m++) {
      let s = { pos: [0, 0] as [number, number], vel: [0, 0] as [number, number] };
      for (let t = 0; t < 5; t += 1 / 60) s = C.steadyStep(game(m), s.pos, s.vel, [20, 20], 1 / 60, seeded(m));
      expect(Math.hypot(...s.pos)).toBeLessThanOrEqual(25.001);
      for (const seed of [1, 2, 3]) expect(hold(game(m), 1.4, seed)).toBeLessThan(15);
    }
  });

  it('gentle steering is enough on Gentlest, not on Wildest', () => {
    expect(hold(game(1), 0.8, 5)).toBeLessThan(15);
    expect(hold(game(5), 0.8, 5)).toBe(99);
  });
});
