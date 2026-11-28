// El arranque usa los módulos fuente para no depender de un bundle generado que puede faltar en el despliegue.
// Primero intenta el paquete local; si no fue publicado, usa el ESM oficial de jsDelivr.
let supabaseModule;
try {
  supabaseModule = await import('./vendor/supabase.js');
} catch (localError) {
  supabaseModule = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/+esm');
}
if (typeof supabaseModule.createClient !== 'function') {
  throw new Error('No se pudo cargar el cliente de Supabase.');
}
export const createClient = supabaseModule.createClient;
