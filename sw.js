const CACHE_VERSION = 'mi-anime-shell-v30-video-ready-canplay';
const SHELL = [
  '/', '/index.html', '/css/player.css', '/css/player-v3.css', '/css/player-recovery-blue.css', '/css/netflix-player-controls.css', '/css/mi-anime-v2.css', '/css/experience.css', '/css/tv-experience.css', '/css/mi-anime-player.css', '/js/rebuild-ui.js', '/js/tv-experience.js', '/js/app.js', '/js/mianime-player-v2.js', '/js/mianime-player-v2-ui.js', '/js/streamx-admin.js', '/js/supabase-loader.js', '/js/vidsrc-source.js',  '/js/ui-v2.js', '/js/native-player.js', '/js/netflix-player-controls.js', '/js/mi-anime-player.js', '/js/catalog-discovery.js', '/js/rust-engine.js', '/js/visual-effects.js', '/js/diagnostics.js', '/js/platform-contracts.js', '/streamhub/index.html', '/streamhub/player.html', '/streamhub/Js/app.js', '/streamhub/Js/player.js', '/streamhub/subtitles/js/index.js', '/streamhub/subtitles/js/detector.js', '/streamhub/subtitles/js/parsers.js', '/streamhub/subtitles/js/personajes.js', '/streamhub/subtitles/js/renderer.js', '/streamhub/subtitles/js/fuentes.js', '/wasm/mi_anime_rust.js', '/wasm/mi_anime_rust_bg.wasm', '/manifest.webmanifest'
];
const FETCH_TIMEOUT_MS = 8000;

async function fetchWithTimeout(resource, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(resource, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const CDN = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/+esm',
  'https://vjs.zencdn.net/8.23.4/video.min.js',
  'https://cdn.jsdelivr.net/npm/videojs-contrib-quality-levels@4.1.0/dist/videojs-contrib-quality-levels.min.js',
  'https://cdn.jsdelivr.net/npm/hls.js@1.6.13/dist/hls.min.js',
  'https://cdn.dashjs.org/v4.7.4/dash.all.min.js'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await Promise.all(SHELL.map(async path => {
      try {
        const response = await fetchWithTimeout(path, { cache: 'reload' });
        if (response.ok) await cache.put(path, response);
      } catch (error) { /* Keep installation resilient when one optional asset is offline. */ }
    }));
    await Promise.all(CDN.map(async url => {
      try {
        const response = await fetchWithTimeout(url, { mode: 'cors' });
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
    const response = await fetchWithTimeout(request, { cache: 'no-store' });
    if (response.ok) await cache.put(cacheKey || request, response.clone());
    return response;
  } catch (error) {
    return (await cache.match(cacheKey || request)) || Response.error();
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request);
  const refresh = fetchWithTimeout(request).then(response => {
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
      event.respondWith(networkFirst(request));
      return;
    }
    if (url.pathname.endsWith('.css') || url.pathname.endsWith('.js') ||
        url.pathname.endsWith('.wasm') || url.pathname.endsWith('.webmanifest')) {
      event.respondWith(networkFirst(request));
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
