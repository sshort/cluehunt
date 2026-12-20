// Venue site plan with stop pins: the hunt's own plan picture (data, like
// everything about a venue), or a blank grid. Pins are in a 100 × 70 space
// laid over the plan.
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { PlanRoom, Stop } from '../shared/types';
import { onPlan } from '../shared/engine';
import { nudgePins, snapPin, type PinAt, type Snap } from '../shared/pinLayout';

/** A plan picture this map can show (an upload, a web address or a data URL). */
const showable = (plan?: string): plan is string => !!plan && /^(https:|data:image\/|\/api\/media\/)/.test(plan);

/**
 * How a plan picture fills the map: `shape` (default) gives the map the picture's own shape, so there
 * are no borders and nothing is cut off; `fill` crops the picture's edges to fill the map's frame;
 * `fit` shows the whole picture inside the frame, with borders where the shapes differ.
 */
export type PlanFit = 'shape' | 'fill' | 'fit';

/** How big the checkpoint pins are drawn; `off` hides them. */
export type PinSize = 'xsmall' | 'small' | 'medium' | 'large' | 'off';
export const PIN_SIZES: [PinSize, string][] = [['xsmall', 'X-small'], ['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['off', 'Off']];
/** A pin's radius in the 100 × 70 space (its number and outline scale with it). */
const PIN_R: Record<Exclude<PinSize, 'off'>, number> = { xsmall: 0.9, small: 1.2, medium: 1.6, large: 2.1 };

/**
 * Each screen keeps its own pin size, on this device only: a view preference, not part of the hunt,
 * so the Builder's choice never changes the Games Master's map (or another organiser's screen).
 */
export type PinView = 'builder' | 'gm';
const pinKey = (view: PinView) => `cluehunt.mapPins.${view}`;
const pinListeners = new Set<() => void>();
function readPins(view: PinView): PinSize {
  try {
    const v = localStorage.getItem(pinKey(view));
    if (PIN_SIZES.some(([k]) => k === v)) return v as PinSize;
  } catch { /* storage blocked: the default */ }
  return 'small';
}
export function usePinSize(view: PinView): [PinSize, (v: PinSize) => void] {
  const size = useSyncExternalStore((cb) => { pinListeners.add(cb); return () => { pinListeners.delete(cb); }; }, () => readPins(view));
  const set = (v: PinSize) => {
    try { localStorage.setItem(pinKey(view), v); } catch { /* not kept */ }
    pinListeners.forEach((cb) => cb());
  };
  return [size, set];
}

/** A small "Checkpoint dots" chooser for one screen's maps. */
export function PinSizePicker({ view }: { view: PinView }) {
  const [size, setSize] = usePinSize(view);
  return (
    <label className="row small" style={{ gap: 6 }} title="Only on this screen and this device">
      <span style={{ fontWeight: 600 }}>Checkpoint dots</span>
      <select className="fld sm" style={{ width: 'auto' }} value={size} onChange={(e) => setSize(e.target.value as PinSize)}>
        {PIN_SIZES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
      </select>
    </label>
  );
}

const aspects = new Map<string, number>();
/** A picture's height for a width of 100 (70 until it has loaded, or without a picture). */
function usePlanHeight(plan: string | undefined): number {
  const [h, setH] = useState(() => (plan && aspects.get(plan)) || 70);
  useEffect(() => {
    if (!plan) return setH(70);
    const known = aspects.get(plan);
    if (known) return setH(known);
    let live = true;
    const img = new Image();
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) return;
      const v = Math.min(300, Math.max(20, (100 * img.naturalHeight) / img.naturalWidth));
      aspects.set(plan, v);
      if (live) setH(v);
    };
    img.src = plan;
    return () => { live = false; };
  }, [plan]);
  return h;
}

export interface MapDot {
  key: string;
  x: number;
  y: number;
  color: string;
  label: string;
  flagged?: boolean;
  icon?: string; // a playing piece (emoji) drawn in the team's colour
  image?: string; // the team's logo, drawn in place of the piece
  floor?: string; // the plan it's on (FloorPlan shows each floor's own)
}

/**
 * `onPick`: a click on the plan (moves the selected pin). `onMovePin`: a pin dragged to a new place,
 * saved once on release; `draggable` limits which pins can be dragged (default: all). `onSelect`: a pin clicked.
 * Tidying (the Builder's plan): `picked` pins are ringed; Shift- or Ctrl-click a pin, or Shift-drag a box,
 * calls `onPickPins` to add or take pins off; dragging a picked pin moves them all, and the arrow keys
 * nudge them (or the selected pin), through `onMoveMany`. A lone pin dragged snaps to the others'
 * lines and even gaps, with guides (hold Alt not to).
 */
export function SiteMap({ plan, fit = 'shape', stops, labels, dots = [], selected, onPick, onMovePin, onSelect, draggable, height = 240, pins = 'small', rooms = [], onRoom, marks = [], picked = [], onPickPins, onMoveMany }: { picked?: string[]; onPickPins?: (ids: string[], mode: 'toggle' | 'add') => void; onMoveMany?: (moves: PinAt[]) => void; marks?: { x: number; y: number; label: string; ghost?: boolean }[]; rooms?: PlanRoom[]; onRoom?: (i: number) => void; plan?: string; fit?: PlanFit; stops: Stop[]; labels: string[]; dots?: MapDot[]; selected?: string; onPick?: (x: number, y: number) => void; onMovePin?: (stopId: string, x: number, y: number) => void; onSelect?: (stopId: string) => void; draggable?: string[]; height?: number | string; pins?: PinSize }) {
  const hasPlan = showable(plan);
  const shaped = hasPlan && fit === 'shape';
  // Pins live in a 100 × 70 space; a shaped map is 100 × H, so heights scale by H / 70.
  const H = usePlanHeight(shaped ? plan : undefined);
  const sy = shaped ? H / 70 : 1;
  const ratio = fit === 'fill' && hasPlan ? 'xMidYMid slice' : 'xMidYMid meet';
  const clip = useId().replace(/[^a-zA-Z0-9]/g, '');
  const svgRef = useRef<SVGSVGElement>(null);
  // A pin being dragged: where it is now; with a group (picked pins), how far they've all moved; and the snap guides.
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; moved: boolean; group?: { x0: number; y0: number; dx: number; dy: number }; snap?: Snap } | null>(null);
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const placed = stops.filter((s) => onPlan(s));
  const pinAt = (s: Stop): PinAt => ({ id: s.id, x: s.map.x, y: s.map.y });
  /** The picked pins moved by the group drag so far, kept on the plan. */
  const groupMoved = (d: NonNullable<typeof drag>) => nudgePins(placed.filter((s) => picked.includes(s.id)).map(pinAt), d.group!.dx, d.group!.dy);
  const skipClick = useRef(false); // the click that ends a drag mustn't also move the selected pin
  /** A screen point on the plan, in its 100 × 70 space (half-unit steps). */
  const toPlan = (clientX: number, clientY: number) => {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    const clamp = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v * 2) / 2));
    return { x: clamp(p.x, 100), y: clamp(p.y / sy, 70) };
  };
  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    if (!onPick) return;
    const p = toPlan(e.clientX, e.clientY);
    if (p) onPick(p.x, p.y);
  };
  const canDrag = (id: string) => !!onMovePin && (!draggable || draggable.includes(id));
  const startDrag = (e: React.PointerEvent, s: Stop) => {
    if (!canDrag(s.id) && !onSelect && !onPickPins) return;
    e.stopPropagation();
    if (onPickPins && (e.shiftKey || e.ctrlKey || e.metaKey)) { onPickPins([s.id], 'toggle'); skipClick.current = true; return; } // add it to the picked pins, or take it off
    if (!canDrag(s.id)) return;
    svgRef.current?.setPointerCapture(e.pointerId);
    const p = toPlan(e.clientX, e.clientY);
    const group = onMoveMany && picked.length > 1 && picked.includes(s.id) && p ? { x0: p.x, y0: p.y, dx: 0, dy: 0 } : undefined;
    setDrag({ id: s.id, x: s.map.x, y: s.map.y, moved: false, ...(group ? { group } : {}) });
  };
  // Shift-drag on the plan: a box that picks the pins inside it.
  const startBox = (e: React.PointerEvent) => {
    if (!onPickPins || !e.shiftKey || drag) return;
    const p = toPlan(e.clientX, e.clientY);
    if (!p) return;
    svgRef.current?.setPointerCapture(e.pointerId);
    setBox({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  };
  const moveDrag = (e: React.PointerEvent) => {
    const p = toPlan(e.clientX, e.clientY);
    if (!p) return;
    if (box) return setBox({ ...box, x1: p.x, y1: p.y });
    if (!drag) return;
    if (drag.group) {
      const dx = p.x - drag.group.x0; const dy = p.y - drag.group.y0;
      if (dx !== drag.group.dx || dy !== drag.group.dy) setDrag({ ...drag, moved: true, group: { ...drag.group, dx, dy } });
      return;
    }
    if (p.x === drag.x && p.y === drag.y && drag.moved) return;
    // Snap to the other pins' lines and gaps (Alt held: no snapping).
    const snap = onMoveMany && !e.altKey ? snapPin(p.x, p.y, placed.filter((o) => o.id !== drag.id).map((o) => o.map)) : undefined;
    setDrag({ ...drag, x: snap?.x ?? p.x, y: snap?.y ?? p.y, moved: true, snap });
  };
  const endDrag = () => {
    if (box) {
      const [x1, x2] = [Math.min(box.x0, box.x1), Math.max(box.x0, box.x1)]; const [y1, y2] = [Math.min(box.y0, box.y1), Math.max(box.y0, box.y1)];
      const inside = placed.filter((s) => s.map.x >= x1 && s.map.x <= x2 && s.map.y >= y1 && s.map.y <= y2).map((s) => s.id);
      if (inside.length) onPickPins?.(inside, 'add');
      skipClick.current = true;
      setBox(null);
      return;
    }
    if (!drag) return;
    if (drag.group) { if (drag.moved) onMoveMany?.(groupMoved(drag)); else onSelect?.(drag.id); }
    else if (drag.moved) onMovePin?.(drag.id, drag.x, drag.y);
    else onSelect?.(drag.id); // a click on the pin, not a drag
    skipClick.current = true;
    setDrag(null);
  };
  // Arrow keys nudge the picked pins, or the selected one: half a unit, or 5 with Shift.
  const key = (e: React.KeyboardEvent) => {
    const dir: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = dir[e.key];
    if (!d || !onMoveMany) return;
    const ids = picked.length ? picked : selected ? [selected] : [];
    const these = placed.filter((s) => ids.includes(s.id)).map(pinAt);
    if (!these.length) return;
    e.preventDefault();
    const step = e.shiftKey ? 5 : 0.5;
    onMoveMany(nudgePins(these, d[0] * step, d[1] * step));
  };
  const groupAt = drag?.group ? new Map(groupMoved(drag).map((p) => [p.id, p])) : null;
  const snap = drag?.snap;
  const guide = { stroke: '#C2185B', strokeWidth: 0.25, pointerEvents: 'none' as const };
  return (
    <svg ref={svgRef} viewBox={`0 0 100 ${shaped ? H : 70}`} role="img" aria-label="Venue site plan with checkpoint pins" onClick={click} onPointerDown={startBox} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={() => { setDrag(null); setBox(null); }}
      tabIndex={onMoveMany ? 0 : undefined} onKeyDown={onMoveMany ? key : undefined}
      style={{
        display: 'block', borderRadius: 10, cursor: drag ? 'grabbing' : onPick ? 'crosshair' : 'default',
        ...(shaped
          // The picture's shape, as big as the width allows without passing the height asked for.
          ? { width: '100%', height: 'auto', aspectRatio: `100 / ${H}`, maxHeight: height, maxWidth: typeof height === 'number' ? (height * 100) / H : undefined, margin: '0 auto', border: '1px solid #D9D3C4', background: '#fff' }
          : { width: '100%', height, background: '#EEF1EC', border: hasPlan ? '1px solid #D9D3C4' : '1px dashed #BDB6A6' }),
      }}
      preserveAspectRatio={ratio}>
      {hasPlan ? (
        <image href={plan} x="0" y="0" width="100" height={shaped ? H : 70} preserveAspectRatio={ratio} />
      ) : (
        <g>
          <path d={Array.from({ length: 9 }, (_, i) => `M${(i + 1) * 10} 0V70`).join('') + Array.from({ length: 6 }, (_, i) => `M0 ${(i + 1) * 10}H100`).join('')} stroke="#DCE2DA" strokeWidth=".3" />
          <text x="50" y="35" textAnchor="middle" fontSize="2.6" fill="#8A928B" fontFamily="Inter, sans-serif">No site plan yet: add one in the Builder’s Venue map</text>
        </g>
      )}
      {rooms.map((r, i) => {
        const w = Math.max(5, r.name.length * 0.8 + 1.6);
        return (
          <g key={`room-${i}`} transform={`translate(${r.x} ${r.y * sy})`} style={{ cursor: onRoom ? 'pointer' : undefined }}
            onClick={(e) => { if (!onRoom) return; e.stopPropagation(); onRoom(i); }}>
            <title>{r.name}{onRoom ? ': click to rename or remove' : ''}</title>
            <rect x={-w / 2} y="-1.2" width={w} height="2.4" rx="1.2" fill="#fff" fillOpacity=".85" stroke="#B5832A" strokeWidth=".2" strokeDasharray=".6 .4" />
            <text textAnchor="middle" dominantBaseline="central" fontSize="1.35" fill="#6b5320" fontFamily="Inter, sans-serif">{r.name}</text>
          </g>
        );
      })}
      {marks.map((k, i) => (
        <g key={`mark-${i}`} transform={`translate(${k.x} ${k.y * sy})`} pointerEvents="none">
          <circle r="1.7" fill={k.ghost ? '#fff' : '#B3261E'} stroke={k.ghost ? '#B3261E' : '#fff'} strokeWidth=".35" strokeDasharray={k.ghost ? '.5 .4' : undefined} />
          <text textAnchor="middle" dominantBaseline="central" fontSize="1.6" fontWeight="700" fill={k.ghost ? '#B3261E' : '#fff'} fontFamily="Inter, sans-serif">{k.label}</text>
        </g>
      ))}
      {pins !== 'off' && stops.map((s, i) => {
        if (!onPlan(s) && drag?.id !== s.id) return null; // not on the plan yet (or outside it): in the tray
        const r = PIN_R[pins] * (s.id === selected ? 1.25 : 1);
        const finale = s.type === 'Lockbox';
        const sel = s.id === selected;
        const at = groupAt?.get(s.id) ?? (drag?.id === s.id ? drag : s.map);
        const ring = picked.includes(s.id);
        const ay = at.y * sy;
        const grab = canDrag(s.id);
        return (
          <g key={s.id} transform={`translate(${at.x} ${ay})`} style={{ cursor: grab ? (drag?.id === s.id ? 'grabbing' : 'grab') : onSelect ? 'pointer' : undefined, touchAction: grab ? 'none' : undefined }}
            onPointerDown={(e) => startDrag(e, s)} onClick={(e) => { if (!onSelect || grab) return; e.stopPropagation(); onSelect(s.id); }}>
            {(grab || onSelect) && <circle r="3.5" fill="transparent" />}
            {ring && <circle r={r + 0.9} fill="none" stroke="#C2185B" strokeWidth=".35" strokeDasharray=".8 .5" />}
            <circle r={r} fill={finale ? '#B5832A' : sel ? '#2F6B4F' : '#1F2A24'} stroke="#fff" strokeWidth={r * 0.19} />
            <text textAnchor="middle" dominantBaseline="central" fontSize={r * 0.95} fontWeight="600" fill="#fff" fontFamily="Inter, sans-serif">{labels[i]}</text>
          </g>
        );
      })}
      {snap?.vx && <line x1={snap.vx.x} x2={snap.vx.x} y1={snap.vx.y1 * sy} y2={snap.vx.y2 * sy} {...guide} strokeDasharray=".8 .6" />}
      {snap?.hy && <line y1={snap.hy.y * sy} y2={snap.hy.y * sy} x1={snap.hy.x1} x2={snap.hy.x2} {...guide} strokeDasharray=".8 .6" />}
      {snap?.gaps?.spans.map(([a, b], i) => {
        // Equal gaps: a bracket beside each, so it shows the new pin matches the line's spacing.
        const v = snap.gaps!.axis === 'y';
        const off = 3;
        return v
          ? <g key={`gap-${i}`} {...guide} strokeWidth=".3"><line x1={snap.gaps!.at + off} x2={snap.gaps!.at + off} y1={a * sy + 1.2} y2={b * sy - 1.2} /><line x1={snap.gaps!.at + off - 0.6} x2={snap.gaps!.at + off + 0.6} y1={((a + b) / 2) * sy - 0.3} y2={((a + b) / 2) * sy - 0.3} /><line x1={snap.gaps!.at + off - 0.6} x2={snap.gaps!.at + off + 0.6} y1={((a + b) / 2) * sy + 0.3} y2={((a + b) / 2) * sy + 0.3} /></g>
          : <g key={`gap-${i}`} {...guide} strokeWidth=".3"><line y1={(snap.gaps!.at + off) * sy} y2={(snap.gaps!.at + off) * sy} x1={a + 1.2} x2={b - 1.2} /><line y1={(snap.gaps!.at + off) * sy - 0.6} y2={(snap.gaps!.at + off) * sy + 0.6} x1={(a + b) / 2 - 0.3} x2={(a + b) / 2 - 0.3} /><line y1={(snap.gaps!.at + off) * sy - 0.6} y2={(snap.gaps!.at + off) * sy + 0.6} x1={(a + b) / 2 + 0.3} x2={(a + b) / 2 + 0.3} /></g>;
      })}
      {box && <rect x={Math.min(box.x0, box.x1)} y={Math.min(box.y0, box.y1) * sy} width={Math.abs(box.x1 - box.x0)} height={Math.abs(box.y1 - box.y0) * sy} fill="#C2185B" fillOpacity=".06" stroke="#C2185B" strokeWidth=".25" strokeDasharray=".8 .5" pointerEvents="none" />}
      {dots.map((d, i) => {
        const nearby = dots.slice(0, i).filter((other) => other.x === d.x && other.y === d.y).length;
        const piece = d.icon || d.image;
        const gap = piece ? 4.6 : 1.6;
        const x = d.x + (piece ? 4.4 : 3.2) + (nearby % 3) * gap;
        const y = d.y * sy - 2 + Math.floor(nearby / 3) * gap;
        return <g key={d.key}>
          <title>{d.label}{d.flagged ? ' · needs attention' : ''}</title>
          {piece ? (
            <>
              <circle cx={x} cy={y} r="2.2" fill="#fff" stroke={d.flagged ? 'var(--error, #B3261E)' : d.color} strokeWidth={d.flagged ? 0.7 : 0.5} />
              {d.image ? <>
                <clipPath id={`dot-${clip}-${i}`}><circle cx={x} cy={y} r="1.95" /></clipPath>
                <image href={d.image} x={x - 1.95} y={y - 1.95} width="3.9" height="3.9" preserveAspectRatio="xMidYMid slice" clipPath={`url(#dot-${clip}-${i})`} />
              </> : <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize="2.6">{d.icon}</text>}
            </>
          ) : <circle cx={x} cy={y} r="1.5" fill={d.color} />}
        </g>;
      })}
    </svg>
  );
}
