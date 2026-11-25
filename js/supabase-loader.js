// Supabase se sirve desde el mismo origen: no depender de CDN externos para
// que la aplicación y sus controles funcionen también dentro del Android WebView.
export { createClient } from './vendor/supabase.js';
