// Photo stops: recognise "the correct photo" in the camera, on the phone.
//
// No library. The player fits the photo inside an on-screen frame, so we only
// need to compare that region (tried at a few scales and offsets) with small
// fingerprints of the target photo and any decoys. A fingerprint combines:
//   - a 16×16 grey image, normalised (brightness and contrast don't matter)
//   - a 4×4-cell gradient-orientation histogram (shapes and edges; robust to light)
//   - a coarse 4×4 colour layout with the overall colour cast removed
// A match needs a high score, a clear lead over the runner-up, and the same
// winner for a few frames in a row (see PhotoMatcher).

export interface Img {
  data: Uint8ClampedArray | Uint8Array; // RGBA
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PhotoSig {
  v: 1;
  g: number[]; // 256: grey 16×16, zero mean, unit length
  h: number[]; // 128: 4×4 cells × 8 orientations, unit length
  c: number[]; // 32: 4×4 cells × 2 chroma channels, cast removed, unit length (or zeros)
  cn: number; // how colourful the photo is (0 for black and white)
}

export type Strictness = 'relaxed' | 'normal' | 'strict';

const N = 32;
const round = (x: number) => Math.round(x * 1e4) / 1e4;

function unit(v: Float64Array | number[]): number[] {
  let s = 0;
  for (const x of v) s += x * x;
  const n = Math.sqrt(s);
  return n < 1e-9 ? Array.from(v, () => 0) : Array.from(v, (x) => x / n);
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** Bilinear RGB at (x, y), clamped to the image. */
function px(img: Img, x: number, y: number, out: number[]) {
  const { width: w, height: h, data } = img;
  const fx = Math.min(Math.max(x - 0.5, 0), w - 1);
  const fy = Math.min(Math.max(y - 0.5, 0), h - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, h - 1);
  const ax = fx - x0, ay = fy - y0;
  for (let k = 0; k < 3; k++) {
    const p00 = data[(y0 * w + x0) * 4 + k], p10 = data[(y0 * w + x1) * 4 + k];
    const p01 = data[(y1 * w + x0) * 4 + k], p11 = data[(y1 * w + x1) * 4 + k];
    out[k] = (p00 * (1 - ax) + p10 * ax) * (1 - ay) + (p01 * (1 - ax) + p11 * ax) * ay;
  }
}

/** Resample a region to N×N luma and two chroma planes (2×2 sub-samples per cell, so less aliasing). */
function sample(img: Img, r: Rect) {
  const L = new Float64Array(N * N), A = new Float64Array(N * N), B = new Float64Array(N * N);
  const rgb = [0, 0, 0];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      let l = 0, a = 0, b = 0;
      for (const sy of [0.25, 0.75]) {
        for (const sx of [0.25, 0.75]) {
          px(img, r.x + ((i + sx) / N) * r.w, r.y + ((j + sy) / N) * r.h, rgb);
          const [R, G, Bl] = rgb;
          l += 0.299 * R + 0.587 * G + 0.114 * Bl;
          a += R - G;
          b += (R + G) / 2 - Bl;
        }
      }
      L[j * N + i] = l / 4;
      A[j * N + i] = a / 4;
      B[j * N + i] = b / 4;
    }
  }
  return { L, A, B };
}

/** The fingerprint of one region of an image (default: the whole image). */
export function describe(img: Img, r: Rect = { x: 0, y: 0, w: img.width, h: img.height }): PhotoSig {
  const { L, A, B } = sample(img, r);
  // grey 16×16
  const g = new Float64Array(256);
  let mean = 0;
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
    const k = 2 * j * N + 2 * i;
    g[j * 16 + i] = (L[k] + L[k + 1] + L[k + N] + L[k + N + 1]) / 4;
    mean += g[j * 16 + i];
  }
  mean /= 256;
  for (let k = 0; k < 256; k++) g[k] -= mean;
  // gradient orientations, 4×4 cells of 8×8 px, 8 bins
  const h = new Float64Array(128);
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    const gx = L[y * N + x + 1] - L[y * N + x - 1];
    const gy = L[(y + 1) * N + x] - L[(y - 1) * N + x];
    const mag = Math.hypot(gx, gy);
    if (mag < 1e-6) continue;
    let ang = Math.atan2(gy, gx);
    if (ang < 0) ang += 2 * Math.PI;
    const bin = Math.min(7, Math.floor((ang / (2 * Math.PI)) * 8));
    h[(Math.floor(y / 8) * 4 + Math.floor(x / 8)) * 8 + bin] += mag;
  }
  for (let c = 0; c < 16; c++) {
    const cell = unit(h.subarray(c * 8, c * 8 + 8)).map((v) => Math.min(v, 0.3));
    const u = unit(cell);
    for (let b = 0; b < 8; b++) h[c * 8 + b] = u[b];
  }
  // colour layout 4×4, cast removed
  const col = new Float64Array(32);
  for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
    let a = 0, b = 0;
    for (let y = cy * 8; y < cy * 8 + 8; y++) for (let x = cx * 8; x < cx * 8 + 8; x++) { a += A[y * N + x]; b += B[y * N + x]; }
    col[(cy * 4 + cx) * 2] = a / 64;
    col[(cy * 4 + cx) * 2 + 1] = b / 64;
  }
  let ma = 0, mb = 0;
  for (let k = 0; k < 16; k++) { ma += col[k * 2]; mb += col[k * 2 + 1]; }
  ma /= 16; mb /= 16;
  let cn = 0;
  for (let k = 0; k < 16; k++) { col[k * 2] -= ma; col[k * 2 + 1] -= mb; cn += col[k * 2] ** 2 + col[k * 2 + 1] ** 2; }
  cn = Math.sqrt(cn / 16);
  return { v: 1, g: unit(g).map(round), h: unit(h).map(round), c: (cn < 4 ? new Array(32).fill(0) : unit(col)).map(round), cn: round(cn) };
}

