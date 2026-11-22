# Arquitectura integral de Mi Anime 2.0

## Producto y experiencia
La misma interfaz HTML/CSS/JavaScript se entrega en la web y dentro del APK Android mediante WebView. La nueva hoja visual experience.css define el sistema cinematográfico Midnight: fondos azul noche, superficies azul tinta, acentos violeta/cian, tarjetas con profundidad, portada y controles adaptables. No se duplican pantallas entre web y Android; las adaptaciones móviles se resuelven con CSS responsive y las funciones del dispositivo permanecen en Kotlin.

## Responsabilidades por tecnología
- HTML5 + CSS: estructura semántica, diseño visual, responsive, navegación, fichas, catálogo, administración y reproductor.
- JavaScript: runtime principal del producto: navegación, catálogo, filtros, búsqueda, perfiles, autenticación Supabase, historial, selección de fuentes, coordinación del motor HTML5 nativo con HLS.js/DASH.js y reintentos, reintentos y diagnóstico.
- TypeScript: contratos tipados entre JavaScript, el puente Android y el estado de los motores. Se compila a js/platform-contracts.js, consumido realmente por la app.
- Kotlin: ciclo de vida Android/WebView, orientación, modo inmersivo, pantalla activa, navegación atrás y puente nativo con capacidades verificadas.
- Rust + WebAssembly: análisis intensivo de manifiestos HLS/DASH y metadatos multimedia voluminosos. No decodifica ni reproduce vídeo y no interviene en operaciones ligeras.
- C: guardia nativa de URLs de medios para validar esquemas HTTP/HTTPS y rechazar esquemas ejecutables o de datos en las comprobaciones nativas.
- C++: planificador nativo de rendiciones que selecciona una calidad dentro del presupuesto de ancho de banda, reservando margen para evitar cambios agresivos. Se compila y prueba en CI; no sustituye el selector de calidad del proveedor HLS.
- Go: verificador de contratos de despliegue que comprueba nombre/entrada del Worker, binding de assets y orden de rutas API.
- C#: verificador de release que comprueba consistencia de versión APK/puente, carga de la hoja visual y versionado de caché.
- Python: auditor estático de arquitectura y límites entre componentes en CI.
- SQL + Supabase: persistencia, autenticación y políticas existentes. Se añade el idioma de subtítulos a los episodios; no se alteran las filas ni las políticas de acceso.
- Cloudflare Worker: enruta las API existentes y entrega el frontend estático. Go y C# son herramientas de ingeniería/validación, no servicios backend publicados en Cloudflare.

## Flujo de ejecución
1. JavaScript inicia la experiencia sin esperar a motores opcionales.
2. TypeScript valida el contrato del puente Kotlin y expone el estado integrado.
3. Kotlin ejecuta capacidades Android; en navegador web se utiliza el fallback web.
4. Rust analiza manifiestos complejos cuando los datos y CORS lo permiten; JavaScript mantiene la alternativa.
5. El motor HTML5 nativo reproduce el medio; HLS.js y DASH.js adaptan los manifiestos cuando el navegador lo necesita. C y C++ aportan utilidades nativas de validación y planificación, compiladas y probadas en CI.
6. Go valida la configuración de entrega del Worker; C# valida el paquete/versión Android; Python valida límites arquitectónicos.
7. Service Worker v36 invalida la caché anterior y precarga la nueva hoja visual, contratos TypeScript y runtime WASM.

## Garantías y límites
- Web y APK consumen los mismos recursos frontend; Kotlin aporta las funciones nativas del APK.
- Si Rust/WASM no carga, el catálogo y la reproducción normal continúan con JavaScript/HTML5.
- C/C++/Go/C# se ejecutan en las comprobaciones automatizadas; no se afirma que sean runtimes desplegados en el navegador.
- Se conserva el panel administrativo y el acceso de usuarios existentes.
- Los episodios pueden guardar un enlace público de subtítulos externos (.srt o .vtt) alojados en pCloud; el reproductor los carga mediante el Worker y permite activarlos o desactivarlos. No se generan subtítulos automáticamente.
- No se ejecutan SQL, borrados, cambios de esquema ni operaciones destructivas en Supabase.
- Ningún secreto de Supabase o Cloudflare debe quedar en código frontend.
