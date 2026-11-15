# Mi Anime

Aplicación web de biblioteca de anime con autenticación Supabase, catálogo de series y películas, episodios, reproducción y almacenamiento privado.

## Estructura
- `index.html`: estructura de la aplicación.
- `css/`: estilos base, tema visual, adaptación responsive y reproductor.
- `js/app.js`: autenticación, Supabase, catálogo, administración y reproducción.
- `supabase.sql`: tablas, políticas RLS y bucket.

## Publicación
La raíz del repositorio debe ser el directorio de publicación en Cloudflare Pages/Workers Static Assets. Mantén HTTPS y sirve `index.html` como página de entrada.

## Administrador
La app identifica como administradora la cuenta `castillovictoria652@gmail.com`. Las operaciones de escritura también están protegidas por RLS en Supabase; la visibilidad del botón no sustituye las políticas del servidor.

No publiques claves secretas ni service_role. La clave publishable/anon puede estar en el navegador.