/** How alike two fingerprints are: about 1 for the same photo, lower for different ones. */
export function similarity(a: PhotoSig, b: PhotoSig): number {
  const useColour = a.cn >= 8 && b.cn >= 8;
  const wg = 0.4, wh = 0.45, wc = useColour ? 0.15 : 0;
  return (wg * dot(a.g, b.g) + wh * dot(a.h, b.h) + wc * dot(a.c, b.c)) / (wg + wh + wc);
}

/** Where to look: the guide rectangle (in frame pixels) for a photo of this aspect ratio. */
export function guideRect(frameW: number, frameH: number, aspect: number, fill = 0.72): Rect {
  let w = frameW * fill;
  let h = w / aspect;
  if (h > frameH * fill) {
    h = frameH * fill;
    w = h * aspect;
  }
  return { x: (frameW - w) / 2, y: (frameH - h) / 2, w, h };
}

const SCALES = [0.82, 0.91, 1, 1.1, 1.21];
const SHIFTS = [-0.07, 0, 0.07];

/** Best similarity of each candidate photo to the region around the guide, trying a few scales and offsets. */
export function scoreFrame(frame: Img, guide: Rect, candidates: { id: string; sig: PhotoSig; aspect: number }[]): Map<string, number> {
  const out = new Map<string, number>();
  const cx = guide.x + guide.w / 2, cy = guide.y + guide.h / 2;
  for (const c of candidates) {
    // the candidate's own shape, the size of the guide
    let w = guide.w, h = guide.w / c.aspect;
    if (h > guide.h) { h = guide.h; w = h * c.aspect; }
    let best = -1;
    for (const s of SCALES) for (const dx of SHIFTS) for (const dy of SHIFTS) {
      const rw = w * s, rh = h * s;
      const sig = describe(frame, { x: cx - rw / 2 + dx * w, y: cy - rh / 2 + dy * h, w: rw, h: rh });
      best = Math.max(best, similarity(sig, c.sig));
    }
    out.set(c.id, best);
  }
  return out;
}

export const THRESHOLDS: Record<Strictness, { score: number; margin: number; frames: number }> = {
  relaxed: { score: 0.62, margin: 0.05, frames: 2 },
  normal: { score: 0.7, margin: 0.07, frames: 3 },
  strict: { score: 0.78, margin: 0.1, frames: 4 },
};

export type MatchEvent = { id: string; score: number };

/**
 * Turns per-frame scores into a decision: the winner must clear the threshold,
 * lead the runner-up by the margin, and win several frames in a row.
 */
export class PhotoMatcher {
  private run = { id: '', n: 0 };
  constructor(private strictness: Strictness = 'normal') {}

  push(scores: Map<string, number>): MatchEvent | null {
    const t = THRESHOLDS[this.strictness];
    const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
    const [top, second] = ranked;
    const ok = top && top[1] >= t.score && (!second || top[1] - second[1] >= t.margin);
    if (!ok) {
      this.run = { id: '', n: 0 };
      return null;
    }
    this.run = top[0] === this.run.id ? { id: top[0], n: this.run.n + 1 } : { id: top[0], n: 1 };
    if (this.run.n < t.frames) return null;
    this.run = { id: '', n: 0 };
    return { id: top[0], score: top[1] };
  }

  reset() {
    this.run = { id: '', n: 0 };
  }
}
