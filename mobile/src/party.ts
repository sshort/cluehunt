// Where every piece of the celebration goes, worked out before it starts so that the phone can play it
// without the app's help. The same streamers, confetti and fireworks as the website's (src/components/Celebration.tsx).
// Only arithmetic here, so it's tested; Celebration.tsx draws it.

const COLOURS = ['#E2B04A', '#2F6B4F', '#7FC8A9', '#E0644F', '#5B8DEF', '#C77DDB', '#F2A65A']; // no white: it vanishes on the cream page
const FRAME = 16.7; // ms; speeds below are per frame, as on the website

/** A value at each of some times (ms from the start). */
export interface Path { at: number[]; to: number[] }
export interface Piece { x: Path; y: Path; colour: string }
export interface Confetto extends Piece { size: number; turn: number; flip: number }
export interface Streamer extends Piece { len: number; w: number; sway: Path }
export interface Spark extends Piece { opacity: Path }
export interface Party { ms: number; confetti: Confetto[]; streamers: Streamer[]; rockets: Spark[]; sparks: Spark[] }

/** `big`: the grand finish (more fireworks, for longer). */
export function party(W: number, H: number, big = false, random: () => number = Math.random): Party {
  const ms = big ? 6500 : 4200;
  const frames = ms / FRAME;
  const rnd = (a: number, b: number) => a + random() * (b - a);
  const colour = () => COLOURS[Math.floor(random() * COLOURS.length)];
  const many = <T,>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));
  const along = (from: number, perFrame: number): Path => ({ at: [0, ms], to: [from, from + perFrame * frames] });

  const confetti = many(big ? 110 : 80, () => ({
    x: along(rnd(0, W), rnd(-0.8, 0.8)), y: along(rnd(-H * 0.5, -10), rnd(1.5, 3.5)), colour: colour(),
    size: rnd(6, 10), turn: rnd(-0.2, 0.2) * frames * 57, flip: rnd(3, 8) * 360,
  }));
  const streamers = many(big ? 30 : 20, () => {
    const phase = rnd(0, Math.PI * 2), spin = rnd(0.05, 0.12);
    const at = many(25, (i) => (ms * i) / 24);
    return {
      x: along(rnd(0, W), rnd(-0.4, 0.4)), y: along(rnd(-H * 0.6, -100), rnd(1.6, 3.2)), colour: colour(),
      len: rnd(40, 90), w: rnd(4, 7), sway: { at, to: at.map((t) => Math.sin(phase + (spin * t) / FRAME)) },
    };
  });

  const rockets: Spark[] = [], sparks: Spark[] = [];
  const each = big ? 28 : 26;
  for (let i = 0; i < (big ? 8 : 4); i++) {
    const c = colour(), x = rnd(W * 0.15, W * 0.85), top = rnd(H * 0.12, H * 0.4);
    const from = 150 + i * (big ? 520 : 600) + rnd(0, 200);
    const burst = from + ((H + 10 - top) / rnd(14, 18)) * FRAME; // quicker than the website's, so each bursts before the end
    rockets.push({ colour: c, x: { at: [0, ms], to: [x, x] }, y: { at: [from, burst], to: [H + 10, top] }, opacity: { at: [from, from + 1, burst, burst + 1], to: [0, 1, 1, 0] } });
    for (let k = 0; k < each; k++) {
      const a = (k / each) * Math.PI * 2 + rnd(-0.05, 0.05), speed = rnd(2.2, 4.6), life = rnd(55, 85);
      // Flies out, slows in the air and sinks: worked out frame by frame, and kept at a few points along the way.
      let px = x, py = top, vx = Math.cos(a) * speed, vy = Math.sin(a) * speed;
      const at = [burst], xs = [px], ys = [py];
      for (let n = 1; n <= life; n++) {
        vx *= 0.97; vy = vy * 0.97 + 0.06;
        px += vx; py += vy;
        if (n % 9 === 0) { at.push(burst + n * FRAME); xs.push(px); ys.push(py); }
      }
      sparks.push({ colour: c, x: { at, to: xs }, y: { at, to: ys }, opacity: { at: [burst - 1, burst, burst + life * FRAME], to: [0, 1, 0] } });
    }
  }
  return { ms, confetti, streamers, rockets, sparks };
}
