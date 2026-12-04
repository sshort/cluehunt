// Venue site plan with stop pins: the hunt's own plan picture (data, like
// everything about a venue), or a blank grid. Pins are in a 100 × 70 space
// laid over the plan.
import type { Stop } from '../shared/types';

/** A plan picture this map can show (an upload, a web address or a data URL). */
const showable = (plan?: string): plan is string => !!plan && /^(https:|data:image\/|\/api\/media\/)/.test(plan);

export interface MapDot {
  key: string;
  x: number;
  y: number;
  color: string;
  label: string;
  flagged?: boolean;
  icon?: string; // a playing piece (emoji) drawn in the team's colour
}

export function SiteMap({ plan, stops, labels, dots = [], selected, onPick, height = 240, compactStops = false }: { plan?: string; stops: Stop[]; labels: string[]; dots?: MapDot[]; selected?: string; onPick?: (x: number, y: number) => void; height?: number | string; compactStops?: boolean }) {
  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onPick) return;
    const svg = e.currentTarget;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const clamp = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v)));
    onPick(clamp(p.x, 100), clamp(p.y, 70));
  };
  return (
    <svg viewBox="0 0 100 70" role="img" aria-label="Venue site plan with checkpoint pins" onClick={click} style={{ width: '100%', height, display: 'block', borderRadius: 10, background: '#EEF1EC', border: '1px dashed #BDB6A6', cursor: onPick ? 'crosshair' : 'default' }} preserveAspectRatio="xMidYMid meet">
      {showable(plan) ? (
        <image href={plan} x="0" y="0" width="100" height="70" preserveAspectRatio="xMidYMid meet" />
      ) : (
        <g>
          <path d={Array.from({ length: 9 }, (_, i) => `M${(i + 1) * 10} 0V70`).join('') + Array.from({ length: 6 }, (_, i) => `M0 ${(i + 1) * 10}H100`).join('')} stroke="#DCE2DA" strokeWidth=".3" />
          <text x="50" y="35" textAnchor="middle" fontSize="2.6" fill="#8A928B" fontFamily="Inter, sans-serif">No site plan yet: add one in the Builder’s Venue map</text>
        </g>
      )}
      {stops.map((s, i) => {
        const finale = s.type === 'Lockbox';
        const sel = s.id === selected;
        return (
          <g key={s.id} transform={`translate(${s.map.x} ${s.map.y})`}>
            <circle r={compactStops ? (sel ? 2.5 : 2) : (sel ? 3.2 : 2.6)} fill={finale ? '#B5832A' : sel ? '#2F6B4F' : '#1F2A24'} stroke="#fff" strokeWidth={compactStops ? '.35' : '.5'} />
            <text textAnchor="middle" dominantBaseline="central" fontSize={compactStops ? '1.8' : '2.4'} fontWeight="600" fill="#fff" fontFamily="Inter, sans-serif">{labels[i]}</text>
          </g>
        );
      })}
      {dots.map((d, i) => {
        const nearby = dots.slice(0, i).filter((other) => other.x === d.x && other.y === d.y).length;
        const gap = d.icon ? 4.6 : 1.6;
        const x = d.x + (d.icon ? 4.4 : 3.2) + (nearby % 3) * gap;
        const y = d.y - 2 + Math.floor(nearby / 3) * gap;
        return <g key={d.key}>
          <title>{d.label}{d.flagged ? ' · needs attention' : ''}</title>
          {d.icon ? (
            <>
              <circle cx={x} cy={y} r="2.2" fill="#fff" stroke={d.flagged ? 'var(--error, #B3261E)' : d.color} strokeWidth={d.flagged ? 0.7 : 0.5} />
              <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize="2.6">{d.icon}</text>
            </>
          ) : <circle cx={x} cy={y} r="1.5" fill={d.color} />}
        </g>;
      })}
    </svg>
  );
}
