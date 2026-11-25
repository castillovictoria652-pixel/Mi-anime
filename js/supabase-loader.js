// Cargador resiliente de Supabase para navegador y Android WebView.
// Prioridad: bundle local -> cliente UMD ya cargado -> CDN ESM.
// Nunca dependemos de una única forma de carga.
let supabaseModule;
const failures = [];

if (globalThis.supabase && typeof globalThis.supabase.createClient === 'function') {
  supabaseModule = globalThis.supabase;
}

if (!supabaseModule) {
  const loaders = [
    () => import('./vendor/supabase.js'),
    () => import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/+esm'),
    () => import('https://esm.sh/@supabase/supabase-js@2.57.4?bundle')
  ];
  for (const load of loaders) {
    try {
      const candidate = await load();
      if (typeof candidate.createClient === 'function') {
        supabaseModule = candidate;
        break;
      }
      failures.push(new Error('El módulo cargado no exporta createClient.'));
    } catch (error) {
      failures.push(error);
      console.warn('No se pudo cargar una fuente de Supabase:', error);
    }
  }
}

if (!supabaseModule) {
  const detail = failures.map(error => error?.message || String(error)).join(' | ');
  throw new Error('No se pudo cargar Supabase. Comprueba la conexión y la disponibilidad del servicio. ' + detail);
}

export const createClient = supabaseModule.createClient;
