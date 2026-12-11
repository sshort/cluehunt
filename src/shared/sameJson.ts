// Whether two values hold the same data, whatever order their objects' keys are in. The hunt server
// keeps hunts as Postgres jsonb, which stores object keys in its own order, so a published version
// comes back with its keys reordered: compared as JSON text, it never matched the draft it came
// from, and the Builder said "unpublished changes" right after publishing.

/** JSON text with every object's keys sorted (undefined values left out, as JSON.stringify does). */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]]))
    : v));
}

export function sameJson(a: unknown, b: unknown): boolean {
  return stableJson(a) === stableJson(b);
}
