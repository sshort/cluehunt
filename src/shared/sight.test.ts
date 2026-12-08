import { describe, expect, it } from 'vitest';
import { blankHunt, insertStop } from './games';
import { parseHuntFile } from './io';
import { sealHunt } from './seal';
import * as E from './engine';
import { cosine, decodeEmbedding, encodeEmbedding, ghostOutline, meterPercent, SIGHT_FRAMES, SightMatcher, sightCandidates, sightFence } from './sight';

/** A pseudo-random embedding, and a noisy copy of one. */
function rnd(seed: number, n = 1024) {
  let x = seed;
  return Float32Array.from({ length: n }, () => ((x = (x * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) - 0.5);
}
const noisy = (v: Float32Array, amount: number, seed: number) => { const r = rnd(seed, v.length); return v.map((x, i) => x + r[i] * amount); };

describe('Sight fingerprints', () => {
  it('survive storing as int8 base64, at about 1.4 KB', () => {
    const v = rnd(1);
    const s = encodeEmbedding(v);
    expect(s.length).toBeLessThan(1400);
    expect(cosine(decodeEmbedding(s), v)).toBeGreaterThan(0.995);
  });
  it('score the same view high and an unrelated one low', () => {
    const a = rnd(1);
    expect(cosine(a, noisy(a, 0.3, 9))).toBeGreaterThan(0.9);
    expect(Math.abs(cosine(a, rnd(2)))).toBeLessThan(0.15);
  });
});

describe('the match decision', () => {
  const target = rnd(1), rival = rnd(2);
  const m = () => new SightMatcher({ id: 't', refs: [target] }, [{ id: 'o', refs: [rival] }], 0.72);
  it('needs a few frames in a row', () => {
    const s = m();
    const frames = Array.from({ length: SIGHT_FRAMES }, (_, k) => s.feed(noisy(target, 0.2, 10 + k)));
    expect(frames.slice(0, -1).every((f) => !f.matched)).toBe(true);
    expect(frames.at(-1)!.matched).toBe(true);
  });
  it('starts again after a frame that doesn’t match', () => {
    const s = m();
    s.feed(noisy(target, 0.2, 1));
    s.feed(noisy(target, 0.2, 2));
    s.feed(rnd(77));
    expect(s.feed(noisy(target, 0.2, 3)).matched).toBe(false);
  });
  it('won’t match a view that looks as much like another Sight checkpoint', () => {
    const len = (v: Float32Array) => Math.hypot(...v);
    const blend = target.map((x, i) => x / len(target) + rival[i] / len(rival)); // equally like both
    const s = new SightMatcher({ id: 't', refs: [target] }, [{ id: 'o', refs: [rival] }], 0.6);
    for (let k = 0; k < 5; k++) expect(s.feed(blend).matched).toBe(false);
  });
  it('scales the meter so the threshold is 100', () => {
    expect(meterPercent(0.72, 0.72)).toBe(100);
    expect(meterPercent(0.1, 0.72)).toBe(0);
    expect(meterPercent(0.6, 0.72)).toBeGreaterThan(40);
  });
});

describe('the geofence', () => {
  const at = { lat: 51.3046, lng: -0.9025 };
  it('opens near the checkpoint, counting GPS error in the player’s favour', () => {
    expect(sightFence({ lat: 51.3047, lng: -0.9025, acc: 8 }, at, 25)).toEqual({ open: true, reason: 'near' });
    const far = sightFence({ lat: 51.3060, lng: -0.9025, acc: 8 }, at, 25); // about 156 m
    expect(far.open).toBe(false);
    expect(sightFence({ lat: 51.3050, lng: -0.9025, acc: 30 }, at, 25).open).toBe(true); // 44 m, ±30 m
  });
  it('never locks anyone out for want of GPS', () => {
    expect(sightFence({ lat: 0, lng: 0, acc: 500 }, at, 25)).toEqual({ open: true, reason: 'vague' });
    expect(sightFence(null, at, 25)).toEqual({ open: true, reason: 'vague' });
    expect(sightFence({ lat: 0, lng: 0, acc: 5 }, undefined, 25)).toEqual({ open: true, reason: 'no-gps' });
  });
});

describe('the ghost outline', () => {
  it('traces the edges of a shape and leaves flat areas clear', () => {
    const w = 40, h = 40, data = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) data.set([0, 0, 0, 255], (y * w + x) * 4);
    const g = ghostOutline({ data, width: w, height: h }, 0.1);
    const alpha = (x: number, y: number) => g[(y * w + x) * 4 + 3];
    expect(alpha(10, 20)).toBeGreaterThan(0); // the square's left edge
    expect(alpha(20, 20)).toBe(0); // inside
    expect(alpha(3, 3)).toBe(0); // background
  });
});

describe('Sight checkpoints in hunt files and players’ phones', () => {
  it('keeps fingerprints for players but not the reference photos', () => {
    const h = blankHunt('Test');
    const emb = encodeEmbedding(rnd(5));
    insertStop(h, { type: 'Sight', sight: { refs: [{ emb, zoom: [emb, 'bad!'], heading: 270, photo: 'data:image/jpeg;base64,AAAA' }], showGhost: true, threshold: 0.7, radiusM: 20 } });
    const r = parseHuntFile(JSON.stringify({ hunt: h }), blankHunt(''));
    if (!r.ok) throw new Error(r.error);
    const stop = r.hunt.stops.find((s) => s.type === 'Sight')!;
    expect(stop.sight).toMatchObject({ refs: [{ emb, zoom: [emb], heading: 270, photo: 'data:image/jpeg;base64,AAAA' }], threshold: 0.7, radiusM: 20 });
    const sealed = sealHunt(r.hunt, 'g', E.combination(r.hunt)).stops.find((s) => s.type === 'Sight')!;
    expect(sealed.sight!.refs).toEqual([{ emb, zoom: [emb], heading: 270 }]);
    expect(sightCandidates(r.hunt, stop).target.refs).toHaveLength(2); // the view and its zoom
  });
  it('drops a malformed fingerprint and clamps the settings', () => {
    const h = blankHunt('Test');
    insertStop(h, { type: 'Sight', sight: { refs: [{ emb: 'not base64!' }], showGhost: false, threshold: 3, radiusM: 1 } });
    const r = parseHuntFile(JSON.stringify({ hunt: h }), blankHunt(''));
    if (!r.ok) throw new Error(r.error);
    expect(r.hunt.stops.find((s) => s.type === 'Sight')!.sight).toEqual({ refs: [], showGhost: false, threshold: 0.95, radiusM: 5 });
  });
});

describe('several views per frame', () => {
  it('matches on the best of the frame’s views, and still needs the lead over other Sights', () => {
    const unit = (...v: number[]) => { const n = Math.hypot(...v); return Float32Array.from(v.map((x) => x / n)); };
    const m = new SightMatcher({ id: 'a', refs: [unit(1, 0, 0)] }, [{ id: 'b', refs: [unit(0, 1, 0)] }], 0.5);
    // The whole frame is off, but its zoomed-in middle matches.
    const views = [unit(0.2, 0.3, 1), unit(1, 0.1, 0)];
    expect(m.feed(views).near).toBe(true);
    expect(m.feed(views[0]).near).toBe(false);
    // A view that looks like the other Sight as much as the target doesn't count.
    expect(new SightMatcher({ id: 'a', refs: [unit(1, 0, 0)] }, [{ id: 'b', refs: [unit(0, 1, 0)] }], 0.5).feed([unit(1, 0.95, 0)]).near).toBe(false);
  });
});
