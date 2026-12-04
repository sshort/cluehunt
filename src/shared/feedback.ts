// Sounds and haptic clicks for the player app, mini-games above all. Sounds are
// made with Web Audio (no files to download); clicks use navigator.vibrate on
// Android and, on iPhone (Safari 18+, which has no vibrate), the Taptic tick a
// switch control gives when it is toggled. Both can be turned off by the player.
import { useSyncExternalStore } from 'react';

const SOUND = 'cluehunt.sound';
const HAPTICS = 'cluehunt.haptics';
const listeners = new Set<() => void>();
const read = (k: string) => (typeof localStorage === 'undefined' ? true : localStorage.getItem(k) !== 'off');

export function setSound(on: boolean) {
  localStorage.setItem(SOUND, on ? 'on' : 'off');
  listeners.forEach((l) => l());
  if (on) fx.press();
}
export function setHaptics(on: boolean) {
  localStorage.setItem(HAPTICS, on ? 'on' : 'off');
  listeners.forEach((l) => l());
  if (on) buzz(15);
}
/** The player's sound and haptics choices, live. */
export function useFeedbackPrefs(): { sound: boolean; haptics: boolean } {
  const key = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => `${read(SOUND)}|${read(HAPTICS)}`,
    () => 'true|true',
  );
  const [sound, haptics] = key.split('|').map((v) => v === 'true');
  return { sound, haptics };
}

