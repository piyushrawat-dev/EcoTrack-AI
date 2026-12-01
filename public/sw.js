/* EcoTrack AI service worker: offline app shell + runtime asset caching.
   Never caches /api requests (AI explanations fall back to rule-based text when they fail). */
const CACHE = 'ecotrack-shell-v1';
const SCOPE = self.registration.scope;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const res = await fetch(SCOPE, { cache: 'reload' });
      const html = await res.clone().text();
      await cache.put(SCOPE, res);
      // Precache the hashed JS/CSS referenced by the shell, plus the manifest and icon.
      const urls = new Set(['manifest.webmanifest', 'favicon.svg']);
      for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) urls.add(m[1]);
      await Promise.all(
        [...urls].map(async (u) => {
          try {
            const url = new URL(u, SCOPE);
            if (url.origin !== self.location.origin) return;
            const r = await fetch(url);
            if (r.ok) await cache.put(url, r);
          } catch {
            /* optional asset; ignore */
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    // Network first so updates arrive; fall back to the cached shell when offline.
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(SCOPE, copy));
          return res;
        })
        .catch(async () => (await caches.match(SCOPE)) || Response.error()),
    );
    return;
  }

  // Static assets: cache first, fill the cache on first use (covers lazy chunks and fonts).
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
