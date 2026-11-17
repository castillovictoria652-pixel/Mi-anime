let enginePromise;

const normalizeFallback = value => String(value ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean).join(' ');
const classifyFallback = value => {
  const raw = String(value ?? '').trim();
  if (!raw) return 'empty';
  if (/^blob:/i.test(raw)) return 'blob';
  if (/^data:/i.test(raw)) return 'data';
  const u = raw.toLowerCase();
  if (/stream\.mux\.com\//.test(u)) return 'mux-hls';
  if (/youtube\.com\/|youtu\.be\//.test(u)) return 'youtube';
  if (/vimeo\.com\//.test(u)) return 'vimeo';
  if (/dailymotion\.com\/|dai\.ly\//.test(u)) return 'dailymotion';
  if (/drive\.google\.com\//.test(u)) return 'google-drive';
  if (/mega\.(?:nz|co\.nz)\//.test(u)) return 'mega';
  if (/dropbox(?:usercontent)?\.com\//.test(u)) return 'dropbox';
  if (/pcloud\.(?:com|link)\//.test(u)) return 'pcloud';
  if (/res\.cloudinary\.com\//.test(u)) return 'cloudinary';
  const path = u.split(/[?#]/, 1)[0];
  if (/\.m3u8$/.test(path)) return 'hls';
  if (/\.mpd$/.test(path)) return 'dash';
  if (/\.(?:mp4|m4v|mov)$/.test(path)) return 'mp4';
  if (/\.webm$/.test(path)) return 'webm';
  if (/\.(?:ogv|ogg)$/.test(path)) return 'ogg';
  return /^https?:\/\//.test(u) ? 'web-url' : 'unknown';
};

const initialFallback = Object.freeze({
  version: 'Mi Anime JS fallback 0.3.0',
  backend: 'javascript-fallback',
  normalizeSearchQuery: normalizeFallback,
  classifyMediaUrl: classifyFallback,
  inspectMediaUrl: value => {
      const kind = classifyFallback(value);
      return {
        kind,
        is_http: /^https?:\/\//i.test(String(value ?? '').trim()),
        is_embedded: ['youtube', 'vimeo', 'dailymotion', 'google-drive', 'mega'].includes(kind),
        requires_manifest: ['mux-hls', 'hls', 'dash'].includes(kind)
      };
    },
  analyzeHlsManifest: () => null,
  analyzeDashManifest: () => null
});
if (typeof window !== 'undefined') {
  window.miAnimeRust = window.miAnimeRust || initialFallback;
  window.MiAnimeRuntime = window.MiAnimeRuntime || Object.freeze({
    version: initialFallback.version, backend: initialFallback.backend,
    ready: false, fallback: true, initializing: true
  });
}

export function initRustEngine() {
  if (enginePromise) return enginePromise;
  enginePromise = (async () => {
    const startedAt = performance.now();
    try {
      const module = await import('/wasm/mi_anime_rust.js');
      await module.default();
      const engine = Object.freeze({
        version: module.engine_version(),
        backend: 'rust-wasm',
        normalizeSearchQuery: value => module.normalize_search_query(String(value ?? '')),
        classifyMediaUrl: value => module.classify_media_url(String(value ?? '')),
        inspectMediaUrl: value => {
          try { return JSON.parse(module.inspect_media_url(String(value ?? ''))); }
          catch { return { kind: module.classify_media_url(String(value ?? '')), is_http: false, is_embedded: false, requires_manifest: false }; }
        },
        analyzeHlsManifest: source => {
          try { return JSON.parse(module.analyze_hls_manifest(String(source ?? ''))); }
          catch (error) { console.warn('Rust HLS analysis unavailable.', error); return null; }
        },
        analyzeDashManifest: source => {
          try { return JSON.parse(module.analyze_dash_manifest(String(source ?? ''))); }
          catch (error) { console.warn('Rust DASH analysis unavailable.', error); return null; }
        }
      });
      window.miAnimeRust = engine;
      const detail = { version: engine.version, backend: engine.backend, loadMs: Math.round(performance.now() - startedAt) };
      window.MiAnimeRuntime = Object.freeze({ ...detail, ready: true, fallback: false });
      document.documentElement.dataset.rustEngine = 'ready';
      document.dispatchEvent(new CustomEvent('mianime:rust-ready', { detail }));
      console.info(engine.version, detail);
      return engine;
    } catch (error) {
      const fallback = Object.freeze({
        version: 'Mi Anime JS fallback 0.3.0',
        backend: 'javascript-fallback',
        normalizeSearchQuery: normalizeFallback,
        classifyMediaUrl: classifyFallback,
        inspectMediaUrl: value => {
            const kind = classifyFallback(value);
            return {
              kind,
              is_http: /^https?:\/\//i.test(String(value ?? '').trim()),
              is_embedded: ['youtube', 'vimeo', 'dailymotion', 'google-drive', 'mega'].includes(kind),
              requires_manifest: ['mux-hls', 'hls', 'dash'].includes(kind)
            };
          },
        analyzeHlsManifest: () => null,
        analyzeDashManifest: () => null
      });
      window.miAnimeRust = fallback;
      window.MiAnimeRuntime = Object.freeze({ version: fallback.version, backend: fallback.backend, ready: true, fallback: true, reason: String(error?.message || error) });
      document.documentElement.dataset.rustEngine = 'fallback';
      document.dispatchEvent(new CustomEvent('mianime:rust-fallback', { detail: window.MiAnimeRuntime }));
      console.info('Rust/WASM no disponible; motor alternativo JavaScript activo.', error);
      return fallback;
    }
  })();
  return enginePromise;
}
