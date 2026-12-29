// The young people setting (organisations phase 5h). Adults are the people with an organiser account;
// young people are the players, who never have one.
export type SecondAdult = 'block' | 'warn';
export interface YoungSettings { on: boolean; second: SecondAdult; days: number }
export const YOUNG_DEFAULTS: YoungSettings = { on: false, second: 'block', days: 30 };
export const YOUNG_DAYS_MAX = 365;
/** What a game's organisers need to know about it (OrgSync): how many adults can run it, why location is allowed (null: it isn't), and whether you may change that. */
export interface YoungGame { second: SecondAdult; days: number; adults: number; whereOk: string | null; admin: boolean }

export const ALONE = 'Nobody plays alone here. Put everyone playing alone into a team first (Teams).';
export const ONE_ADULT = 'Two adults need to be able to run this hunt before it starts. Add another in Builder → Settings → Sharing.';
export const ERASED = '(erased)';
/** A player or saved result an organisation's admin found by name. */
export interface FoundPlayer { game: string; gameId: string; name: string; team: string; at: string; playerId?: string; run?: number }
