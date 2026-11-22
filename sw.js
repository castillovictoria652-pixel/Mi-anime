const CACHE_VERSION = 'mi-anime-shell-v59-fast-first-render';
const SHELL = [
  '/', '/index.html', '/css/style.css', '/css/netflix.css',
  '/css/responsive.css', '/css/player.css', '/css/experience.css', '/css/redesign.css', '/css/complete-rebuild.css', '/css/player-redesign.css', '/css/auth-fix.css', '/css/mi-anime-v2.css', '/js/rebuild-ui.js', '/js/app.js', '/js/ui-v2.js', '/js/player-v2.js', '/js/catalog-discovery.js',
  '/js/rust-engine.js', '/js/visual-effects.js', '/js/diagnostics.js', '/js/platform-contracts.js', '/wasm/mi_anime_rust.js', '/wasm/mi_anime_rust_bg.wasm', '/manifest.webmanifest'
];
const CDN = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm',
  'https://cdn.jsdelivr.net/npm/@mux/mux-uploader',
  'https://vjs.zencdn.net/8.23.4/video.min.js',
  'https://vjs.zencdn.net/8.23.4/video-js.min.css',
  'https://cdn.jsdelivr.net/npm/videojs-contrib-quality-levels@4.1.0/dist/videojs-contrib-quality-levels.min.js',
  'https://cdn.jsdelivr.net/npm/videojs-hls-quality-selector@1.1.4/dist/videojs-hls-quality-selector.min.js'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await Promise.all(SHELL.map(async path => {
      try {
        const response = await fetch(path, { cache: 'reload' });
        if (response.ok) await cache.put(path, response);
      } catch (error) { /* Keep installation resilient when one optional asset is offline. */ }
    }));
    await Promise.all(CDN.map(async url => {
      try {
        const response = await fetch(url, { mode: 'cors' });
        if (response.ok) await cache.put(url, response);
      } catch (error) { /* CDN assets can be fetched on demand later. */ }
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
  } catch (error) {
    return (await cache.match(cacheKey || request)) || Response.error();
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request);
  const refresh = fetch(request).then(response => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  }).catch(() => null);
  return cached || await refresh || Response.error();
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate') {
      event.respondWith(networkFirst(request, '/index.html'));
      return;
    }
    if (url.pathname.endsWith('.css') || url.pathname.endsWith('.js') ||
        url.pathname.endsWith('.wasm') || url.pathname.endsWith('.webmanifest')) {
      event.respondWith(staleWhileRevalidate(request));
      return;
    }
    if (SHELL.includes(url.pathname)) {
      event.respondWith(staleWhileRevalidate(request));
      return;
    }
  }

  if (CDN.some(asset => request.url.startsWith(asset.split('/+esm')[0])) ||
      url.hostname.includes('googleapis.com') || url.hostname.includes('gstatic.com')) {
    event.respondWith(staleWhileRevalidate(request));
  }
});

self.addEventListener('message', event => {
  if (event.data?.type === 'MI_ANIME_SKIP_WAITING') self.skipWaiting();
});
