// Poor signal: register the service worker (production builds) so links and
// puzzles open from a copy on the phone, and tell the page when there's no signal.
import { useSyncExternalStore } from 'react';
import type { Hunt } from './types';

/** Register public/sw.js and hand it what this visit loaded plus the hunt's pictures. */
export function registerOffline(huntPictures: () => string[]) {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const loaded = performance
        .getEntriesByType('resource')
        .map((e) => e.name)
        .filter((u) => u.startsWith(location.origin + '/assets/') || /fonts\.(googleapis|gstatic)\.com/.test(u));
      (reg.active ?? navigator.serviceWorker.controller)?.postMessage({ type: 'precache', urls: [...new Set([...loaded, ...huntPictures()])] });
    } catch (err) {
      console.warn('Offline support unavailable', err);
    }
  });
}

export function huntPictureUrls(hunt: Hunt): string[] {
  return hunt.stops.map((s) => s.challenge?.image).filter((u): u is string => !!u && /^(https?:|\/api\/media\/)/.test(u));
}

const subscribe = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};

/** False when the phone knows it has no connection. (A weak "lie-fi" connection still reads as online.) */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine);
}

/** Time a tiny request to the server: the rehearsal's signal check. */
export async function measureSignal(timeoutMs = 5000): Promise<{ ok: boolean; ms: number | null }> {
  if (!navigator.onLine) return { ok: false, ms: null };
  const ctl = new AbortController();
  const t0 = performance.now();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    await fetch(`/__ping?t=${Date.now()}`, { cache: 'no-store', signal: ctl.signal });
    return { ok: true, ms: Math.round(performance.now() - t0) };
  } catch {
    return { ok: false, ms: null };
  } finally {
    clearTimeout(timer);
  }
}
