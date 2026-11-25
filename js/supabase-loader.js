// Cargador resiliente de Supabase para navegador y Android WebView.
// El bundle local se genera en CI; si falta, se prueban dos CDN independientes.
let supabaseModule;
const loaders = [
  () => import('./vendor/supabase.js'),
  () => import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/+esm'),
  () => import('https://esm.sh/@supabase/supabase-js@2.57.4?bundle')
];
const failures = [];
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
if (!supabaseModule) {
  const detail = failures.map(error => error?.message || String(error)).join(' | ');
  throw new Error('No se pudo cargar Supabase desde el paquete local ni desde los CDN disponibles. ' + detail);
}
export const createClient = supabaseModule.createClient;
