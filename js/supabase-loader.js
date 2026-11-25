// Preferir el bundle local generado durante el build. Si un despliegue manual
// omite accidentalmente ese archivo, usar la versión fijada del CDN en vez de
// dejar que falle la carga completa de app.js y el formulario vuelva a enviarse.
let supabaseModule;
try {
  supabaseModule = await import('./vendor/supabase.js');
} catch (localError) {
  console.warn('Bundle local de Supabase no disponible; usando respaldo CDN:', localError);
  supabaseModule = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/+esm');
}
if (typeof supabaseModule.createClient !== 'function') {
  throw new Error('No se pudo cargar la biblioteca de autenticación de Supabase.');
}
export const createClient = supabaseModule.createClient;
