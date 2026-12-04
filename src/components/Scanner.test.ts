import { describe, expect, it } from 'vitest';
import { scanRegions } from './Scanner';

describe('QR scan regions', () => {
  it('looks at the middle at full resolution, then the whole frame', () => {
    const [mid, whole, tight, small] = scanRegions(1920, 1080);
    expect(mid).toEqual({ sx: 555, sy: 135, sw: 810, sh: 810, dw: 800, dh: 800 });
    expect(whole).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080, dw: 1280, dh: 720 });
    expect(tight).toEqual({ sx: 744, sy: 324, sw: 432, sh: 432, dw: 432, dh: 432 }); // full resolution, for a distant code
    expect(small).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080, dw: 480, dh: 270 }); // shrunk, for a big or close one
  });
  it('never scales a small frame up', () => {
    const [mid, whole] = scanRegions(640, 480);
    expect(mid).toMatchObject({ sw: 360, dw: 360 });
    expect(whole).toMatchObject({ dw: 640, dh: 480 });
  });
});
