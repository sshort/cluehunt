// Venue site plan with stop pins: the hunt's own plan picture (data, like
// everything about a venue), or a blank grid. Pins are in a 100 × 70 space
// laid over the plan.
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { PlanRoom, Stop } from '../shared/types';
import { onPlan } from '../shared/engine';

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
 */
export function SiteMap({ plan, fit = 'shape', stops, labels, dots = [], selected, onPick, onMovePin, onSelect, draggable, height = 240, pins = 'small', rooms = [], onRoom, marks = [] }: { marks?: { x: number; y: number; label: string; ghost?: boolean }[]; rooms?: PlanRoom[]; onRoom?: (i: number) => void; plan?: string; fit?: PlanFit; stops: Stop[]; labels: string[]; dots?: MapDot[]; selected?: string; onPick?: (x: number, y: number) => void; onMovePin?: (stopId: string, x: number, y: number) => void; onSelect?: (stopId: string) => void; draggable?: string[]; height?: number | string; pins?: PinSize }) {
  const hasPlan = showable(plan);
  const shaped = hasPlan && fit === 'shape';
  // Pins live in a 100 × 70 space; a shaped map is 100 × H, so heights scale by H / 70.
  const H = usePlanHeight(shaped ? plan : undefined);
  const sy = shaped ? H / 70 : 1;
  const ratio = fit === 'fill' && hasPlan ? 'xMidYMid slice' : 'xMidYMid meet';
  const clip = useId().replace(/[^a-zA-Z0-9]/g, '');
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; moved: boolean } | null>(null);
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
    if (!canDrag(s.id) && !onSelect) return;
    e.stopPropagation();
    if (!canDrag(s.id)) return;
    svgRef.current?.setPointerCapture(e.pointerId);
    setDrag({ id: s.id, x: s.map.x, y: s.map.y, moved: false });
  };
  const moveDrag = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = toPlan(e.clientX, e.clientY);
    if (p && (p.x !== drag.x || p.y !== drag.y)) setDrag({ ...drag, ...p, moved: true });
  };
  const endDrag = () => {
    if (!drag) return;
    if (drag.moved) onMovePin?.(drag.id, drag.x, drag.y);
    else onSelect?.(drag.id); // a click on the pin, not a drag
    skipClick.current = true;
    setDrag(null);
  };
  return (
    <svg ref={svgRef} viewBox={`0 0 100 ${shaped ? H : 70}`} role="img" aria-label="Venue site plan with checkpoint pins" onClick={click} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={() => setDrag(null)}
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
        const at = drag?.id === s.id ? drag : s.map;
        const ay = at.y * sy;
        const grab = canDrag(s.id);
        return (
          <g key={s.id} transform={`translate(${at.x} ${ay})`} style={{ cursor: grab ? (drag?.id === s.id ? 'grabbing' : 'grab') : onSelect ? 'pointer' : undefined, touchAction: grab ? 'none' : undefined }}
            onPointerDown={(e) => startDrag(e, s)} onClick={(e) => { if (!onSelect || grab) return; e.stopPropagation(); onSelect(s.id); }}>
            {(grab || onSelect) && <circle r="3.5" fill="transparent" />}
            <circle r={r} fill={finale ? '#B5832A' : sel ? '#2F6B4F' : '#1F2A24'} stroke="#fff" strokeWidth={r * 0.19} />
            <text textAnchor="middle" dominantBaseline="central" fontSize={r * 0.95} fontWeight="600" fill="#fff" fontFamily="Inter, sans-serif">{labels[i]}</text>
          </g>
        );
      })}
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
