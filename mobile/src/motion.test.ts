import { describe, expect, it } from 'vitest';
import { isShake, rollOf, settle, tiltOf, towardsGround } from './motion';

describe('the phone’s movement', () => {
  const near = (a: [number, number], b: [number, number]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 1));
  it('reads flat as no tilt, and the same tilt on iPhone and Android', () => {
    near(tiltOf(towardsGround({ x: 0, y: 0, z: -1 }, 'ios')), [0, 0]);
    near(tiltOf(towardsGround({ x: 0, y: 0, z: 1 }, 'android')), [0, 0]);
    const s = Math.sin(Math.PI / 6), c = Math.cos(Math.PI / 6);
    // Right side down; then held up with the bottom edge lowest.
    near(tiltOf(towardsGround({ x: s, y: 0, z: -c }, 'ios')), [30, 0]);
    near(tiltOf(towardsGround({ x: -s, y: 0, z: c }, 'android')), [30, 0]);
    near(tiltOf(towardsGround({ x: 0, y: -s, z: -c }, 'ios')), [0, 30]);
    near(tiltOf(towardsGround({ x: 0, y: s, z: c }, 'android')), [0, 30]);
  });
  it('rolls downhill, rests when level, and doesn’t dither on a diagonal', () => {
    expect(rollOf([20, 2], null)).toBe('right');
    expect(rollOf([-20, 2], null)).toBe('left');
    expect(rollOf([0, 20], null)).toBe('down');
    expect(rollOf([0, -20], null)).toBe('up');
    expect(rollOf([4, 4], 'down')).toBeNull();
    expect(rollOf([20, 21], 'right')).toBe('right');
  });
  it('counts a shake, but not a turn of the wrist', () => {
    const rest = { x: 0, y: -0.7, z: -0.7 };
    expect(isShake({ x: 2, y: -0.7, z: -0.7 }, rest)).toBe(true);
    expect(isShake({ x: 0.5, y: -0.7, z: -0.5 }, rest)).toBe(false);
    expect(settle(null, rest)).toEqual(rest);
  });
});
