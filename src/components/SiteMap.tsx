// Venue site plan with stop pins: the uploaded picture, the sample's drawn plan, or a blank grid.
// Pins are in a 100 × 70 space laid over the plan.
import type { Hunt, Stop } from '../shared/types';

/** The plan to draw. Sample games saved before plans could be uploaded keep the drawn one. */
export function planOf(hunt: Hunt): string | undefined {
  return hunt.sitePlan ?? (hunt.venue === 'Sedgeford Hall Estate' ? 'builtin:sedgeford' : undefined);
}

export interface MapDot {
  key: string;
  x: number;
  y: number;
  color: string;
  label: string;
}

export function SiteMap({ plan, stops, labels, dots = [], selected, onPick, height = 240 }: { plan?: string; stops: Stop[]; labels: string[]; dots?: MapDot[]; selected?: string; onPick?: (x: number, y: number) => void; height?: number }) {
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
    <svg viewBox="0 0 100 70" role="img" aria-label="Venue site plan with stop pins" onClick={click} style={{ width: '100%', height, display: 'block', borderRadius: 10, background: '#EEF1EC', border: '1px dashed #BDB6A6', cursor: onPick ? 'crosshair' : 'default' }} preserveAspectRatio="xMidYMid meet">
      {plan && plan !== 'builtin:sedgeford' ? (
        <image href={plan} x="0" y="0" width="100" height="70" preserveAspectRatio="xMidYMid meet" />
      ) : !plan ? (
        <g>
          <path d={Array.from({ length: 9 }, (_, i) => `M${(i + 1) * 10} 0V70`).join('') + Array.from({ length: 6 }, (_, i) => `M0 ${(i + 1) * 10}H100`).join('')} stroke="#DCE2DA" strokeWidth=".3" />
          <text x="50" y="35" textAnchor="middle" fontSize="2.6" fill="#8A928B" fontFamily="Inter, sans-serif">No site plan yet: add one in the Builder’s Venue map</text>
        </g>
      ) : (
      <g fontFamily="Inter, sans-serif" fontSize="2.4" fill="#3E4842">
        {/* parkland & lake */}
        <path d="M66 30 Q80 26 97 34 L97 68 L60 68 Q58 50 66 30z" fill="#E1EAD9" />
        <ellipse cx="85" cy="54" rx="11" ry="7" fill="#CFE0E6" stroke="#B5CDD6" strokeWidth=".4" />
        <text x="79" y="64.5">Private lake</text>
        <text x="70" y="33">Parkland</text>
        {/* west wing */}
        <rect x="4" y="9" width="20" height="27" rx="1.5" fill="#DDE5DF" />
        <text x="5.5" y="12.5">West Wing</text>
        {/* main hall */}
        <rect x="26" y="9" width="36" height="28" rx="1.5" fill="#DDE5DF" />
        <text x="27.5" y="12.5">Main Hall</text>
        <rect x="53" y="36" width="10" height="8" rx="1" fill="#E6EEE7" stroke="#C9D6CC" strokeWidth=".4" />
        {/* pool house */}
        <rect x="4" y="42" width="16" height="12" rx="1" fill="#D9E3E6" />
        <text x="5.5" y="45.5">Pool house</text>
        {/* courtyard */}
        <rect x="24" y="41" width="20" height="13" rx="1" fill="#EDE6D6" />
        <text x="25.5" y="44.5">Courtyard</text>
        <circle cx="50" cy="58" r="4.5" fill="none" stroke="#B9895A" strokeWidth=".6" strokeDasharray="1 1" />
        <path d="M20 48 H24 M44 50 Q60 52 74 52" stroke="#C9C2B2" strokeWidth=".8" fill="none" strokeDasharray="1.5 1" />
      </g>
      )}
      {stops.map((s, i) => {
        const finale = s.type === 'Lockbox';
        const sel = s.id === selected;
        return (
          <g key={s.id} transform={`translate(${s.map.x} ${s.map.y})`}>
            <circle r={sel ? 3.2 : 2.6} fill={finale ? '#B5832A' : sel ? '#2F6B4F' : '#1F2A24'} stroke="#fff" strokeWidth=".5" />
            <text textAnchor="middle" dominantBaseline="central" fontSize="2.4" fontWeight="600" fill="#fff" fontFamily="Inter, sans-serif">{labels[i]}</text>
          </g>
        );
      })}
      {dots.map((d, i) => (
        <circle key={d.key} cx={d.x + 3.2 + (i % 3) * 1.6} cy={d.y - 2 + Math.floor(i / 3) * 1.6} r="1.2" fill={d.color} stroke="#fff" strokeWidth=".45">
          <title>{d.label}</title>
        </circle>
      ))}
    </svg>
  );
}
