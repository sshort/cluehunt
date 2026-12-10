// Sight checkpoints: find a real thing (a sculpture, building, tree or sign) by pointing
// the camera at it. The heavy part (a MobileNet image embedder, src/components/embedder.ts)
// turns a picture into a list of numbers; everything here is plain logic, testable
// without a camera:
//   - fingerprints: an embedding stored compactly (int8, base64) and compared by cosine
//   - the match decision: above the threshold, clearly ahead of every other Sight
//     checkpoint, for a few frames in a row
//   - the geofence: whether the player is near enough to open the scanner
//   - the ghost outline: an edge tracing of a reference photo, to line the view up
import { haversineM } from './hotcold';
import type { Hunt, SightRef, Stop } from './types';

/* ---------------- fingerprints ---------------- */

/** An embedding, normalised and stored as base64 int8 (1,024 numbers → about 1.4 KB). */
export function encodeEmbedding(v: ArrayLike<number>): string {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  const n = Math.sqrt(s) || 1;
  const bytes = new Uint8Array(v.length);
  for (let i = 0; i < v.length; i++) bytes[i] = Math.max(-127, Math.min(127, Math.round((v[i] / n) * 127))) & 0xff;
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function decodeEmbedding(s: string): Float32Array {
  const bin = atob(s);
  const out = new Float32Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    const b = bin.charCodeAt(i);
    out[i] = (b > 127 ? b - 256 : b) / 127;
  }
  return out;
}

/** Whether a stored fingerprint is well formed (base64 of a plausible embedding size). */
export function validEmbedding(s: unknown): s is string {
  return typeof s === 'string' && s.length >= 64 && s.length <= 8000 && /^[A-Za-z0-9+/]+=*$/.test(s);
}

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length || !a.length) return 0;
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/* ---------------- the match decision ---------------- */

// Measured on nine Hartley Wintney landmarks (each against a cropped, tilted, darker, blurred
// copy): the right place always ranked first, by 0.17 or more; same-place scores ran 0.42–0.78
// and different places up to 0.46. So the lead over other Sights matters most, and the
// threshold is a floor that organisers tune per checkpoint with Try it.
export const SIGHT_DEFAULTS = { threshold: 0.5, radiusM: 25 } as const;
/** How far the right checkpoint must lead every other Sight checkpoint. */
export const SIGHT_LEAD = 0.1;
/**
 * How far a team's picture must lead another team's version of the same checkpoint. Those are often
 * the same scene with different people (the Christmas hunt's two Team Jigsaw pictures score 0.79
 * against each other), so a 0.1 lead failed most frames of a phone pointed at a screen. Measured on
 * those two pictures in 54 simulated views each, plain and screen-like (colour cast, scan lines,
 * glare): at 0.03 the right picture led in 54 and 47 views and the wrong one in none; at 0.1, 44 and 23.
 */
export const SIGHT_VERSION_LEAD = 0.03;
/** The zoomed-in views stored with each reference: the middle 75% and 55% (then, with fp 2, square views). */
export const ZOOMS = [0.75, 0.55] as const;
/** Square middles of each camera frame, as fractions of its shorter side (src/components/sightViews.ts). */
export const LIVE_CROPS = [1, 0.75, 0.55, 0.4] as const;
/** SightRef.fp for references fingerprinted with square views too: older ones match less well. */
export const SIGHT_FP = 2;
/** Frames in a row (about two a second) the match must hold. */
export const SIGHT_FRAMES = 3;

export interface SightCandidate {
  id: string; // the stop's id
  refs: Float32Array[];
  lead?: number; // how far the target must lead it (default SIGHT_LEAD)
  version?: boolean; // another team's version of the target's checkpoint
}

/** This stop's references, then every other Sight checkpoint's and this one's other versions', to tell look-alikes apart. */
export function sightCandidates(hunt: Hunt, stop: Stop): { target: SightCandidate; others: SightCandidate[] } {
  const of = (s: Stop): SightCandidate => ({ id: s.id, refs: (s.sight?.refs ?? []).flatMap((r) => [r.emb, ...(r.zoom ?? [])]).filter(validEmbedding).map(decodeEmbedding) });
  const versions = (stop.sight?.rivals ?? []).filter(validEmbedding).map(decodeEmbedding);
  return {
    target: of(stop),
    others: [
      ...hunt.stops.filter((s) => s.id !== stop.id && s.type === 'Sight' && s.sight?.refs.length).map(of),
      // This checkpoint's other versions (another team's picture): to beat by the same lead.
      ...(versions.length ? [{ id: `${stop.id}:versions`, refs: versions, lead: SIGHT_VERSION_LEAD, version: true }] : []),
    ],
  };
}

