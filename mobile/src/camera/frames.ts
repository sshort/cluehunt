// A camera frame cut and shrunk the way the website does with a canvas (src/components/sightViews.ts and
// PhotoScanner.tsx), so the same pictures match in both. Plain arithmetic: tested without a camera.
import type { Img } from '../../../src/shared/photomatch';
import { LIVE_CROPS } from '../../../src/shared/sight';

/** An upright camera frame, four bytes to a pixel. */
export interface Frame {
  data: Uint8Array;
  width: number;
  height: number;
  /** Bytes from one row to the next: phones pad their rows. */
  stride: number;
  /** iPhones put blue first, Android red. */
  blueFirst: boolean;
}

/** What the recognition model takes: 224 × 224. */
export const SIDE = 224;

/**
 * Part of a frame at another size, as red, green, blue from 0 to 255. Shrinking averages every pixel that lands
 * in each new one; enlarging blends the nearest four.
 */
export function resample(f: Frame, x: number, y: number, w: number, h: number, outW: number, outH: number): Float32Array {
  const out = new Float32Array(outW * outH * 3);
  const { data, width, height, stride } = f;
  const r = f.blueFirst ? 2 : 0, b = 2 - r;
  const sx = w / outW, sy = h / outH;
  let o = 0;
  if (sx >= 1.5 && sy >= 1.5) {
    // The source columns for each new pixel are the same on every row.
    const from = new Int32Array(outW), to = new Int32Array(outW);
    for (let i = 0; i < outW; i++) {
      from[i] = Math.min(width - 1, Math.max(0, Math.round(x + i * sx)));
      to[i] = Math.min(width, Math.max(from[i] + 1, Math.round(x + (i + 1) * sx)));
    }
    for (let j = 0; j < outH; j++) {
      const y0 = Math.min(height - 1, Math.max(0, Math.round(y + j * sy)));
      const y1 = Math.min(height, Math.max(y0 + 1, Math.round(y + (j + 1) * sy)));
      for (let i = 0; i < outW; i++) {
        let R = 0, G = 0, B = 0;
        const x0 = from[i], x1 = to[i];
        for (let v = y0; v < y1; v++) {
          for (let p = v * stride + x0 * 4, end = v * stride + x1 * 4; p < end; p += 4) { R += data[p + r]; G += data[p + 1]; B += data[p + b]; }
        }
        const n = (x1 - x0) * (y1 - y0);
        out[o++] = R / n; out[o++] = G / n; out[o++] = B / n;
      }
    }
    return out;
  }
  for (let j = 0; j < outH; j++) {
    const fy = Math.min(height - 1, Math.max(0, y + (j + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy), ay = fy - y0, row0 = y0 * stride, row1 = Math.min(height - 1, y0 + 1) * stride;
    for (let i = 0; i < outW; i++) {
      const fx = Math.min(width - 1, Math.max(0, x + (i + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx), ax = fx - x0, c0 = x0 * 4, c1 = Math.min(width - 1, x0 + 1) * 4;
      const k00 = (1 - ax) * (1 - ay), k10 = ax * (1 - ay), k01 = (1 - ax) * ay, k11 = ax * ay;
      for (const c of [r, 1, b]) out[o++] = data[row0 + c0 + c] * k00 + data[row0 + c1 + c] * k10 + data[row1 + c0 + c] * k01 + data[row1 + c1 + c] * k11;
    }
  }
  return out;
}

/** The square middle of a frame, `k` of its shorter side, as the recognition model takes it: 0 to 1. */
export function squareMiddle(f: Frame, k: number): Float32Array {
  const s = Math.min(f.width, f.height) * k;
  const out = resample(f, (f.width - s) / 2, (f.height - s) / 2, s, s, SIDE, SIDE);
  for (let i = 0; i < out.length; i++) out[i] /= 255;
  return out;
}

/** How many views of each frame are fingerprinted, and how much of it each one takes. */
export const VIEWS = LIVE_CROPS;

/** The part of a frame the player sees in a box `boxW` × `boxH` (which it covers), `outW` pixels wide, for Photo matching. */
export function visiblePart(f: Frame, boxW: number, boxH: number, outW = 240): Img {
  const scale = Math.max(boxW / f.width, boxH / f.height);
  const w = boxW / scale, h = boxH / scale;
  const outH = Math.round((outW * h) / w);
  const rgb = resample(f, (f.width - w) / 2, (f.height - h) / 2, w, h, outW, outH);
  const data = new Uint8Array(outW * outH * 4);
  for (let i = 0, p = 0; i < rgb.length; i += 3, p += 4) {
    data[p] = rgb[i]; data[p + 1] = rgb[i + 1]; data[p + 2] = rgb[i + 2]; data[p + 3] = 255;
  }
  return { data, width: outW, height: outH };
}
