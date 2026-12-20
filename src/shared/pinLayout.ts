// Tidying pins on a site plan: line several up, space them evenly, and snap a dragged pin to its
// neighbours. Pins live in the plan's 100 × 70 space (types.ts: Stop.map).

export interface PinAt { id: string; x: number; y: number }
export type AlignHow = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom';

export const PLAN_W = 100;
export const PLAN_H = 70;

/** A position kept on the plan, to a tenth of a unit (finer than anyone can see). */
const tidy = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)) * 10) / 10;

/** Line pins up: their left, centre or right (across), or top, middle or bottom (down). */
export function alignPins(pins: PinAt[], how: AlignHow): PinAt[] {
  if (pins.length < 2) return pins;
  const across = how === 'left' || how === 'centre' || how === 'right';
  const vals = pins.map((p) => (across ? p.x : p.y));
  const to = how === 'left' || how === 'top' ? Math.min(...vals)
    : how === 'right' || how === 'bottom' ? Math.max(...vals)
    : (Math.min(...vals) + Math.max(...vals)) / 2;
  return pins.map((p) => (across ? { ...p, x: tidy(to, PLAN_W) } : { ...p, y: tidy(to, PLAN_H) }));
}

/**
 * Space pins evenly across (x) or down (y): the two end pins stay where they are and the rest are
 * spread equally between them, in the order they're already in. Ties keep the given order.
 */
export function spacePins(pins: PinAt[], axis: 'x' | 'y'): PinAt[] {
  if (pins.length < 3) return pins;
  const order = pins.map((p, i) => ({ p, i })).sort((a, b) => a.p[axis] - b.p[axis] || a.i - b.i);
  const lo = order[0].p[axis];
  const step = (order[order.length - 1].p[axis] - lo) / (order.length - 1);
  const out = [...pins];
  order.forEach(({ i }, k) => { out[i] = { ...pins[i], [axis]: tidy(lo + step * k, axis === 'x' ? PLAN_W : PLAN_H) }; });
  return out;
}

/** Move pins by the same amount, stopping the group at the plan's edge so its shape keeps. */
export function nudgePins(pins: PinAt[], dx: number, dy: number): PinAt[] {
  if (!pins.length) return pins;
  const xs = pins.map((p) => p.x); const ys = pins.map((p) => p.y);
  const mx = Math.min(PLAN_W - Math.max(...xs), Math.max(-Math.min(...xs), dx));
  const my = Math.min(PLAN_H - Math.max(...ys), Math.max(-Math.min(...ys), dy));
  return pins.map((p) => ({ ...p, x: tidy(p.x + mx, PLAN_W), y: tidy(p.y + my, PLAN_H) }));
}

/** What a dragged pin snapped to: lines to draw, and the even gap it matched. */
export interface Snap {
  x: number;
  y: number;
  /** A vertical guide at this x (lined up with another pin across), from y1 to y2. */
  vx?: { x: number; y1: number; y2: number };
  /** A horizontal guide at this y, from x1 to x2. */
  hy?: { y: number; x1: number; x2: number };
  /** Gaps the same size as this pin's: [from, to] pairs along the guide, to mark as equal. */
  gaps?: { axis: 'x' | 'y'; at: number; spans: [number, number][] };
}

/** How close (plan units) a dragged pin must come to snap. */
export const SNAP = 1.2;

/**
 * Snap a pin being dragged to (x, y): to another pin's x or y when close, then, among the pins it now
 * lines up with, to the same gap as theirs (even spacing) when close to it.
 */
export function snapPin(x: number, y: number, others: { x: number; y: number }[], tol = SNAP): Snap {
  const near = (vals: number[], v: number) => {
    let best: number | undefined;
    for (const o of vals) if (Math.abs(o - v) <= tol && (best === undefined || Math.abs(o - v) < Math.abs(best - v))) best = o;
    return best;
  };
  const sx = near(others.map((o) => o.x), x);
  const sy = near(others.map((o) => o.y), y);
  const out: Snap = { x: sx ?? x, y: sy ?? y };
  // Even spacing along a line of pins this one is on: snap to a gap that line already has.
  const even = (axis: 'x' | 'y') => {
    const line = axis === 'y' ? sx : sy; // down a column (same x) or along a row (same y)
    if (line === undefined) return;
    const along = others.filter((o) => Math.abs((axis === 'y' ? o.x : o.y) - line) < 0.05).map((o) => o[axis]).sort((a, b) => a - b);
    if (along.length < 2) return;
    const gaps = along.slice(1).map((v, i) => v - along[i]).filter((g) => g > 0.5);
    const v = out[axis];
    let best: { at: number; gap: number } | undefined;
    for (const g of gaps) for (const at of [along[0] - g, along[along.length - 1] + g, ...along.flatMap((a) => [a - g, a + g])]) {
      if (Math.abs(at - v) <= tol && !along.some((a) => Math.abs(a - at) < 0.05) && (!best || Math.abs(at - v) < Math.abs(best.at - v))) best = { at, gap: g };
    }
    if (!best) return;
    out[axis] = Math.round(best.at * 10) / 10;
    const all = [...along, out[axis]].sort((a, b) => a - b);
    const spans = all.slice(1).map((b, i) => [all[i], b] as [number, number]).filter(([a, b]) => Math.abs(b - a - best!.gap) < 0.05);
    out.gaps = { axis, at: line, spans };
  };
  even('y');
  if (!out.gaps) even('x');
  if (sx !== undefined) { const ys = others.filter((o) => o.x === sx).map((o) => o.y).concat(out.y); out.vx = { x: sx, y1: Math.min(...ys), y2: Math.max(...ys) }; }
  if (sy !== undefined) { const xs = others.filter((o) => o.y === sy).map((o) => o.x).concat(out.x); out.hy = { y: sy, x1: Math.min(...xs), x2: Math.max(...xs) }; }
  return out;
}
