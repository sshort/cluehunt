// Get a phone ready for Sight checkpoints while it has signal: the recognition engine (code,
// WASM and model, about 8 MB) and each checkpoint's outline picture, stored in the offline
// cache the service worker serves from (public/sw.js), so the camera works in a dead spot.
// Otherwise they'd load only when the first Sight camera opens, perhaps with no signal.
import { useEffect, useSyncExternalStore } from 'react';
import modelUrl from '../assets/models/mobilenet_v3_small.tflite?url';
import wasmLoaderUrl from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryUrl from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import type { Hunt } from '../shared/types';

/** The service worker's cache for built assets and pictures (public/sw.js ASSETS). */
const CACHE = 'cluehunt-assets-v1';

export type SightReadiness = 'none' | 'checking' | 'preparing' | 'ready' | 'failed';

/** The Sight checkpoints' outline pictures to keep (uploads and web pictures; data URLs are in the hunt already). */
export function sightPictures(hunt: Hunt): string[] {
  return [...new Set(hunt.stops.flatMap((s) => (s.type === 'Sight' && s.sight?.ghost && !s.sight.ghost.startsWith('data:') ? [s.sight.ghost] : [])))];
}

const needsSight = (hunt: Hunt) => hunt.stops.some((s) => s.type === 'Sight');

let state: SightReadiness = 'none';
let running: Promise<void> | null = null;
let preparedFor = '';
const listeners = new Set<() => void>();
const set = (s: SightReadiness) => {
  state = s;
  listeners.forEach((l) => l());
};

/** The engine's files, as absolute URLs. */
const engineFiles = () => [modelUrl, wasmLoaderUrl, wasmBinaryUrl].map((u) => new URL(u, location.href).href);

async function cached(cache: Cache, url: string) {
  return !!(await cache.match(url, { ignoreVary: true }));
}

/** Fetch what isn't stored yet. Rejects if anything can't be fetched (no signal). */
async function prepare(hunt: Hunt): Promise<void> {
  const pictures = sightPictures(hunt).map((u) => new URL(u, location.href).href);
  if (typeof caches === 'undefined') {
    // No Cache API (not a secure page): load them once so at least the browser's own cache has them.
    await import('@mediapipe/tasks-vision');
    await Promise.all([...engineFiles(), ...pictures].map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(String(r.status)); })));
    return;
  }
  const cache = await caches.open(CACHE);
  const wanted = [...engineFiles(), ...pictures];
  const missing: string[] = [];
  for (const u of wanted) if (!(await cached(cache, u))) missing.push(u);
  // The engine's own code is a separate build chunk: importing it loads it (through the service
  // worker, which keeps /assets/ files), and its URL is then among the page's loaded resources.
  const engineCode = () => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.startsWith(`${location.origin}/assets/`) && /vision|tasks/i.test(n));
  const codeMissing = !engineCode().length || !(await Promise.all(engineCode().map((u) => cached(cache, u)))).every(Boolean);
  if (!missing.length && !codeMissing) return;
  set('preparing');
  await import('@mediapipe/tasks-vision');
  for (const u of engineCode()) if (!(await cached(cache, u))) missing.push(u);
  for (const u of missing) {
    const sameOrigin = new URL(u).origin === location.origin;
    const res = sameOrigin ? await fetch(u) : await fetch(u, { mode: 'cors' }).catch(() => fetch(u, { mode: 'no-cors' }));
    if (!res.ok && res.type !== 'opaque') throw new Error(`${res.status} for ${u}`);
    await cache.put(u, res);
  }
}

/** Get this phone ready for the hunt's Sight checkpoints (once per hunt version; again after a failure). */
export function prepareSight(hunt: Hunt, force = false): void {
  if (!needsSight(hunt)) return set('none');
  const key = JSON.stringify(sightPictures(hunt));
  // After a failure, wait for the phone to come back online (or Try again) rather than retrying on every render.
  if (!force && (running || (state === 'ready' && preparedFor === key) || (state === 'failed' && preparedFor === key))) return;
  preparedFor = key;
  if (state !== 'preparing') set('checking');
  running = prepare(hunt)
    .then(() => set('ready'), (err) => {
      console.warn('Sight: couldn’t get ready for offline', err);
      set('failed');
    })
    .finally(() => { running = null; });
}

export function useSightReadiness(hunt: Hunt): SightReadiness {
  useEffect(() => {
    prepareSight(hunt);
    const back = () => { if (state === 'failed') prepareSight(hunt, true); };
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, [hunt]);
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => state);
}
