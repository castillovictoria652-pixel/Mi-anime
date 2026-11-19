// Resuelve Supabase desde varios CDN para evitar que el bloqueo o fallo de uno
// deje toda la aplicación sin inicializar (incluidos los botones de acceso).
const sources = [
  'https://esm.sh/@supabase/supabase-js@2',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm',
  'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js'
];
let supabaseModule = null;
const failures = [];
for (const source of sources) {
  try {
    const candidate = await import(source);
    if (typeof candidate.createClient !== 'function') {
      throw new Error('El CDN no expuso createClient como módulo ESM.');
    }
    supabaseModule = candidate;
    break;
  } catch (error) {
    failures.push(source + ': ' + (error?.message || 'fallo de carga'));
  }
}
if (!supabaseModule) {
  console.error('No se pudo cargar Supabase desde los CDN disponibles:', failures);
  throw new Error('No se pudo cargar el servicio de acceso. Comprueba el filtro de red o intenta con otra conexión.');
}
export const createClient = supabaseModule.createClient;
