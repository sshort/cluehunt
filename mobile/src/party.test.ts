import { describe, expect, it } from 'vitest';
import { party, type Path } from './party';

const seeded = () => { let n = 7; return () => (n = (n * 16807) % 2147483647) / 2147483647; };

describe.each([[false, 375, 667], [true, 440, 956], [true, 1024, 1366]])('the celebration (big: %s, %d by %d)', (big, W, H) => {
  const p = party(W, H, big, seeded());
  const all = [...p.confetti, ...p.streamers, ...p.rockets, ...p.sparks];

  it('has times that only go forwards, as the phone insists', () => {
    const paths: Path[] = [...all.flatMap((q) => [q.x, q.y]), ...p.streamers.map((s) => s.sway), ...[...p.rockets, ...p.sparks].map((s) => s.opacity)];
    for (const { at, to } of paths) {
      expect(at.length).toBe(to.length);
      expect(at.length).toBeGreaterThan(1);
      expect([...at, ...to].every(Number.isFinite)).toBe(true);
      expect(at.every((t, i) => !i || t > at[i - 1])).toBe(true);
    }
  });

  it('starts out of sight and falls into view', () => {
    for (const q of [...p.confetti, ...p.streamers]) expect(q.y.to[0]).toBeLessThan(0);
    expect(p.confetti.filter((q) => q.y.to[1] > H * 0.3).length).toBeGreaterThan(p.confetti.length / 3);
  });

  it('bursts every firework on the screen before the end', () => {
    for (const r of p.rockets) {
      expect(r.y.at[1]).toBeLessThan(p.ms);
      expect(r.y.to[1]).toBeGreaterThan(0);
      expect(r.y.to[1]).toBeLessThan(H / 2);
    }
  });
});

it('makes more of finishing the hunt', () => {
  const some = party(390, 844), more = party(390, 844, true);
  expect(more.ms).toBeGreaterThan(some.ms);
  expect(more.rockets.length).toBeGreaterThan(some.rockets.length);
});
