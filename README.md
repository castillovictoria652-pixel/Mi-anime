# Mi Anime 2.0

Aplicación privada de streaming y biblioteca de anime. La web y el APK Android comparten la misma interfaz web; Android aporta funciones nativas mediante Kotlin y WebView.

## Experiencia
- Inicio de sesión, registro, recuperación de contraseña y perfil.
- Catálogo de series y películas, búsqueda, géneros, filtros y orden.
- Mi lista, continuar viendo, historial y progreso por episodio.
- Fichas, temporadas, episodios y panel de administración.
- Reproductor HTML5 nativo con HLS.js/DASH.js con controles compatibles con cada fuente, calidad HLS cuando el proveedor la ofrece y pantalla completa.
- Fuentes externas compatibles según sus permisos, CORS y formato; pCloud utiliza las rutas de streaming del Worker.
- Shell offline con Service Worker y caché versionada.
- Diseño Midnight 2.0 adaptable a escritorio, tabletas y Android.


## Catálogo externo y proveedores (v57)

- La ruta `/api/catalog` consulta AniList, Jikan/MyAnimeList y MangaDex con destinos fijos y parámetros validados; no funciona como proxy abierto.
- El SDK `anime-sdk` se integra en el Worker mediante `FetchTransport`, evitando el transporte con fallback de `curl` que no corresponde a Cloudflare Workers.
- Rutas del SDK: `/api/anime/search`, `/api/anime/content`, `/api/anime/stream`, `/api/meta/search`, `/api/meta/browse`, `/api/meta/info`, `/api/meta/stream` y `/api/extract` (Blogger Video).
- Proveedores habilitados inicialmente: AllManga, Gogoanime y MangaDex; metadatos AniList y MAL.
- `/api/media-proxy` admite únicamente dominios de proveedores incluidos en una lista permitida, conserva solicitudes Range y reescribe manifiestos HLS. No acepta destinos arbitrarios.
- pCloud utiliza el mismo elemento HTML5 nativo que las demás fuentes; ya no mantiene un segundo elemento de vídeo independiente.

Las fuentes de terceros pueden cambiar, bloquear solicitudes o requerir permisos/cabeceras. La disponibilidad de cada episodio no está garantizada. No se importan enlaces de reproducción a la biblioteca de forma automática.

## Arquitectura por lenguaje
- **JavaScript:** runtime de la aplicación y coordinación del reproductor.
- **TypeScript:** contratos de plataforma y estado integrado, compilados a JavaScript.
- **Kotlin:** WebView, ciclo de vida, orientación, pantalla inmersiva y puente Android.
- **Rust/WASM:** análisis intensivo de manifiestos HLS/DASH; no decodifica vídeo.
- **C:** validación nativa de esquemas URL en pruebas de seguridad.
- **C++:** planificación de rendiciones según el ancho de banda medido, con pruebas nativas.
- **Go:** comprobación automatizada de los contratos de Cloudflare Worker.
- **C#:** comprobación automatizada de versiones y empaquetado Android.
- **Python:** verificación estática de límites de arquitectura.
- **SQL/Supabase:** autenticación, persistencia y políticas existentes.
- **HTML/CSS:** interfaz compartida por la web y Android WebView.

C, C++, Go y C# se ejecutan como herramientas de calidad/release en CI; no son servicios desplegados en Cloudflare ni runtimes del navegador. La app continúa funcionando si los aceleradores opcionales no están disponibles.

## Despliegue web
El Worker está configurado en wrangler.jsonc:
- Nombre: mi-anime
- Entrada: cloudflare/worker.js
- Assets: raíz del repositorio, binding ASSETS
- API: /api/* se enruta primero al Worker
- Fallback SPA para navegación

La publicación requiere desplegar el Worker desde Cloudflare con las credenciales del propietario. Un merge en GitHub no demuestra por sí solo que Cloudflare haya actualizado el sitio.

## APK Android
El módulo Android está en android/. La versión de esta actualización es 1.5.0 (versionCode 6). El workflow Build Mi Anime Android APK genera un APK debug como artefacto; no es una versión firmada de producción ni se instala automáticamente en el dispositivo.

## Supabase y fuentes de vídeo
Se conserva el esquema, las tablas y las políticas actuales de Supabase. No se ejecutan migraciones ni se alteran datos durante las actualizaciones de frontend.
Mux y Cloudinary ya no forman parte del flujo de carga. Los administradores registran enlaces de vídeo compatibles o seleccionan fuentes desde los proveedores del SDK. La reproducción utiliza HTML5 nativo con HLS.js y DASH.js cuando el navegador lo necesita; pCloud continúa pasando por el Worker de Cloudflare. Los enlaces antiguos se mantienen en los registros y conservan compatibilidad cuando el formato lo permite.

## Privacidad y seguridad
- El repositorio debe permanecer privado.
- No subir claves privadas, API secrets ni tokens al repositorio.
- El panel de administración valida permisos en Supabase/RLS; ocultar un botón no constituye autorización.
- No se generan subtítulos automáticamente; se pueden cargar pistas externas compatibles, activar CC y ajustar su sincronización.
- No se deben ejecutar borrados ni cambios de esquema sobre los datos existentes sin una solicitud explícita.