const best = (c: SightCandidate, live: Float32Array[]) => c.refs.reduce((m, r) => live.reduce((n, l) => Math.max(n, cosine(r, l)), m), 0);

export interface SightFrame {
  score: number; // the target's best similarity, 0–1
  rival: number; // the best other Sight checkpoint's
  matched: boolean; // held long enough: found
  near: boolean; // above the threshold this frame (for the meter)
  /** Above the threshold but not far enough ahead of: another team's version, or another checkpoint. */
  blocked?: 'version' | 'other';
}

/** Feed it each frame's embeddings (one per view); it says when the target has been seen for long enough. */
export class SightMatcher {
  private streak = 0;
  constructor(private target: SightCandidate, private others: SightCandidate[], private threshold: number = SIGHT_DEFAULTS.threshold) {}
  feed(live: Float32Array | Float32Array[]): SightFrame {
    if (!Array.isArray(live)) live = [live];
    const score = best(this.target, live);
    const scores = this.others.map((c) => ({ c, s: best(c, live) }));
    const rival = scores.reduce((m, x) => Math.max(m, x.s), 0);
    const close = scores.find((x) => score - x.s < (x.c.lead ?? SIGHT_LEAD));
    const near = score >= this.threshold && !close;
    this.streak = near ? this.streak + 1 : 0;
    return { score, rival, near, matched: this.streak >= SIGHT_FRAMES, ...(score >= this.threshold && close ? { blocked: close.c.version ? 'version' as const : 'other' as const } : {}) };
  }
  reset() {
    this.streak = 0;
  }
}

/** The meter's reading, 0–100: how close the view is to the reference, scaled so the threshold is 100. */
export function meterPercent(score: number, threshold: number): number {
  const floor = Math.max(0, threshold - 0.3); // unrelated views score around here or below
  return Math.round(Math.max(0, Math.min(1, (score - floor) / (threshold - floor))) * 100);
}

/* ---------------- the geofence ---------------- */

export type Fence = { open: true; reason: 'near' | 'no-gps' | 'vague' } | { open: false; distanceM: number };

/**
 * Whether the scanner may open. Near enough, counting GPS error in the player's favour.
 * A checkpoint without a location, or a reading too vague to judge, doesn't lock anyone out.
 */
export function sightFence(fix: { lat: number; lng: number; acc: number } | null, at: { lat: number; lng: number } | undefined, radiusM: number): Fence {
  if (!at) return { open: true, reason: 'no-gps' };
  if (!fix || fix.acc > 100) return { open: true, reason: 'vague' };
  const d = haversineM(fix, at);
  if (d - Math.min(fix.acc, 50) <= radiusM) return { open: true, reason: 'near' };
  return { open: false, distanceM: Math.round(d) };
}

/* ---------------- the ghost outline ---------------- */

export interface Rgba {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/**
 * A see-through tracing of a photo's strongest edges, in white: laid over the camera so
 * the player can line the view up with the reference. Sobel edges, keeping the strongest
 * `keep` share of pixels (so a busy photo and a plain one both give a readable outline).
 */
export function ghostOutline(img: Rgba, keep = 0.09): Uint8ClampedArray<ArrayBuffer> {
  const { width: w, height: h, data } = img;
  const grey = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) grey[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  const mag = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = (dx: number, dy: number) => grey[(y + dy) * w + x + dx];
      const gx = p(1, -1) + 2 * p(1, 0) + p(1, 1) - p(-1, -1) - 2 * p(-1, 0) - p(-1, 1);
      const gy = p(-1, 1) + 2 * p(0, 1) + p(1, 1) - p(-1, -1) - 2 * p(0, -1) - p(1, -1);
      mag[y * w + x] = Math.hypot(gx, gy);
    }
  }
  // The cut-off: the magnitude above which `keep` of the pixels lie (from a histogram).
  let max = 0;
  for (const m of mag) if (m > max) max = m;
  const bins = new Uint32Array(256);
  for (const m of mag) bins[Math.min(255, Math.floor((m / (max || 1)) * 255))]++;
  let above = 0, cut = 255;
  for (; cut > 0; cut--) {
    above += bins[cut];
    if (above >= keep * w * h) break;
  }
  const t = (cut / 255) * max;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    if (mag[i] <= t || !max) continue;
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 255;
    out[i * 4 + 3] = Math.min(255, 140 + Math.round(((mag[i] - t) / (max - t || 1)) * 115));
  }
  return out;
}

/** A reference without its photo: what players' phones receive. */
export function playerRef(r: SightRef): SightRef {
  const { photo: _photo, ...rest } = r;
  return rest;
}
