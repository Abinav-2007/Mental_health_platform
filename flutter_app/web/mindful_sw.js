// Patient web app only (registered from lib/patient/platform_web.dart in release builds). Every file in precache.json
// is cached at install, so the app and its Help page open offline after one visit. Requests then go to the network
// first and fall back to the cache. The API and the staff app at /staff/ are never touched.
const CACHE = 'mindful-web';

self.addEventListener('install', (event) => event.waitUntil((async () => {
  const files = await (await fetch('precache.json', { cache: 'no-store' })).json();
  await (await caches.open(CACHE)).addAll(['./', ...files]);
  await self.skipWaiting();
})()));

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || /^\/(api|staff)(\/|$)/.test(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') await cache.put(req, res.clone());
      return res;
    } catch {
      return (await cache.match(req, { ignoreSearch: true }))
        ?? (req.mode === 'navigate' ? await cache.match('./') : undefined)
        ?? Response.error();
    }
  })());
});
