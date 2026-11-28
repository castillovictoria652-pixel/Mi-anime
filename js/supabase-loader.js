// Cargador resiliente de Supabase para navegador y Android WebView.
// El bundle local tiene prioridad lógica; las fuentes externas compiten en paralelo
// para que una CDN lenta no bloquee el arranque ni impida probar la siguiente.
const failures = [];
const LOAD_TIMEOUT_MS = 6000;

function loadWithTimeout(load, source) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(source + ' agotó el tiempo de espera (' + LOAD_TIMEOUT_MS + ' ms).')), LOAD_TIMEOUT_MS);
  });
  return Promise.race([
    Promise.resolve().then(load).then(candidate => {
      if (typeof candidate?.createClient !== 'function') {
        throw new Error(source + ' no exporta createClient.');
      }
      return candidate;
    }),
    timeout
  ]).catch(error => {
    failures.push(error);
    throw error;
  }).finally(() => clearTimeout(timer));
}

let supabaseModule;
if (globalThis.supabase && typeof globalThis.supabase.createClient === 'function') {
  supabaseModule = globalThis.supabase;
}

if (!supabaseModule) {
  const loaders = [
    { source: 'Bundle local de Supabase', load: () => import('./vendor/supabase.js') },
    { source: 'jsDelivr', load: () => import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/+esm') },
    { source: 'esm.sh', load: () => import('https://esm.sh/@supabase/supabase-js@2.57.4?bundle') }
  ];

  try {
    // Promise.any acepta la primera fuente válida. Un fallo o demora en una
    // fuente no detiene las demás; cada intento tiene su propio límite.
    supabaseModule = await Promise.any(loaders.map(item => loadWithTimeout(item.load, item.source)));
  } catch (aggregateError) {
    const detail = failures.map(error => error?.message || String(error)).join(' | ');
    throw new Error('No se pudo cargar Supabase desde ninguna fuente. Comprueba la conexión y la disponibilidad del servicio. ' + (detail || aggregateError?.message || 'Error desconocido'));
  }
}

export const createClient = supabaseModule.createClient;
