const CACHE_NAME = 'ata-apps-v26-logo-repair';
const LOGO_IMAGE_CACHE = 'ata-app-logo-images-v2';
const ASSETS_TO_CACHE = [
  './index.html',
  './portal.css?v=25.5.2',
  './assets/fonts/space-grotesk-bold.ttf',
  './assets/fonts/manrope-bold.ttf',
  './logo.png',
  './avatar.png',
  './a1Q/style.css?v=19.5.1',
  './a1Q/index.html',
  './a1Q/app.js?v=19.5.1',
  './a1Q/hexa-gpu.js',
  './a1Q/hexa-shield.js',
  './a1Q/avatar.png?v=19.5.1',
  './a1Q/fonts/eczar-bold.ttf',
  './a1Q/fonts/ibm-plex-sans-bold.ttf',
  './a1Q/fonts/ibm-plex-sans-regular.ttf',
  './manifest.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // One missing optional image/font must not block an update of the worker.
      return Promise.allSettled(ASSETS_TO_CACHE.map(asset => cache.add(asset)));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if ((key.startsWith('ata-apps-') && key !== CACHE_NAME) || key === 'ata-app-logo-images-v1') {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  // Authentication and mutations are always live browser requests. Never
  // intercept or fall back to cached data for the JSONBin password endpoint.
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.hostname === 'api.jsonbin.io') return;
  if (url.origin === self.location.origin && /\/a1Q\/avatar\.png$/.test(url.pathname)) {
    e.respondWith((async () => {
      try {
        const cache = await caches.open(CACHE_NAME);
        const hit = await cache.match(e.request);
        if (hit) return hit;
      } catch (err) {}
      return fetch(e.request);
    })());
    return;
  }
  // Cross-origin metadata and configuration requests should use native fetch.
  if (url.origin !== self.location.origin && e.request.destination !== 'image') return;
  // Only explicitly retained, successfully displayed app logos get cache-first.
  // This independent cache survives portal version updates.
  if (e.request.method === 'GET' && e.request.destination === 'image') {
    e.respondWith((async () => {
      try {
        // Safari may stall on Cache Storage (e.g. private mode or quota).
        // Give a valid saved logo a short head start, then use native networking.
        const hit = await Promise.race([
          caches.open(LOGO_IMAGE_CACHE).then(cache => cache.match(e.request)).catch(() => null),
          new Promise(resolve => setTimeout(() => resolve(null), 180))
        ]);
        if (hit && (hit.type !== 'opaque' || e.request.mode === 'no-cors')) return hit;
      } catch (err) {}
      return fetch(e.request);
    })());
    return;
  }
  e.respondWith(
    fetch(e.request).catch(() => {
      return caches.match(e.request);
    })
  );
});
