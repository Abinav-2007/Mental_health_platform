// Tombstone for the retired React web app, whose service worker was /sw.js. A browser that still has it installed
// fetches this on its next update check: it clears the old caches, removes itself and reloads open tabs, which then
// get the Flutter app and its own worker (mindful_sw.js).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key !== 'mindful-web') await caches.delete(key);
  await self.registration.unregister();
  for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
})()));
