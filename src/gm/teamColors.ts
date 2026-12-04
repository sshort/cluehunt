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
