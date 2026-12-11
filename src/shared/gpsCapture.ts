// Taking a checkpoint's location on site: listen to the phone's GPS for a while, watching the accuracy
// settle, then save the average of the best readings. Reported accuracy is the best single reading's,
// never better: averaging helps, but phones' errors aren't independent enough to claim more.

export interface Reading { lat: number; lng: number; acc: number }

/** The location from a run of readings: the ones within 1.5× the best accuracy, weighted by 1/acc². */
export function settle(readings: Reading[]): Reading | null {
  const good = readings.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng) && r.acc > 0);
  if (!good.length) return null;
  const best = Math.min(...good.map((r) => r.acc));
  const use = good.filter((r) => r.acc <= best * 1.5);
  let w = 0, lat = 0, lng = 0;
  for (const r of use) { const k = 1 / r.acc ** 2; w += k; lat += r.lat * k; lng += r.lng * k; }
  return { lat: +(lat / w).toFixed(6), lng: +(lng / w).toFixed(6), acc: Math.round(best * 10) / 10 };
}

export type Quality = 'great' | 'good' | 'rough' | 'vague';

/** How usable an accuracy is: for hot or cold it must sit well inside the target circle. */
export function quality(acc: number, hotColdRadiusM?: number): Quality {
  if (acc > 100) return 'vague';
  if (acc <= 5) return 'great';
  return acc <= Math.max(8, (hotColdRadiusM ?? 30) / 2) ? 'good' : 'rough';
}

export const QUALITY_TEXT: Record<Quality, string> = {
  great: 'Excellent',
  good: 'Good',
  rough: 'Rough: fine for planning, too loose for hot or cold',
  vague: 'Too vague to save: move into the open',
};
