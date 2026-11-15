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

## Activar o reparar el administrador

Si el panel no aparece al iniciar sesión con `castillovictoria652@gmail.com`, confirma que esa cuenta fue creada en Supabase Auth y ejecuta `database/supabase-admin.sql` en el SQL Editor del mismo proyecto configurado en `js/app.js`. Después cierra sesión y vuelve a entrar. El script limita las escrituras a ese correo mediante RLS y no cambia contraseñas ni borra contenido.
