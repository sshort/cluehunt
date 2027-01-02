// A problem a player reports: an offensive name, a message, or anything else. Their Games Master and
// the site's administrators see it until it's dealt with, and it's deleted after 90 days.
export interface PlayerReport {
  id: number;
  at: string;
  game: string;
  slug: string;
  by: string; // the player who reported it
  team: string;
  about: string; // the player it's about, or ''
  text: string;
  done: string | null; // who dealt with it
}
export const REPORT_MAX = 1000;
export const REPORT_DAYS = 90;
