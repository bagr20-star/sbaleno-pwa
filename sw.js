const CACHE_PREFIX = `sbaleno:${self.registration.scope}:`;
const CACHE = CACHE_PREFIX + 'v6';
const CORE = [
  './index.html', './styles.css', './travel.js', './app.js', './share-config.js', './manifest.webmanifest',
  './icon.svg', './apple-touch-icon.png'
].map(path => new URL(path, self.registration.scope).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE.map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  const home = new URL('./index.html', scope).href;
  const isHome = request.mode === 'navigate' && url.origin === scope.origin &&
    (url.pathname === scope.pathname || url.pathname === new URL(home).pathname);
  if (url.href.startsWith(new URL('./reader/', scope).href)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone()).catch(() => {});
      return response;
    })());
    return;
  }
  if (!isHome && !CORE.includes(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const config = new URL('./share-config.js', scope).href;
    if (url.href === config) {
      try {
        const response = await fetch(request, { cache: 'no-cache' });
        if (response.ok) {
          await cache.put(config, response.clone());
          return response;
        }
      } catch {
        // Keep the last known configuration when offline.
      }
    }
    return (await cache.match(isHome ? home : request)) || fetch(request);
  })());
});
