// The messages every game shares (Site settings → Messages): the standard Games Master messages and
// players' help choices. Fetched once a page load from the server and kept on the device, so the
// Games Master and players have them offline; until then, and on a device that has never reached
// the server, the built-in ones.
import { useSyncExternalStore } from 'react';
import { api } from './api';
import { cleanSiteMessages, DEFAULT_SITE_MESSAGES, type SiteMessages } from './messages';

const KEY = 'cluehunt.siteMessages';
const listeners = new Set<() => void>();
let current: SiteMessages | null = null;
let fetched = false;

function stored(): SiteMessages {
  if (current) return current;
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    current = raw ? cleanSiteMessages(JSON.parse(raw)) : DEFAULT_SITE_MESSAGES;
  } catch {
    current = DEFAULT_SITE_MESSAGES;
  }
  return current;
}

/** Use these messages from now on (and keep them on the device). */
export function setSiteMessages(m: SiteMessages) {
  current = cleanSiteMessages(m);
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* storage full or off: this page load still has them */ }
  listeners.forEach((l) => l());
}

function refresh() {
  if (fetched) return;
  fetched = true;
  api.siteMessages().then(setSiteMessages, () => { fetched = false; });
}

/** The site's shared messages, live: the device's copy at once, then the server's. */
export function useSiteMessages(): SiteMessages {
  return useSyncExternalStore(
    (l) => { listeners.add(l); refresh(); return () => listeners.delete(l); },
    stored,
    () => DEFAULT_SITE_MESSAGES,
  );
}
