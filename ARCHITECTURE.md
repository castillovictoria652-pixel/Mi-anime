# Arquitectura integrada de Mi Anime

## Responsabilidades

- **JavaScript (aplicación):** coordina autenticación, catálogo, perfiles, búsqueda, datos, selección de fuentes, reproducción, estado sin conexión y comunicación entre capas. Mantiene una ruta alternativa para que la aplicación no dependa de que WASM o el puente Android estén disponibles.
- **Rust + WebAssembly (procesamiento):** clasifica fuentes y formatos multimedia, normaliza consultas y analiza metadatos de listas HLS. El analizador reconoce variantes, ancho de banda, resolución, códecs, FPS, segmentos, duración, tipo de lista y metadatos de secuencia. No descarga, descifra, transcodifica ni reproduce videos.
- **Kotlin (Android nativo):** hospeda la web en WebView, informa capacidades/versiones del dispositivo, gestiona orientación, pantalla activa, pantalla completa nativa y ciclo de vida. La capa nativa mantiene bloqueado el contenido mixto y cancela conexiones TLS inválidas.
- **HTML5 + Video.js:** HTML5/WebView realizan la reproducción y decodificación que soporta el dispositivo; Video.js ofrece la interfaz y los controles. Los proveedores externos conservan sus reproductores incrustados cuando la fuente lo requiere.

## Coordinación

1. JavaScript arranca inmediatamente con un motor de respaldo y carga Rust/WASM en paralelo.
2. Cuando WASM está listo, sustituye el motor de respaldo sin interrumpir el catálogo ni la navegación.
3. JavaScript consulta Rust para clasificar fuentes y analizar manifiestos cuando el navegador permite acceder al contenido.
4. JavaScript entrega la fuente apropiada a HTML5/Video.js o al reproductor incrustado del proveedor.
5. En Android, el puente Kotlin aporta las capacidades nativas. En web, esas llamadas se omiten de forma segura.
6. El Service Worker actualiza el shell de la aplicación, conserva recursos esenciales y ofrece una ruta de red primero para navegación y una estrategia de caché con actualización en segundo plano para recursos estáticos.

## Diagnóstico y resiliencia

- window.MiAnimeRuntime indica si el motor Rust está activo o si se está usando el respaldo JavaScript.
- window.MiAnimeDiagnostics() devuelve un resumen técnico de plataforma, motor, conectividad y viewport.
- Los eventos mianime:rust-ready, mianime:rust-fallback y mianime:update-ready permiten observar cambios de estado.
- La clasificación y normalización esenciales siguen disponibles aunque el módulo WASM no cargue.
- Los tests de Rust validan clasificación de URLs, normalización de consultas y análisis de manifiestos HLS.

## Límites respetados

- No se añaden subtítulos ni controles de subtítulos.
- Rust no sustituye al decodificador HTML5 ni a Video.js.
- Kotlin no duplica la lógica del catálogo ni la autenticación.
- La web y Android comparten la aplicación; Kotlin solo añade funciones nativas.
- La disponibilidad de reproducción depende del formato, del navegador, de CORS y de las restricciones del proveedor de la fuente.
