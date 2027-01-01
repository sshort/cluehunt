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

import type { PhotoRef } from './types';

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

/** A picture as luma and two chroma planes. Made once for all the regions tried in a frame: that's most of the work. */
interface Planes {
  width: number;
  height: number;
  L: Float64Array;
  A: Float64Array;
  B: Float64Array;
}

function planesOf({ data, width, height }: Img): Planes {
  const n = width * height;
  const L = new Float64Array(n), A = new Float64Array(n), B = new Float64Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const R = data[p], G = data[p + 1], Bl = data[p + 2];
    L[i] = 0.299 * R + 0.587 * G + 0.114 * Bl;
    A[i] = R - G;
    B[i] = (R + G) / 2 - Bl;
  }
  return { width, height, L, A, B };
}

/** Resample a region to N×N (2×2 blended sub-samples per cell, so less aliasing; clamped to the picture). */
function sample(img: Planes, r: Rect) {
  const { width: w, height: h } = img;
  const L = new Float64Array(N * N), A = new Float64Array(N * N), B = new Float64Array(N * N);
  for (let sj = 0; sj < 2 * N; sj++) {
    const fy = Math.min(Math.max(r.y + ((sj + 0.5) / (2 * N)) * r.h - 0.5, 0), h - 1);
    const y0 = Math.floor(fy), ay = fy - y0;
    const row0 = y0 * w, row1 = Math.min(y0 + 1, h - 1) * w;
    for (let si = 0; si < 2 * N; si++) {
      const fx = Math.min(Math.max(r.x + ((si + 0.5) / (2 * N)) * r.w - 0.5, 0), w - 1);
      const x0 = Math.floor(fx), ax = fx - x0, x1 = Math.min(x0 + 1, w - 1);
      const k00 = (1 - ax) * (1 - ay), k10 = ax * (1 - ay), k01 = (1 - ax) * ay, k11 = ax * ay;
      const a = row0 + x0, b = row0 + x1, c = row1 + x0, d = row1 + x1;
      const o = (sj >> 1) * N + (si >> 1);
      L[o] += (img.L[a] * k00 + img.L[b] * k10 + img.L[c] * k01 + img.L[d] * k11) / 4;
      A[o] += (img.A[a] * k00 + img.A[b] * k10 + img.A[c] * k01 + img.A[d] * k11) / 4;
      B[o] += (img.B[a] * k00 + img.B[b] * k10 + img.B[c] * k01 + img.B[d] * k11) / 4;
    }
  }
  return { L, A, B };
}

/** The fingerprint of one region of an image (default: the whole image). */
export function describe(img: Img, r: Rect = { x: 0, y: 0, w: img.width, h: img.height }): PhotoSig {
  return describePlanes(planesOf(img), r);
}

function describePlanes(img: Planes, r: Rect): PhotoSig {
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

export interface PhotoCandidate {
  id: string;
  sig: PhotoSig;
  aspect: number;
}

/**
 * Best similarity of each candidate photo to the region around the guide, trying a few scales and offsets.
 * Stops after each region: the phone app carries on a little at a time, to stay quick to the touch.
 */
export function* scoreSteps(frame: Img, guide: Rect, candidates: PhotoCandidate[]): Generator<void, Map<string, number>> {
  const out = new Map<string, number>();
  const planes = planesOf(frame);
  const cx = guide.x + guide.w / 2, cy = guide.y + guide.h / 2;
  for (const c of candidates) {
    // the candidate's own shape, the size of the guide
    let w = guide.w, h = guide.w / c.aspect;
    if (h > guide.h) { h = guide.h; w = h * c.aspect; }
    let best = -1;
    for (const s of SCALES) for (const dx of SHIFTS) for (const dy of SHIFTS) {
      const rw = w * s, rh = h * s;
      const sig = describePlanes(planes, { x: cx - rw / 2 + dx * w, y: cy - rh / 2 + dy * h, w: rw, h: rh });
      best = Math.max(best, similarity(sig, c.sig));
      yield;
    }
    out.set(c.id, best);
  }
  return out;
}

/** scoreSteps, all at once. */
export function scoreFrame(frame: Img, guide: Rect, candidates: PhotoCandidate[]): Map<string, number> {
  const steps = scoreSteps(frame, guide, candidates);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/** The candidates for a Photo stop: the target ('t'), each decoy ('d0', 'd1', …) and each other version's photo ('r0', …). */
export function photoCandidates(p: { target?: PhotoRef; decoys: PhotoRef[]; rivals?: PhotoRef[] }): PhotoCandidate[] {
  return [
    ...(p.target ? [{ id: 't', sig: p.target.sig, aspect: p.target.aspect }] : []),
    ...p.decoys.map((d, i) => ({ id: `d${i}`, sig: d.sig, aspect: d.aspect })),
    ...(p.rivals ?? []).map((d, i) => ({ id: `r${i}`, sig: d.sig, aspect: d.aspect })),
  ];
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
