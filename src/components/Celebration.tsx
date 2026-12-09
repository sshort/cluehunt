// A short burst of streamers, confetti and fireworks over the page (the "checkpoint done"
// screen). A canvas laid over everything that never takes a tap; it plays once per `id`
// on this device and not at all for people who ask for reduced motion.
import { useEffect, useRef } from 'react';

const COLOURS = ['#E2B04A', '#2F6B4F', '#7FC8A9', '#E0644F', '#5B8DEF', '#C77DDB', '#F2A65A']; // no white: it vanishes on the cream page

interface Streamer { x: number; y: number; vy: number; len: number; w: number; phase: number; spin: number; drift: number; colour: string }
interface Confetto { x: number; y: number; vx: number; vy: number; size: number; rot: number; vr: number; colour: string }
interface Rocket { x: number; y: number; vy: number; burstY: number; colour: string; at: number; done: boolean }
interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; colour: string }

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

const seenKey = (id: string) => `cluehunt.celebrated.${id}`;
/** Whether this celebration has already played on this device (this tab's session). */
function seen(id: string): boolean {
  try { return !!sessionStorage.getItem(seenKey(id)); } catch { return false; }
}
function markSeen(id: string, on: boolean) {
  try { if (on) sessionStorage.setItem(seenKey(id), '1'); else sessionStorage.removeItem(seenKey(id)); } catch { /* not kept */ }
}

/** `big`: the grand finish (more fireworks, for longer). */
export function Celebration({ id, big = false }: { id: string; big?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches || seen(id)) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    markSeen(id, true);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0, H = 0;
    const size = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    window.addEventListener('resize', size);

    const DURATION = big ? 6500 : 4200;
    const streamers: Streamer[] = Array.from({ length: big ? 34 : 22 }, () => ({
      x: rnd(0, W), y: rnd(-H * 0.6, -20), vy: rnd(1.6, 3.2), len: rnd(40, 90), w: rnd(4, 7),
      phase: rnd(0, Math.PI * 2), spin: rnd(0.05, 0.12), drift: rnd(-0.4, 0.4), colour: pick(COLOURS),
    }));
    const confetti: Confetto[] = Array.from({ length: big ? 140 : 90 }, () => ({
      x: rnd(0, W), y: rnd(-H * 0.5, -10), vx: rnd(-0.8, 0.8), vy: rnd(1.5, 3.5), size: rnd(5, 9),
      rot: rnd(0, Math.PI), vr: rnd(-0.2, 0.2), colour: pick(COLOURS),
    }));
    const rockets: Rocket[] = Array.from({ length: big ? 9 : 4 }, (_, i) => ({
      x: rnd(W * 0.15, W * 0.85), y: H + 10, vy: rnd(-10, -8), burstY: rnd(H * 0.12, H * 0.4),
      colour: pick(COLOURS), at: 150 + i * (big ? 520 : 600) + rnd(0, 200), done: false,
    }));
    const sparks: Spark[] = [];

    const burst = (r: Rocket) => {
      const n = big ? 70 : 54;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + rnd(-0.05, 0.05);
        const sp = rnd(2.2, 4.6);
        sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: rnd(55, 85), colour: Math.random() < 0.25 ? '#FFFFFF' : r.colour });
      }
    };

    const start = performance.now();
    let last = start;
    let frame = 0;
    const tick = (now: number) => {
      const t = now - start;
      const k = Math.min(3, (now - last) / 16.7); // frames' worth of motion since the last draw
      last = now;
      ctx.clearRect(0, 0, W, H);
      const fade = t > DURATION - 900 ? Math.max(0, (DURATION - t) / 900) : 1;
      ctx.globalAlpha = fade;

      // Fireworks: a rising trail, then a ring of sparks that falls and fades.
      for (const r of rockets) {
        if (r.done || t < r.at) continue;
        r.y += r.vy * k;
        ctx.fillStyle = r.colour;
        ctx.beginPath(); ctx.arc(r.x, r.y, 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,240,200,.5)';
        ctx.fillRect(r.x - 1, r.y + 3, 2, 14);
        if (r.y <= r.burstY) { r.done = true; burst(r); }
      }
      for (const s of sparks) {
        if (s.life > s.max) continue;
        s.life += k;
        s.vx *= Math.pow(0.97, k); s.vy = s.vy * Math.pow(0.97, k) + 0.06 * k;
        s.x += s.vx * k; s.y += s.vy * k;
        ctx.globalAlpha = fade * Math.max(0, 1 - s.life / s.max);
        ctx.fillStyle = s.colour;
        ctx.beginPath(); ctx.arc(s.x, s.y, 2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = fade;

      // Streamers: curling ribbons drawn as a wavy line.
      ctx.lineCap = 'round';
      for (const s of streamers) {
        s.y += s.vy * k; s.x += s.drift * k; s.phase += s.spin * k;
        ctx.strokeStyle = s.colour; ctx.lineWidth = s.w;
        ctx.beginPath();
        for (let j = 0; j <= 10; j++) {
          const yy = s.y - (s.len * j) / 10;
          const xx = s.x + Math.sin(s.phase + j * 0.7) * 8;
          if (j === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
        }
        ctx.stroke();
      }

      // Confetti: little paper squares that tumble (their width swings as they turn).
      for (const c of confetti) {
        c.x += c.vx * k; c.y += c.vy * k; c.rot += c.vr * k;
        ctx.save();
        ctx.translate(c.x, c.y); ctx.rotate(c.rot);
        ctx.fillStyle = c.colour;
        ctx.fillRect(-c.size / 2, (-c.size / 2) * Math.abs(Math.cos(c.rot * 2)), c.size, c.size * Math.abs(Math.cos(c.rot * 2)) + 1);
        ctx.restore();
      }

      if (t < DURATION) frame = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, W, H);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      // Stopped almost at once (React's double run in development, or a quick redirect): it didn't really play.
      if (performance.now() - start < 400) markSeen(id, false);
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', size);
    };
  }, [id, big]);
  return <canvas ref={ref} aria-hidden style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: 60 }} />;
}
