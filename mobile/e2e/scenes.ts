// Three made-up scenes for trying picture recognition without a camera. Drawn by arithmetic, so the website's
// engine and the app are given exactly the same pixels.
export type SceneName = 'tower' | 'boat' | 'maze';

/** Red, green, blue at (u, v), each across the picture from 0 to 1. */
const SCENES: Record<SceneName, (u: number, v: number) => [number, number, number]> = {
  // A striped lighthouse on a dark hill under a bright sky.
  tower: (u, v) => {
    if (v > 0.78 - 0.12 * Math.sin(u * 3.1)) return [38, 74 + 30 * Math.sin(u * 40), 44];
    const half = 0.07 + 0.07 * v;
    if (v > 0.2 && Math.abs(u - 0.5) < half) return Math.floor(v * 14) % 2 ? [205, 40, 34] : [244, 240, 228];
    if (v > 0.12 && v <= 0.2 && Math.abs(u - 0.5) < 0.1) return [40, 44, 52];
    return Math.hypot(u - 0.8, (v - 0.18) * 1.3) < 0.08 ? [255, 236, 150] : [120 + 70 * v, 170 + 40 * v, 228];
  },
  // A yellow sail on a red hull over waves.
  boat: (u, v) => {
    if (v > 0.15 && v < 0.62 && u > 0.5 - (v - 0.15) * 0.75 && u < 0.5) return [246, 196, 40];
    if (v > 0.25 && v < 0.62 && u > 0.53 && u < 0.53 + (v - 0.25) * 0.7) return [250, 246, 236];
    if (v >= 0.66 && v < 0.8 && Math.abs(u - 0.5) < 0.4 - (v - 0.66) * 1.2) return [160, 30, 36];
    return v > 0.76 + 0.02 * Math.sin(u * 30) ? [20, 70 + 50 * Math.sin(v * 90 + u * 12), 130] : [200, 222, 236];
  },
  // Blocks of purple and green.
  maze: (u, v) => {
    const a = Math.floor(u * 9), b = Math.floor(v * 11);
    return (a * 7 + b * 5 + a * b) % 3 === 0 ? [70, 36, 96] : (a + b * 3) % 4 === 0 ? [90, 180, 110] : [226, 218, 200];
  },
};

/** A scene as red, green, blue, opaque: with a little grain, as a camera has. */
export function draw(name: SceneName, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height * 4);
  let seed = 11;
  for (let y = 0, p = 0; y < height; y++) {
    for (let x = 0; x < width; x++, p += 4) {
      seed = (seed * 48271) % 2147483647;
      const grain = (seed % 9) - 4;
      SCENES[name]((x + 0.5) / width, (y + 0.5) / height).forEach((c, i) => { out[p + i] = Math.max(0, Math.min(255, Math.round(c + grain))); });
      out[p + 3] = 255;
    }
  }
  return out;
}

export const FRAME = { width: 480, height: 640 };

/** A photo of a scene, held up to the camera in front of a plain wall. */
export function held(name: SceneName): Uint8Array {
  const { width, height } = FRAME;
  const size = 340, left = (width - size) / 2, top = (height - size) / 2;
  const photo = draw(name, size, size);
  const out = new Uint8Array(width * height * 4);
  for (let i = 0; i < out.length; i += 4) { out[i] = 150 + (i % 7); out[i + 1] = 146 + (i % 5); out[i + 2] = 138; out[i + 3] = 255; }
  for (let y = 0; y < size; y++) out.set(photo.subarray(y * size * 4, (y + 1) * size * 4), ((top + y) * width + left) * 4);
  return out;
}
