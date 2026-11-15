# Mi Anime

Versión corregida para el proyecto Supabase `decgateulvuuxofksmii`.

## Publicación

El archivo `index.html` está en la raíz y puede desplegarse como sitio estático en Cloudflare Pages. Configura el directorio de salida como ` / ` (raíz del repositorio) y no uses un directorio `dist`.

## Backend existente

La aplicación utiliza Supabase Auth y las tablas públicas `titles`, `episodes`, `episode_videos` y `admins`. No necesita migraciones SQL para crear tablas.

La interfaz solo muestra el panel administrativo si la sesión autenticada aparece en `public.admins`. No se incrustan contraseñas ni claves secretas en el frontend.
