// Makes assets/sounds/*.wav, the sounds the website makes live (../src/shared/feedback.ts).
// Run again after changing one: node mobile/scripts/sounds.mjs
import { writeFileSync } from 'node:fs';

const RATE = 22050;
const out = new URL('../assets/sounds/', import.meta.url);
let seed = 1;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1; // the same file every time

/** One shaped note, sliding from `freq` to `to`. */
const tone = (freq, dur, { type = 'sine', vol = 0.25, at = 0, to = freq, attack = 0.004 } = {}) => ({ at, dur, make: () => {
  let phase = 0;
  return (t) => {
    phase += (freq * (to / freq) ** (t / dur)) / RATE;
    const p = phase % 1;
    const wave = type === 'sine' ? Math.sin(2 * Math.PI * p) : type === 'square' ? (p < 0.5 ? 1 : -1) : type === 'sawtooth' ? 2 * p - 1 : 1 - 4 * Math.abs(p - 0.5);
    return wave * (t < attack ? vol * (t / attack) : vol * (0.0001 / vol) ** ((t - attack) / (dur - attack)));
  };
} });
/** A burst of noise through a band filter: clicks, bells, paper. */
const noise = (dur, { freq = 3000, q = 1, vol = 0.3, at = 0 } = {}) => ({ at, dur, make: () => {
  const w = (2 * Math.PI * Math.min(freq, RATE * 0.45)) / RATE;
  const a = Math.sin(w) / (2 * q);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (t) => {
    const x = random() * (1 - t / dur);
    const y = (a * x - a * x2 + 2 * Math.cos(w) * y1 - (1 - a) * y2) / (1 + a);
    [x2, x1, y2, y1] = [x1, x, y1, y];
    return y * vol;
  };
} });

const bell = (f) => [tone(f, 1.4, { vol: 0.3, attack: 0.003 }), tone(f * 2.01, 0.8, { vol: 0.12, attack: 0.003 }), tone(f * 3.02, 0.45, { vol: 0.06, attack: 0.002 }), tone(f * 4.17, 0.25, { vol: 0.03, attack: 0.002 }), noise(0.02, { freq: 5000, q: 3, vol: 0.15 })];
const SOUNDS = {
  tick: [noise(0.018, { freq: 4200, q: 2.5, vol: 0.35 })],
  knock: [noise(0.03, { freq: 1600, q: 3, vol: 0.6 }), tone(220, 0.09, { type: 'triangle', vol: 0.4 })],
  toggle: [noise(0.025, { freq: 2600, q: 4, vol: 0.45 }), tone(660, 0.07, { type: 'triangle', vol: 0.15 })],
  swap: [noise(0.05, { freq: 900, q: 1.2, vol: 0.3 }), tone(640, 0.08, { vol: 0.15, to: 480, at: 0.02 })],
  bump: [tone(110, 0.12, { vol: 0.45, to: 70 }), noise(0.04, { freq: 600, vol: 0.3 })],
  step: [tone(660, 0.1, { type: 'triangle', vol: 0.22 }), tone(880, 0.14, { type: 'triangle', vol: 0.22, at: 0.08 })],
  fail: [tone(150, 0.13, { type: 'square', vol: 0.12, to: 120 }), tone(130, 0.18, { type: 'square', vol: 0.12, to: 100, at: 0.16 })],
  snap: [noise(0.09, { freq: 2200, q: 0.6, vol: 0.9 }), noise(0.2, { freq: 600, q: 0.8, vol: 0.4, at: 0.02 }), tone(90, 0.18, { vol: 0.4, to: 50 })],
  twinkle: [1568, 2093, 2637].map((f, i) => tone(f, 0.12, { vol: 0.08, at: i * 0.05 })),
  jingle: [...[0, 1, 2, 3].map((i) => noise(0.035, { freq: 6500 + i * 400, q: 6, vol: 0.3, at: i * 0.03 })), tone(2637, 0.08, { type: 'triangle', vol: 0.05, at: 0.02 })],
  fold: [noise(0.12, { freq: 1400, q: 0.5, vol: 0.35 }), noise(0.04, { freq: 400, vol: 0.4, at: 0.1 })],
  fanfare: [
    ...Array.from({ length: 8 }, (_, i) => tone([1047, 1175][i % 2], 0.07, { type: 'triangle', vol: 0.14, at: i * 0.045 })),
    ...[523, 659, 784, 1047].map((f, i) => tone(f, 0.16, { type: 'square', vol: 0.07, at: 0.38 + i * 0.08 })),
    ...[523, 659, 784, 1047, 1319].map((f) => tone(f, 0.9, { type: 'triangle', vol: 0.12, at: 0.72, attack: 0.02 })),
    tone(262, 0.9, { vol: 0.18, at: 0.72, attack: 0.02 }),
  ],
  ...Object.fromEntries([392, 494, 587, 784].map((f, i) => [`pad${i}`, [tone(f, 0.38, { type: 'triangle', vol: 0.3 })]])),
  ...Object.fromEntries([196, 220, 246.94, 261.63, 293.66, 329.63, 349.23, 392].map((f, i) => [`bell${i}`, bell(f)])),
};

for (const [name, parts] of Object.entries(SOUNDS)) {
  const n = Math.ceil((Math.max(...parts.map((p) => p.at + p.dur)) + 0.02) * RATE);
  const mix = new Float64Array(n);
  for (const p of parts) {
    const f = p.make();
    const from = Math.round(p.at * RATE);
    for (let i = 0; i < p.dur * RATE; i++) mix[from + i] += f(i / RATE);
  }
  const wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
  mix.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  writeFileSync(new URL(`${name}.wav`, out), wav);
}
