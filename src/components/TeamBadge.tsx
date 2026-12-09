// A team's mark in a line of text: its logo where it has one, else its symbol. Nothing without either.
import type { TeamMark } from '../shared/types';

export function TeamBadge({ mark, size = 20, ring }: { mark: TeamMark; size?: number; ring?: string }) {
  if (!mark.logo && !mark.symbol) return null;
  const box = { width: size, height: size, borderRadius: size / 2, flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', verticalAlign: 'middle', overflow: 'hidden', ...(ring ? { border: `2px solid ${ring}`, background: '#fff' } : {}) } as const;
  return mark.logo
    ? <span aria-hidden style={box}><img src={mark.logo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></span>
    : <span aria-hidden style={{ ...box, fontSize: Math.round(size * (ring ? 0.58 : 0.8)), lineHeight: 1 }}>{mark.symbol}</span>;
}
