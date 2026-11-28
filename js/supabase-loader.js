// El cliente local es preferente. Ningún CDN puede mantener bloqueada la carga indefinidamente.
async function importWithTimeout(url, timeoutMs = 6500) {
  return Promise.race([
    import(url),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Tiempo agotado cargando '+url)), timeoutMs))
  ]);
}
let supabaseModule;
try {
  supabaseModule = await importWithTimeout('./vendor/supabase.js', 2500);
} catch (localError) {
  try {
    supabaseModule = await importWithTimeout('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/+esm', 6500);
  } catch (primaryError) {
    supabaseModule = await importWithTimeout('https://esm.sh/@supabase/supabase-js@2.57.4', 5000);
  }
}
if (typeof supabaseModule.createClient !== 'function') {
  throw new Error('No se pudo cargar el cliente de Supabase.');
}
export const createClient = supabaseModule.createClient;
