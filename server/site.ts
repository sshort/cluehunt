// Site-wide settings (Site settings, for site administrators): who runs the site, for the privacy
// notice, and what every game shares, the standard Games Master messages and players' help choices.
// Messages are stored only once changed: until then,
// and after "Use the built-in messages", the app's own (src/shared/messages.ts).
import { cleanSiteMessages, DEFAULT_SITE_MESSAGES, type SiteMessages } from '../src/shared/messages';
import { cleanPrivacy, privacyProblem, type PrivacySettings } from '../src/shared/privacy';
import { sameJson } from '../src/shared/sameJson';
import type { Queryable } from './db';
import { ApiError } from './games';

/** The site's messages, and whether they're the built-in ones. */
export async function siteMessages(q: Queryable): Promise<SiteMessages & { builtIn: boolean }> {
  const row = (await q.query<{ messages: unknown }>("select messages from site_settings where id = 'site'")).rows[0];
  const stored = typeof row?.messages === 'string' ? JSON.parse(row.messages) : row?.messages;
  return stored ? { ...cleanSiteMessages(stored), builtIn: false } : { ...DEFAULT_SITE_MESSAGES, builtIn: true };
}

/** Save the site's messages (tidied); the same as the built-in ones, or null, goes back to them. */
export async function saveSiteMessages(q: Queryable, input: unknown): Promise<SiteMessages & { builtIn: boolean }> {
  const clean = input === null ? null : cleanSiteMessages(input);
  const builtIn = !clean || sameJson(clean, DEFAULT_SITE_MESSAGES);
  await q.query("update site_settings set messages = $1, updated_at = now() where id = 'site'", [builtIn ? null : JSON.stringify(clean)]);
  return siteMessages(q);
}

/** Who runs the site and how to reach them. Public: the privacy notice shows it to everyone. */
export async function sitePrivacy(q: Queryable): Promise<PrivacySettings> {
  const row = (await q.query<{ privacy: unknown }>("select privacy from site_settings where id = 'site'")).rows[0];
  return cleanPrivacy(typeof row?.privacy === 'string' ? JSON.parse(row.privacy) : row?.privacy);
}

export async function saveSitePrivacy(q: Queryable, input: unknown): Promise<PrivacySettings> {
  const clean = cleanPrivacy(input);
  const wrong = privacyProblem(clean);
  if (wrong) throw new ApiError(400, wrong);
  await q.query("update site_settings set privacy = $1, updated_at = now() where id = 'site'", [JSON.stringify(clean)]);
  return clean;
}
