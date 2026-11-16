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
        parseVtt(source) {
          try {
            const result = JSON.parse(module.parse_vtt(String(source ?? '')));
            return Array.isArray(result) ? result : null;
          } catch (error) {
            console.warn('Rust parser failed; using JavaScript fallback.', error);
            return null;
          }
        }
      };
      window.miAnimeRust = engine;
      document.documentElement.dataset.rustEngine = 'ready';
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
