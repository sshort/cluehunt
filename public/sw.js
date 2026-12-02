// Offline support for poor-signal spots. Every page (/g/<slug>/play/*, /g/<slug>/t/<CODE>) is the
// same app shell, so once a guest has opened the hunt with signal, a QR or NFC
// link opens from this cache even in a dead spot. Puzzles run on the phone.
//
// - Page loads: network first, but give up after a short wait ("lie-fi" is worse
//   than no signal) and serve the cached shell.
// - Built assets (/assets/*, hashed): cache first.
// - Pictures for jigsaws (any origin): cache first once seen or precached.
// - /__ping: never cached (the rehearsal's signal check).
const SHELL = 'cluehunt-shell-v1';
const ASSETS = 'cluehunt-assets-v1';
const NAV_TIMEOUT_MS = 2500;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/index.html'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page sends what it has already loaded (and the hunt's pictures) to keep.
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'precache' || !Array.isArray(e.data.urls)) return;
  e.waitUntil(
    caches.open(ASSETS).then((c) =>
      Promise.all(
        e.data.urls.map(async (url) => {
          if (await c.match(url)) return;
          const sameOrigin = new URL(url, self.location.href).origin === self.location.origin;
          try {
            // Fonts need a CORS response; plain pictures may only allow an opaque one.
            const res = sameOrigin ? await fetch(url) : await fetch(url, { mode: 'cors' }).catch(() => fetch(url, { mode: 'no-cors' }));
            if (res.ok || res.type === 'opaque') await c.put(url, res);
          } catch {
            /* offline right now: try again next visit */
          }
        }),
      ),
    ),
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname === '/__ping') return; // straight to the network

  if (req.mode === 'navigate') {
    e.respondWith(
      (async () => {
        const cache = await caches.open(SHELL);
        try {
          const res = await Promise.race([fetch(req), timeout(NAV_TIMEOUT_MS)]);
          if (res.ok) cache.put('/index.html', res.clone());
          return res;
        } catch {
          return (await cache.match('/index.html')) ?? (await cache.match('/')) ?? Response.error();
        }
      })(),
    );
    return;
  }

  const cacheable = (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) || req.destination === 'image' || req.destination === 'font' || req.destination === 'style';
  if (!cacheable) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(ASSETS);
      const hit = await cache.match(req, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
      return res;
    })(),
  );
});
