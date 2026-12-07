// Synthetic checks for the photo matcher: "photos" are generated pictures, and a
// "camera frame" puts one on a textured wall with a frame border, then moves,
// scales, rotates, relights, tints, blurs and adds noise and glare. The real
// check is on phones at the venue (the Builder's live meter); these guard the
// maths and the thresholds.
import { describe as suite, expect, it } from 'vitest';
import { rng } from './challenges';
import { describe, guideRect, PhotoMatcher, scoreFrame, similarity, THRESHOLDS, type Img } from './photomatch';

function blank(w: number, h: number): Img {
  return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
}

function set(img: Img, x: number, y: number, r: number, g: number, b: number) {
  const k = (y * img.width + x) * 4;
  img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255;
}

/** A picture: a gradient sky, ground, and a few blobs, bars and stripes. */
function photo(seed: string, w = 160, h = 120): Img {
  const R = rng(seed);
  const col = () => [R() * 255, R() * 255, R() * 255];
  const top = col(), bottom = col();
  const horizon = 0.3 + R() * 0.4;
  const shapes = Array.from({ length: 7 }, () => ({ kind: R() < 0.5 ? 'e' : 'r', x: R(), y: R(), rx: 0.05 + R() * 0.25, ry: 0.05 + R() * 0.25, c: col() }));
  const stripe = { f: 4 + R() * 10, a: R() * Math.PI, c: col() };
  const img = blank(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h;
    let c = v < horizon ? top.map((t, k) => t * (1 - v) + bottom[k] * v * 0.3) : bottom.map((t) => t * (0.7 + 0.3 * v));
    if (v > horizon && Math.sin((u * Math.cos(stripe.a) + v * Math.sin(stripe.a)) * stripe.f * 6.28) > 0.6) c = stripe.c;
    for (const s of shapes) {
      const inside = s.kind === 'e' ? ((u - s.x) / s.rx) ** 2 + ((v - s.y) / s.ry) ** 2 < 1 : Math.abs(u - s.x) < s.rx && Math.abs(v - s.y) < s.ry * 0.5;
      if (inside) c = s.c;
    }
    set(img, x, y, c[0], c[1], c[2]);
  }
  return img;
}

interface Shot {
  scale: number; dx: number; dy: number; rot: number; // placement relative to the guide
  gain: [number, number, number]; offset: number; contrast: number; noise: number; glare: boolean;
}

function shot(seed: string, hard = false): Shot {
  const R = rng(seed);
  const k = hard ? 1.4 : 1;
  return {
    scale: 1 + (R() - 0.5) * 0.24 * k, dx: (R() - 0.5) * 0.1 * k, dy: (R() - 0.5) * 0.1 * k, rot: (R() - 0.5) * (10 * k) * (Math.PI / 180),
    gain: [0.85 + R() * 0.3, 0.85 + R() * 0.3, 0.85 + R() * 0.3], offset: (R() - 0.5) * 50, contrast: 0.7 + R() * 0.4, noise: 4 + R() * 6, glare: R() < 0.4,
  };
}

/** A 320×240 camera frame of a photo on a wall, roughly inside the guide. */
function cameraFrame(pic: Img | null, aspect: number, s: Shot, wallSeed: string): Img {
  const W = 320, H = 240;
  const R = rng(wallSeed);
  const wall = [150 + R() * 80, 140 + R() * 80, 120 + R() * 80];
  const g = guideRect(W, H, aspect);
  const cx = g.x + g.w / 2 + s.dx * g.w, cy = g.y + g.h / 2 + s.dy * g.h;
  const pw = g.w * s.scale, ph = g.h * s.scale;
  const border = 5;
  const cos = Math.cos(-s.rot), sin = Math.sin(-s.rot);
  const out = blank(W, H);
  const glare = { x: R() * W, y: R() * H, r: 14 + R() * 10 };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // inverse rotation into the photo's frame
    const rx = (x - cx) * cos - (y - cy) * sin, ry = (x - cx) * sin + (y - cy) * cos;
    let c: number[];
    const n = Math.sin(x * 0.31) * Math.cos(y * 0.27) * 8;
    if (pic && Math.abs(rx) < pw / 2 && Math.abs(ry) < ph / 2) {
      const u = (rx / pw + 0.5) * pic.width, v = (ry / ph + 0.5) * pic.height;
      const k = (Math.min(pic.height - 1, Math.max(0, Math.floor(v))) * pic.width + Math.min(pic.width - 1, Math.max(0, Math.floor(u)))) * 4;
      c = [pic.data[k], pic.data[k + 1], pic.data[k + 2]];
    } else if (pic && Math.abs(rx) < pw / 2 + border && Math.abs(ry) < ph / 2 + border) {
      c = [40, 32, 28]; // the picture frame
    } else {
      c = wall.map((v) => v + n);
    }
    c = c.map((v, k) => (v - 128) * s.contrast * s.gain[k] + 128 + s.offset + (R() - 0.5) * 2 * s.noise);
    if (s.glare) {
      const d2 = (x - glare.x) ** 2 + (y - glare.y) ** 2;
      const add = 90 * Math.exp(-d2 / (2 * glare.r ** 2));
      c = c.map((v) => v + add);
    }
    set(out, x, y, c[0], c[1], c[2]);
  }
  return out;
}

