const CACHE_VERSION = 'mi-anime-clean-rebuild-v66-20261122';
const SHELL = [
  '/', '/index.html', '/css/auth-fix.css', '/js/app.js',
  '/js/catalog-discovery.js', '/js/supabase-loader.js',
  '/manifest.webmanifest'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await Promise.all(SHELL.map(async path => {
      try {
        const response = await fetch(path, { cache: 'reload' });
        if (response.ok) await cache.put(path, response);
      } catch (_) { /* La instalación no depende de recursos opcionales. */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('mi-anime-') && key !== CACHE_VERSION).map(key => caches.delete(key)));
    await self.clients.claim();
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    clients.forEach(client => client.postMessage({ type: 'MI_ANIME_UPDATE_READY', version: CACHE_VERSION }));
  })());
});

async function networkFirst(request, cacheKey) {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (response.ok) await cache.put(cacheKey || request, response.clone());
    return response;
  } catch (_) {
    return (await cache.match(cacheKey || request)) || Response.error();
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, '/index.html'));
    return;
  }
  if (url.pathname.endsWith('.css') || url.pathname.endsWith('.js') || url.pathname.endsWith('.webmanifest')) {
    event.respondWith(networkFirst(request));
  }
});

self.addEventListener('message', event => {
  if (event.data?.type === 'MI_ANIME_SKIP_WAITING') self.skipWaiting();
});
