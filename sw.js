const CACHE_NAME = 'ata-apps-v24-changelog';
const LOGO_IMAGE_CACHE = 'ata-app-logo-images-v2';
const ASSETS_TO_CACHE = [
  './index.html',
  './portal.css',
  './assets/fonts/space-grotesk-bold.ttf',
  './assets/fonts/manrope-bold.ttf',
  './logo.png',
  './avatar.png',
  './a1Q/style.css',
  './a1Q/index.html',
  './a1Q/app.js',
  './a1Q/hexa-gpu.js',
  './a1Q/hexa-shield.js',
  './a1Q/avatar.png',
  './a1Q/fonts/eczar-bold.ttf',
  './a1Q/fonts/ibm-plex-sans-bold.ttf',
  './a1Q/fonts/ibm-plex-sans-regular.ttf',
  './manifest.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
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
  // Only explicitly retained, successfully displayed app logos get cache-first.
  // This independent cache survives portal version updates.
  if (e.request.method === 'GET' && e.request.destination === 'image') {
    e.respondWith((async () => {
      try {
        const cache = await caches.open(LOGO_IMAGE_CACHE);
        const hit = await cache.match(e.request);
        if (hit && (hit.type !== 'opaque' || e.request.mode === 'no-cors')) return hit;
      } catch (err) {}
      return fetch(e.request).catch(() => caches.match(e.request));
    })());
    return;
  }
  e.respondWith(
    fetch(e.request).catch(() => {
      return caches.match(e.request);
    })
  );
});
