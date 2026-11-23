// Service worker (NFR-8/NFR-12). Built by the `serviceWorker` plugin in vite.config.ts,
// which fills in the precache list (every built file) and a content hash for the cache name.
const CACHE = 'app-shell-__VERSION__';
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('app-shell-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Only same-origin GETs; the sync API (/api) always goes to the network.
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api')) return;
  if (req.mode === 'navigate') {
    // SPA: every route is index.html. Network first so updates arrive, cache when offline.
    event.respondWith(fetch(req).catch(() => caches.match('/index.html', { ignoreVary: true })));
    return;
  }
  // ignoreVary: servers send `Vary: Origin`, and module-script requests carry an Origin header the precache request lacked.
  event.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit ?? fetch(req)));
});
