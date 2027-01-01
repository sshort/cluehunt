import { describe, expect, it } from 'vitest';
import { describe as fingerprint, guideRect, photoCandidates, scoreFrame } from '../../../src/shared/photomatch';
import { draw, FRAME, held } from '../../e2e/scenes';
import { resample, SIDE, squareMiddle, visiblePart, type Frame } from './frames';

const plain = (data: Uint8Array, width: number, height: number): Frame => ({ data, width, height, stride: width * 4, blueFirst: false });

/** The same picture as an iPhone hands it over: blue first, with spare bytes at the end of each row. */
function iphone(f: Frame): Frame {
  const stride = f.width * 4 + 32;
  const data = new Uint8Array(stride * f.height).fill(99);
  for (let y = 0; y < f.height; y++) for (let x = 0; x < f.width; x++) {
    const from = y * f.stride + x * 4;
    data.set([f.data[from + 2], f.data[from + 1], f.data[from], 255], y * stride + x * 4);
  }
  return { ...f, data, stride, blueFirst: true };
}

describe('camera frames', () => {
  it('averages when shrinking and blends when enlarging', () => {
    const f = plain(new Uint8Array([0, 0, 0, 255, 100, 40, 20, 255]), 2, 1);
    expect([...resample(f, 0, 0, 2, 1, 1, 1)]).toEqual([50, 20, 10]);
    expect([...resample(f, 0, 0, 2, 1, 4, 1)].filter((_, i) => i % 3 === 0)).toEqual([0, 25, 75, 100]);
  });

  it('reads an iPhone’s frame the same as an Android one', () => {
    const f = plain(draw('tower', 120, 160), 120, 160);
    expect(squareMiddle(iphone(f), 0.75)).toEqual(squareMiddle(f, 0.75));
    expect(visiblePart(iphone(f), 300, 360, 60)).toEqual(visiblePart(f, 300, 360, 60));
  });

  it('gives the model a 224 square from 0 to 1, from the middle', () => {
    const f = plain(draw('boat', FRAME.width, FRAME.height), FRAME.width, FRAME.height);
    for (const k of [1, 0.4]) {
      const v = squareMiddle(f, k);
      expect(v).toHaveLength(SIDE * SIDE * 3);
      expect(v.every((x) => x >= 0 && x <= 1)).toBe(true);
      expect(v.some((x) => x > 0.9)).toBe(true);
    }
  });

  it('recognises the photo in the frame, and not another', () => {
    const ref = (name: 'tower' | 'boat') => ({ sig: fingerprint({ data: draw(name, 400, 400), width: 400, height: 400 }), aspect: 1, thumb: '', label: name });
    const img = visiblePart(iphone(plain(held('boat'), FRAME.width, FRAME.height)), 330, 360);
    expect(img.width).toBe(240);
    const s = scoreFrame(img, guideRect(img.width, img.height, 1), photoCandidates({ target: ref('boat'), decoys: [ref('tower')] }));
    expect(s.get('t')).toBeGreaterThan(0.85);
    expect(s.get('d0')).toBeLessThan(s.get('t')! - 0.2);
  });
});
