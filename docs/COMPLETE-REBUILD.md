# Mi Anime — reconstrucción integral

## Objetivo y criterio de migración

La reconstrucción se realiza en una rama separada y conserva el proyecto Supabase actual. No se recrean usuarios, no se cambian contraseñas, no se eliminan tablas ni se reemplazan políticas RLS. Los módulos actuales de catálogo, proveedores y reproducción se mantienen como contratos de compatibilidad durante la sustitución gradual de la interfaz.

## Páginas independientes

La aplicación dispone de rutas profundas independientes para inicio, autenticación, anime, series, películas, lista, historial, ficha, episodios, reproductor, perfil y administración. El router mantiene el estado de navegación con History API y permite abrir enlaces profundos directamente. Los filtros, géneros, orden y carruseles permanecen dentro de la página donde se usan; navegar a otra sección cambia la ruta.

| Página | Ruta | Acceso |
|---|---|---|
| Inicio | / | Sesión o invitado |
| Cuenta | /login | Público |
| Anime | /anime | Sesión o invitado |
| Series de TV | /series | Sesión o invitado |
| Películas | /peliculas | Sesión o invitado |
| Mi lista | /mi-lista | Cuenta |
| Historial | /historial | Sesión o invitado |
| Ficha de anime | /anime/:id | Sesión o invitado |
| Ficha de serie | /series/:id | Sesión o invitado |
| Ficha de película | /peliculas/:id | Sesión o invitado |
| Temporadas/episodios | /episodios/:seriesId | Sesión o invitado |
| Reproductor de episodios | /watch/:episodeId | Sesión o invitado |
| Reproductor de películas | /watch/movie/:movieId | Sesión o invitado |
| Perfil | /perfil | Cuenta |
| Administración | /admin | Administrador |

Cloudflare está configurado con fallback SPA, por lo que estas rutas se sirven desde el mismo despliegue sin crear copias independientes del runtime. La clasificación anime/series se guarda en la columna aditiva `series.media_category`; la migración `database/migrations/20261120_add_media_category.sql` conserva los títulos existentes y clasifica los registros heredados como anime (las películas permanecen como películas). Debe aplicarse en Supabase antes de habilitar el nuevo selector de categoría en administración.

## Subdominios

El mapa futuro se encuentra en `config/subwebs.json`. Los nombres previstos son www, cuenta, anime, series, peliculas, lista, historial, episodios, ver, perfil y admin. No se activan todavía: el dominio personalizado y el acceso DNS no se han confirmado. Además, Supabase JS almacena por defecto la sesión en el almacenamiento del origen; por tanto, una sesión no se comparte automáticamente entre subdominios. Antes de activar DNS se implementará y probará almacenamiento compartido seguro (cookie de dominio con atributos adecuados o un puente de sesión revisado), incluyendo renovación y cierre de sesión.

## Autenticación y persistencia

Se conserva Supabase Auth y el flujo existente de sesión persistente. Las cuentas actuales continúan siendo válidas. El acceso de invitado se mantiene como modo separado, sin crear una cuenta ficticia ni escribir datos personales de invitado en la cuenta de otra persona. Las páginas privadas redirigen a la autenticación si no hay sesión válida.

## Funciones que deben permanecer compatibles

- Catálogos separados de anime y series de TV, además de películas, con clasificación persistida y migración aditiva.
- Catálogo y metadatos AniList/MyAnimeList.
- Fuentes de episodios de anime intercambiables desde el panel de administración: AllManga, AnimeParadise, Anikoto, MegaPlay y Gogoanime; búsqueda automática paralela o selección manual. La preferencia seleccionada se conserva en el navegador de administración.
- MangaDex se mantiene como proveedor de manga, no como fuente de vídeo.
- El catálogo de películas y series de TV conserva sus fuentes de reproducción propias (pCloud, Mux, Cloudinary, enlaces directos y proveedores de almacenamiento ya admitidos). El SDK de anime no aporta proveedores de reproducción de películas/series de TV; para automatizar esos catálogos se requieren servicios con derechos de distribución y sus APIs/credenciales. No se marca como completa una cobertura que no se haya verificado.
- Extracción Blogger habilitada por el Worker. La disponibilidad, idioma, doblaje y subtítulos varían por proveedor; la búsqueda automática reúne resultados, no garantiza que todos los episodios de una obra estén disponibles.
- pCloud como una fuente más dentro del reproductor Video.js/HTML5 unificado.
- Reproducción HLS, selección de calidad cuando esté disponible, subtítulos externos, sincronización CC, pantalla completa, recuperación y reanudación.
- Temporadas, episodios, lista personal, historial y progreso.
- Panel de administración, carga de medios, Mux/Cloudinary y diagnósticos.
- Compatibilidad Android WebView, puente nativo, caché offline y Rust/WASM opcional.

## Despliegue y seguridad

Esta rama no cambia producción. El PR debe pasar las verificaciones de JavaScript, Worker, Rust y contratos multi-lenguaje, además de pruebas manuales de login, rutas profundas y reproducción en navegador y Android. Un merge de GitHub no se considera despliegue; Cloudflare requiere su propio workflow/credenciales. No se ejecutarán migraciones destructivas de base de datos.
