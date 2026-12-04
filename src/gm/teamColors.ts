// Distinct, high-contrast colours for the GM map. Assign in ID order so the
// map and both leaderboard layouts agree regardless of display order.
const COLORS = [
  '#2463A6', '#A33F35', '#6B4AA5', '#A35E16',
  '#16766F', '#A43D77', '#687719', '#765034',
  '#28768C', '#883E9B', '#B04E57', '#42723A',
  '#525CAB', '#9A6729', '#387E68', '#865F91',
];

function hash(id: string) {
  let value = 2166136261;
  for (const char of id) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return value >>> 0;
}

export function teamColors(ids: string[]): Map<string, string> {
  const assigned = new Map<string, string>();
  const used = new Set<number>();
  for (const id of [...new Set(ids)].sort()) {
    let slot = hash(id) % COLORS.length;
    if (used.size < COLORS.length) {
      while (used.has(slot)) slot = (slot + 1) % COLORS.length;
      used.add(slot);
    }
    assigned.set(id, COLORS[slot]);
  }
  return assigned;
}

/** Playing pieces for the map, one per team, like a board game's tokens. */
export const TEAM_PIECES = ['🎩', '👢', '🚗', '🐕', '🚢', '🐈', '🦆', '🦖', '🚂', '🎸', '🧸', '🦉', '🐢', '🚀', '🎈', '🦊'];

/**
 * Each team's piece: the one the Games Master chose, else a free one picked in ID
 * order (like the colours), so pieces stay distinct while there are enough.
 */
export function teamPieces(teams: { id: string; icon?: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  const taken = new Set(teams.map((t) => t.icon).filter((x): x is string => !!x));
  for (const t of teams) if (t.icon) out.set(t.id, t.icon);
  for (const t of [...teams].filter((x) => !x.icon).sort((a, b) => a.id.localeCompare(b.id))) {
    const start = hash(t.id) % TEAM_PIECES.length;
    let piece = TEAM_PIECES[start];
    for (let k = 0; k < TEAM_PIECES.length; k++) {
      const p = TEAM_PIECES[(start + k) % TEAM_PIECES.length];
      if (!taken.has(p)) {
        piece = p;
        break;
      }
    }
    taken.add(piece);
    out.set(t.id, piece);
  }
  return out;
}
