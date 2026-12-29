// An organisation's limits (server/limits.ts), set by site administrators. Null: no limit.
export interface Limits { people: number | null; games: number | null; bytes: number | null }
/** What it has now. `people` are its members, and those invited to join them; not guests. */
export interface Usage { people: number; games: number; bytes: number }

export const MB = 1_000_000;
/** What a new organisation starts with. */
export const NEW_ORG_LIMITS: Limits = { people: 30, games: 30, bytes: 500 * MB };
export const LIMIT_MAX = { people: 100_000, games: 100_000, bytes: 1_000_000 * MB };

export const sizeText = (b: number) => (b < 100_000 ? `${Math.round(b / 1000)} KB` : b < 1000 * MB ? `${+(b / MB).toFixed(1)} MB` : `${+(b / (1000 * MB)).toFixed(1)} GB`);

/** "12 of 30 people", with what's nearly full or full marked. */
export function usageLines(use: Usage, max: Limits): { text: string; full: boolean; near: boolean }[] {
  const line = (n: number, m: number | null, say: (n: number) => string, what: string) => ({
    text: `${say(n)}${m === null ? '' : ` of ${say(m)}`} ${what}`, full: m !== null && n >= m, near: m !== null && n >= m * 0.8,
  });
  return [
    line(use.people, max.people, String, (max.people ?? use.people) === 1 ? 'person' : 'people'),
    line(use.games, max.games, String, (max.games ?? use.games) === 1 ? 'game' : 'games'),
    line(use.bytes, max.bytes, sizeText, 'of pictures and PDFs'),
  ];
}
