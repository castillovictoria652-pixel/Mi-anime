let enginePromise;

export function initRustEngine() {
  if (enginePromise) return enginePromise;

  enginePromise = (async () => {
    try {
      // This generated module is produced by the Rust build workflow.
      const module = await import('/wasm/mi_anime_rust.js');
      await module.default();
      const engine = {
        version: module.engine_version(),
        parseVtt(source) {
          try {
            const result = JSON.parse(module.parse_vtt(String(source ?? '')));
            return Array.isArray(result) ? result : null;
          } catch (error) {
            console.warn('Rust subtitle parser failed; using JavaScript fallback.', error);
            return null;
          }
        }
      };
      window.miAnimeRust = engine;
      document.documentElement.dataset.rustEngine = 'ready';
      console.info(engine.version);
      return engine;
    } catch (error) {
      // The site remains fully usable if the WASM artifact is not available.
      document.documentElement.dataset.rustEngine = 'fallback';
      console.info('Rust/WASM engine unavailable; JavaScript fallback active.', error);
      return null;
    }
  })();

  return enginePromise;
}