const aspectOf = (img: Img) => img.width / img.height;

suite('photo match', () => {
  it('a photo matches itself exactly, and different photos less', () => {
    const a = photo('a'), b = photo('b');
    expect(similarity(describe(a), describe(a))).toBeCloseTo(1, 3);
    expect(similarity(describe(a), describe(b))).toBeLessThan(0.6);
  });

  it('ignores brightness and contrast changes', () => {
    const a = photo('a');
    const dim = blank(a.width, a.height);
    for (let k = 0; k < a.data.length; k += 4) for (let c = 0; c < 3; c++) dim.data[k + c] = a.data[k + c] * 0.6 + 30;
    expect(similarity(describe(a), describe(dim))).toBeGreaterThan(0.95);
  });

  it('finds the target in camera frames and keeps decoys and empty walls well below it', () => {
    const targets = Array.from({ length: 6 }, (_, i) => photo(`target-${i}`));
    const decoys = Array.from({ length: 6 }, (_, i) => photo(`decoy-${i}`));
    const pos: number[] = [], neg: number[] = [], wall: number[] = [];
    targets.forEach((t, i) => {
      const cand = [{ id: 't', sig: describe(t), aspect: aspectOf(t) }];
      for (let k = 0; k < 4; k++) {
        const g = guideRect(320, 240, aspectOf(t));
        pos.push(scoreFrame(cameraFrame(t, aspectOf(t), shot(`p${i}${k}`), `w${i}${k}`), g, cand).get('t')!);
        neg.push(scoreFrame(cameraFrame(decoys[(i + k) % 6], aspectOf(t), shot(`n${i}${k}`), `v${i}${k}`), g, cand).get('t')!);
        wall.push(scoreFrame(cameraFrame(null, aspectOf(t), shot(`e${i}${k}`), `u${i}${k}`), g, cand).get('t')!);
      }
    });
    const min = Math.min(...pos), maxNeg = Math.max(...neg, ...wall);
    const t = THRESHOLDS.normal.score;
    // Report the spread for tuning: npx vitest run photomatch --reporter verbose
    console.info(`photo match: target min ${min.toFixed(3)} · median ${pos.sort()[pos.length >> 1].toFixed(3)} | decoy max ${Math.max(...neg).toFixed(3)} | wall max ${Math.max(...wall).toFixed(3)} | normal threshold ${t}`);
    expect(pos.filter((p) => p >= t).length / pos.length).toBeGreaterThanOrEqual(0.9);
    expect(maxNeg).toBeLessThan(t);
  }, 30_000); // heavy image maths (~2.3 s alone): can pass the 5 s default on a busy CI runner

  it('picks the right photo when the target and a decoy are both registered', () => {
    const t = photo('target-x'), d = photo('decoy-x');
    const cands = [{ id: 't', sig: describe(t), aspect: aspectOf(t) }, { id: 'd', sig: describe(d), aspect: aspectOf(d) }];
    const g = guideRect(320, 240, aspectOf(t));
    const onTarget = scoreFrame(cameraFrame(t, aspectOf(t), shot('s1'), 'w1'), g, cands);
    const onDecoy = scoreFrame(cameraFrame(d, aspectOf(d), shot('s2'), 'w2'), g, cands);
    expect(onTarget.get('t')!).toBeGreaterThan(onTarget.get('d')! + THRESHOLDS.normal.margin);
    expect(onDecoy.get('d')!).toBeGreaterThan(onDecoy.get('t')! + THRESHOLDS.normal.margin);
  });

  it('only reports a match after several frames in a row', () => {
    const m = new PhotoMatcher('normal');
    const hit = new Map([['t', 0.9], ['d', 0.4]]);
    const miss = new Map([['t', 0.5], ['d', 0.45]]);
    expect(m.push(hit)).toBeNull();
    expect(m.push(hit)).toBeNull();
    expect(m.push(miss)).toBeNull(); // run broken
    expect(m.push(hit)).toBeNull();
    expect(m.push(hit)).toBeNull();
    expect(m.push(hit)).toEqual({ id: 't', score: 0.9 });
    // a close runner-up blocks it
    const close = new Map([['t', 0.85], ['d', 0.82]]);
    for (let i = 0; i < 5; i++) expect(m.push(close)).toBeNull();
  });
});
