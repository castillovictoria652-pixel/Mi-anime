# Arquitectura integrada de Mi Anime

## Capas y responsabilidades

- **JavaScript (web):** coordina la interfaz, autenticación, catálogo, datos, búsqueda, selección de fuentes y el ciclo de reproducción. Es el punto de unión entre los módulos.
- **Rust compilado a WebAssembly:** ejecuta operaciones de procesamiento compartidas con la web: clasificación de fuentes multimedia, normalización de búsquedas y análisis de manifiestos HLS. JavaScript mantiene una alternativa cuando WebAssembly no está disponible.
- **Kotlin (Android):** aloja la web dentro de Android WebView y expone el puente nativo MiAnimeAndroid. El puente informa capacidades de Android, mantiene la pantalla activa durante la reproducción y permite gestionar orientación nativa.
- **HTML5 + Video.js:** HTML5 realiza la reproducción y decodificación compatible con el dispositivo; Video.js administra controles, estados y calidad. Rust no decodifica video.

## Flujo coordinado

1. La interfaz JavaScript recibe la acción del usuario.
2. JavaScript consulta Rust/WASM para normalizar búsquedas, clasificar fuentes o analizar HLS cuando corresponde.
3. JavaScript prepara la fuente y entrega la reproducción a Video.js/HTML5; los proveedores externos compatibles siguen usando su reproductor incrustado.
4. En Android, el mismo JavaScript notifica al puente Kotlin el estado de reproducción para mantener la pantalla encendida.
5. Si WASM no carga o una fuente no permite leer su manifiesto por CORS, la reproducción continúa con la ruta JavaScript habitual.

## Android

El proyecto nativo mantenible está en android/ y usa Kotlin. El APK de depuración se construye con el workflow Build Mi Anime Android APK. El ZIP histórico MiAnime-WebView-Android.zip contiene una versión Java anterior y no es la fuente Kotlin actual.

## Restricciones respetadas

- No se implementa procesamiento de subtítulos.
- Rust no sustituye a HTML5 ni a Video.js y no decodifica video.
- La web y Android comparten la lógica de aplicación; Kotlin aporta solamente las capacidades nativas de Android.
