# Arquitectura integrada de Mi Anime

## Prioridad de ejecución

La aplicación utiliza JavaScript y Kotlin como capas principales. Rust/WebAssembly es un acelerador especializado, no un requisito para que la app funcione.

- **JavaScript (web y lógica compartida):** interfaz, navegación, catálogo, búsqueda, filtros, perfiles, autenticación Supabase, historial, selección de fuentes, coordinación de Video.js/HTML5, reintentos y diagnóstico. Las tareas ligeras y frecuentes se mantienen aquí para evitar llamadas WASM innecesarias.
- **Kotlin (Android nativo):** ciclo de vida de la Activity y WebView, orientación, barras del sistema/pantalla inmersiva, pantalla activa durante reproducción, pantalla completa nativa, capacidades del dispositivo y navegación atrás. La capa nativa ejecuta las tareas que dependen del sistema operativo Android.
- **Rust + WebAssembly (solo trabajo pesado):** análisis intensivo de manifiestos HLS/DASH y procesamiento de metadatos multimedia voluminosos cuando la descarga/CORS lo permiten. No interviene en búsquedas normales, clasificación simple de URL, navegación, autenticación ni decodificación de vídeo.
- **HTML5 + Video.js:** reproducción y controles. Rust no decodifica ni reproduce; Kotlin no duplica el motor web.

## Flujo

1. JavaScript inicia la app inmediatamente y mantiene la experiencia completa disponible sin esperar a WASM.
2. JavaScript resuelve URLs, normaliza búsquedas y gestiona el catálogo localmente.
3. Kotlin recibe únicamente operaciones nativas explícitas desde JavaScript: mantener pantalla activa, orientación y modo inmersivo; gestiona además el ciclo de vida de WebView.
4. Rust se invoca únicamente para analizar manifiestos multimedia grandes o complejos. Si WASM no está disponible o CORS impide leer el manifiesto, la reproducción normal continúa.
5. HTML5/Video.js reciben la fuente y gestionan la reproducción.
6. El Service Worker versiona el shell para evitar que la web conserve recursos antiguos tras una actualización.

## Diagnóstico y resiliencia

- `window.MiAnimePlatform` describe la versión y capacidades de Kotlin/Android.
- `window.MiAnimeRuntime` informa si Rust/WASM está disponible; no determina si la app puede funcionar.
- `window.MiAnimeDiagnostics()` devuelve el estado técnico de plataforma, motor, conectividad y viewport.
- La app debe seguir operativa con JavaScript + HTML5 aunque Kotlin no exista (web) o Rust/WASM no cargue.

## Límites

- No añadir subtítulos ni controles de subtítulos.
- No utilizar Rust para tareas ligeras que JavaScript resuelve con menor sobrecarga.
- No mover autenticación ni reglas del catálogo a Kotlin.
- No permitir que llamadas del puente Android concedan privilegios o expongan secretos.
- La disponibilidad de reproducción depende del formato, WebView/navegador, CORS y restricciones del proveedor.

## Integración tipada y automatización
- **TypeScript:** define y valida los contratos compartidos entre la app JavaScript, el puente Kotlin y el estado del motor Rust. Se compila a `js/platform-contracts.js`, que es consumido en tiempo de ejecución por web y APK; no se ejecuta un segundo runtime ni se duplica la lógica de reproducción.
- **Python:** se usa en CI como herramienta de verificación estática de los límites entre lenguajes, versiones del puente, artefactos WASM, migraciones y exclusión de secretos/subtítulos. No se envía al navegador ni se ejecuta dentro del APK.
- **SQL / Supabase:** mantiene el modelo relacional y las políticas de acceso ya definidas en `database/`; JavaScript usa el cliente Supabase existente. Las migraciones se revisan y versionan, pero no se aplican automáticamente desde CI.
- **HTML5/CSS:** constituyen la capa de presentación compartida por web y Android WebView.
- **Estado integrado:** `window.MiAnimeIntegrationStatus()` y `window.MiAnimeDiagnostics()` exponen estado técnico sin credenciales ni tokens.