/* ---------------- sound ---------------- */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
function audio(): AudioContext | null {
  if (!read(SOUND) || typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.6;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}
// iPhone only lets audio start inside a tap: wake the context on the first one.
if (typeof window !== 'undefined') {
  const wake = () => {
    if (read(SOUND)) audio();
    window.removeEventListener('pointerdown', wake, true);
    window.removeEventListener('keydown', wake, true);
  };
  window.addEventListener('pointerdown', wake, true);
  window.addEventListener('keydown', wake, true);
}

/** One shaped tone. */
function tone(freq: number, dur: number, { type = 'sine' as OscillatorType, vol = 0.25, at = 0, to = freq, attack = 0.004 } = {}) {
  const a = audio();
  if (!a || !master) return;
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** A short burst of filtered noise: mechanical clicks, rolling. */
function noise(dur: number, { freq = 3000, q = 1, vol = 0.3, at = 0 } = {}) {
  const a = audio();
  if (!a || !master) return;
  const t = a.currentTime + at;
  const len = Math.max(1, Math.round(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

/* ---------------- haptics ---------------- */

let iosSwitch: HTMLInputElement | null = null;
export function buzz(pattern: number | number[]) {
  if (!pattern || !read(HAPTICS) || typeof navigator === 'undefined') return;
  if ('vibrate' in navigator) {
    navigator.vibrate?.(pattern);
    return;
  }
  // Safari 18+: toggling a switch control gives one Taptic tick (only during a tap).
  if (typeof document === 'undefined') return;
  if (!iosSwitch) {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
    iosSwitch = document.createElement('input');
    iosSwitch.type = 'checkbox';
    iosSwitch.setAttribute('switch', '');
    iosSwitch.tabIndex = -1;
    label.appendChild(iosSwitch);
    document.body.appendChild(label);
  }
  (iosSwitch.parentElement as HTMLLabelElement).click();
}

/* ---------------- the sounds the games use ---------------- */

let lastTick = 0;
export const fx = {
  /** One notch of a wheel or dial. */
  tick() {
    const now = performance.now();
    if (now - lastTick < 28) return; // a fast spin shouldn't turn into a buzz
    lastTick = now;
    noise(0.018, { freq: 4200, q: 2.5, vol: 0.35 });
    buzz(6);
  },
  /** The dial's tumbler catching: a heavier click. */
  detent() {
    noise(0.03, { freq: 1600, q: 3, vol: 0.6 });
    tone(220, 0.06, { type: 'triangle', vol: 0.25 });
    buzz(30);
  },
  /** A button or key press. */
  press() {
    tone(900, 0.05, { type: 'triangle', vol: 0.18, to: 700 });
    buzz(10);
  },
  /** A switch flipping. */
  toggle(on: boolean) {
    noise(0.025, { freq: on ? 2600 : 1800, q: 4, vol: 0.45 });
    tone(on ? 660 : 440, 0.07, { type: 'triangle', vol: 0.15 });
    buzz(12);
  },
  /** Picking up a jigsaw tile. */
  pick() {
    tone(520, 0.06, { type: 'sine', vol: 0.18, to: 640 });
    buzz(8);
  },
  /** Two jigsaw tiles swapping. */
  swap() {
    noise(0.05, { freq: 900, q: 1.2, vol: 0.3 });
    tone(640, 0.08, { type: 'sine', vol: 0.15, to: 480, at: 0.02 });
    buzz(14);
  },
  /** A sequence-game pane: four notes of a chord. */
  pad(i: number, long = false) {
    tone([392, 494, 587, 784][i % 4], long ? 0.38 : 0.22, { type: 'triangle', vol: 0.3 });
    if (!long) buzz(12); // the pattern being shown plays without clicks
  },
  /** The marble setting off. */
  roll(sec: number) {
    noise(Math.min(2, sec), { freq: 380, q: 0.7, vol: 0.22 });
  },
  /** The marble hitting a wall. */
  bump() {
    tone(110, 0.12, { type: 'sine', vol: 0.45, to: 70 });
    noise(0.04, { freq: 600, q: 1, vol: 0.3 });
    buzz(25);
  },
  /** Holding the button: a rising hum while it fills. Returns a stop function. */
  hold(sec: number): () => void {
    const a = audio();
    buzz(10);
    if (!a || !master) return () => {};
    const o = a.createOscillator();
    const g = a.createGain();
    const t = a.currentTime;
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(110, t);
    o.frequency.linearRampToValueAtTime(330, t + sec);
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.08);
    o.connect(f).connect(g).connect(master);
    o.start(t);
    return () => {
      const n = a.currentTime;
      g.gain.cancelScheduledValues(n);
      g.gain.setValueAtTime(g.gain.value, n);
      g.gain.exponentialRampToValueAtTime(0.0001, n + 0.06);
      o.stop(n + 0.08);
    };
  },
  /** A small step forward (a number set, a round done, a code scanned). */
  step() {
    tone(660, 0.1, { type: 'triangle', vol: 0.22 });
    tone(880, 0.14, { type: 'triangle', vol: 0.22, at: 0.08 });
    buzz(20);
  },
  /** Solved: a bright rising chime. */
  success() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, { type: 'triangle', vol: 0.22, at: i * 0.09 }));
    buzz([30, 60, 30, 60, 80]);
  },
  /** A mini-game solved: a quick trill, a rising run and a bright held chord. */
  fanfare() {
    const trill = [1047, 1175];
    for (let i = 0; i < 8; i++) tone(trill[i % 2], 0.07, { type: 'triangle', vol: 0.14, at: i * 0.045 });
    const run = [523, 659, 784, 1047];
    run.forEach((f, i) => tone(f, 0.16, { type: 'square', vol: 0.07, at: 0.38 + i * 0.08 }));
    [523, 659, 784, 1047, 1319].forEach((f) => tone(f, 0.9, { type: 'triangle', vol: 0.12, at: 0.72, attack: 0.02 }));
    tone(262, 0.9, { type: 'sine', vol: 0.18, at: 0.72, attack: 0.02 });
    buzz([20, 30, 20, 30, 20, 120, 60]);
  },
  /** The cryptex opening: the fanfare, then a second, higher flourish. */
  grandFanfare() {
    fx.fanfare();
    [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.14, { type: 'square', vol: 0.06, at: 1.5 + i * 0.07 }));
    [392, 784, 988, 1175, 1568].forEach((f) => tone(f, 1.4, { type: 'triangle', vol: 0.12, at: 1.82, attack: 0.03 }));
    buzz([20, 30, 20, 30, 20, 120, 60, 600, 200]);
  },
  /* ---- Christmas set ---- */
  /** A handbell: a bright strike with inharmonic partials and a long ring. */
  bell(freq: number, quiet = false) {
    const v = quiet ? 0.6 : 1;
    tone(freq, 1.4, { type: 'sine', vol: 0.3 * v, attack: 0.003 });
    tone(freq * 2.01, 0.8, { type: 'sine', vol: 0.12 * v, attack: 0.003 });
    tone(freq * 3.02, 0.45, { type: 'sine', vol: 0.06 * v, attack: 0.002 });
    tone(freq * 4.17, 0.25, { type: 'sine', vol: 0.03 * v, attack: 0.002 });
    noise(0.02, { freq: 5000, q: 3, vol: 0.15 * v });
    if (!quiet) buzz(14);
  },
  /** The cracker snapping: a crack of noise and a thump. */
  snap() {
    noise(0.09, { freq: 2200, q: 0.6, vol: 0.9 });
    noise(0.2, { freq: 600, q: 0.8, vol: 0.4, at: 0.02 });
    tone(90, 0.18, { type: 'sine', vol: 0.4, to: 50 });
    buzz([40, 30, 25]);
  },
  /** The cracker straining: a short creak while the needle is good. */
  creak() {
    tone(180, 0.08, { type: 'sawtooth', vol: 0.05, to: 240 });
    buzz(8);
  },
  /** A string of lights coming clear: a little rising twinkle. */
  twinkle() {
    [1568, 2093, 2637].forEach((f, i) => tone(f, 0.12, { type: 'sine', vol: 0.06, at: i * 0.05 }));
  },
  /** A bulb picked up or put down. */
  clink(up = true) {
    tone(up ? 2400 : 1800, 0.06, { type: 'sine', vol: 0.12 });
    buzz(up ? 8 : 12);
  },
  /** The sleigh landing on a roof: a shake of sleigh bells. */
  jingle() {
    for (let i = 0; i < 4; i++) noise(0.035, { freq: 6500 + i * 400, q: 6, vol: 0.18, at: i * 0.03 });
    tone(2637, 0.08, { type: 'triangle', vol: 0.04, at: 0.02 });
    buzz(10);
  },
  /** A paper flap folding over. */
  fold() {
    noise(0.12, { freq: 1400, q: 0.5, vol: 0.35 });
    noise(0.04, { freq: 400, q: 1, vol: 0.4, at: 0.1 });
    buzz([10, 40, 18]);
  },
  /** Wrong: a low double buzz. */
  fail() {
    tone(150, 0.13, { type: 'square', vol: 0.12, to: 120 });
    tone(130, 0.18, { type: 'square', vol: 0.12, to: 100, at: 0.16 });
    buzz([60, 50, 60]);
  },
};
