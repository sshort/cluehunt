// The radar's scope (play/Radar.tsx): you at the centre, rings to scale, the checkpoint
// as a blip with its GPS uncertainty, heading-up with a compass and north-up without.
import { bandFor, compassPoint, fmtDistance, radarScale } from '../shared/hotcold';

/** A radar reading: metres, degrees from north (null if unknown), GPS accuracy, when. */
export interface Reading { dist: number; bearing: number | null; acc: number | null; t: number }

/** The scope: you at the centre, rings to scale, the checkpoint as a blip and an arrow to it. */
/** `spreadDeg`: how far either side of the arrow the checkpoint may really be (180: any direction). */
export function RadarScope({ reading, heading, measuring, radiusM, spreadDeg = 0 }: { reading: Reading | null; heading: number | null; measuring: boolean; radiusM: number; spreadDeg?: number }) {
  const R = 130;
  const scale = radarScale(reading?.dist ?? 100);
  const up = heading ?? 0; // heading-up with a compass, else north-up
  const rot = reading?.bearing != null ? reading.bearing - up : null;
  const r = reading ? Math.min(R, (reading.dist / scale) * R) : 0;
  const rad = rot === null ? 0 : (rot * Math.PI) / 180;
  const bx = 150 + r * Math.sin(rad), by = 150 - r * Math.cos(rad);
  const accR = reading?.acc ? Math.min(R, (reading.acc / scale) * R) : 0;
  const hot = reading ? bandFor(reading.dist, radiusM) : null;
  const blip = hot === 'In the area' || hot === 'Hot' ? '#FF6A3D' : hot === 'Warm' ? '#F2C14E' : '#7FD1AE';
  const label = (m: number) => fmtDistance(m).replace('under 10 m', '10 m');
  return (
    <section style={{ background: '#16201B', borderRadius: 24, padding: 10 }}>
      <svg role="img" aria-label={reading ? `Radar: checkpoint ${fmtDistance(reading.dist)} away${reading.bearing != null ? `, ${compassPoint(reading.bearing)}` : ''}` : 'Radar, no reading yet'} viewBox="0 0 300 300" width="100%" style={{ display: 'block' }}>
        <defs>
          <radialGradient id="radar-glow"><stop offset="0" stopColor="#1F3A2C" /><stop offset="1" stopColor="#16201B" /></radialGradient>
          <linearGradient id="radar-sweep" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#7FD1AE" stopOpacity="0" /><stop offset="1" stopColor="#7FD1AE" stopOpacity=".35" /></linearGradient>
        </defs>
        <circle cx="150" cy="150" r={R} fill="url(#radar-glow)" stroke="#3E6B55" strokeWidth="1.5" />
        {[0.25, 0.5, 0.75].map((f) => <circle key={f} cx="150" cy="150" r={R * f} fill="none" stroke="#2C4A3B" strokeWidth="1" />)}
        <line x1="150" y1={150 - R} x2="150" y2={150 + R} stroke="#2C4A3B" />
        <line x1={150 - R} y1="150" x2={150 + R} y2="150" stroke="#2C4A3B" />
        <g fontSize="10" fontFamily="Inter" fill="#6FA38A">
          <text x={150 + R * 0.5 * 0.707 + 3} y={150 + R * 0.5 * 0.707 + 10}>{label(scale / 2)}</text>
          <text x={150 + R * 0.707 + 3} y={150 + R * 0.707 + 10}>{label(scale)}</text>
        </g>
        {/* North, just outside the ring, kept upright as the phone turns */}
        <text x={150 + (R + 10) * Math.sin((-up * Math.PI) / 180)} y={150 - (R + 10) * Math.cos((-up * Math.PI) / 180) + 4.5} textAnchor="middle" fontSize="13" fontWeight="700" fill="#E9C46A">N</text>
        {(measuring || !reading) && (
          <g style={{ transformOrigin: '150px 150px', animation: 'radar-sweep 2.4s linear infinite' }}>
            <path d={`M150 150 L150 ${150 - R} A${R} ${R} 0 0 1 ${150 + R * Math.sin(Math.PI / 5)} ${150 - R * Math.cos(Math.PI / 5)} Z`} fill="url(#radar-sweep)" />
          </g>
        )}
        {reading && accR > 2 && rot !== null && <circle cx={bx} cy={by} r={accR} fill={blip} fillOpacity=".12" stroke={blip} strokeOpacity=".35" strokeDasharray="3 3" />}
        {reading && rot !== null && spreadDeg >= 2 && <path d={wedge(150, 150, R, rot, spreadDeg)} fill={blip} fillOpacity=".16" stroke={blip} strokeOpacity=".4" strokeWidth="1" />}
        {reading && rot !== null && (
          <>
            <line x1="150" y1="150" x2={bx} y2={by} stroke={blip} strokeWidth="2.5" strokeLinecap="round" strokeDasharray="2 6" />
            <circle cx={bx} cy={by} r="9" fill={blip} style={{ animation: 'blink 1.2s ease-in-out infinite' }} />
          </>
        )}
        {reading && rot === null && <circle cx="150" cy="150" r={Math.max(6, r)} fill="none" stroke={blip} strokeWidth="2" />}
        {/* You: an arrow pointing the way the phone faces (up) */}
        <path d="M150 138 L159 160 L150 155 L141 160 Z" fill="#F3EBD8" />
      </svg>
    </section>
  );
}

/** A pie slice from the centre, `half` degrees either side of `dir` (clockwise from up); a full disc from 180. */
function wedge(cx: number, cy: number, r: number, dir: number, half: number): string {
  if (half >= 179) return `M${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx + r} ${cy} A${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
  const pt = (deg: number) => { const a = (deg * Math.PI) / 180; return `${(cx + r * Math.sin(a)).toFixed(1)} ${(cy - r * Math.cos(a)).toFixed(1)}`; };
  return `M${cx} ${cy} L${pt(dir - half)} A${r} ${r} 0 ${half > 90 ? 1 : 0} 1 ${pt(dir + half)} Z`;
}
