let enginePromise;

export function initRustEngine() {
  if (enginePromise) return enginePromise;

  enginePromise = (async () => {
    try {
      const module = await import('/wasm/mi_anime_rust.js');
      await module.default();
      const engine = {
        version: module.engine_version(),
        normalizeSearchQuery(value) {
          return module.normalize_search_query(String(value ?? ''));
        },
        classifyMediaUrl(value) {
          return module.classify_media_url(String(value ?? ''));
        },
        analyzeHlsManifest(source) {
          try { return JSON.parse(module.analyze_hls_manifest(String(source ?? ''))); }
          catch (error) { console.warn('Rust HLS analysis unavailable.', error); return null; }
        }
      };
      window.miAnimeRust = engine;
      document.documentElement.dataset.rustEngine = 'ready';
      document.dispatchEvent(new CustomEvent('mianime:rust-ready', { detail: { version: engine.version } }));
      console.info(engine.version);
      return engine;
    } catch (error) {
      document.documentElement.dataset.rustEngine = 'fallback';
      console.info('Rust/WASM engine unavailable; JavaScript fallback active.', error);
      return null;
    }
  })();

  return enginePromise;
}
