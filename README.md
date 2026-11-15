# Mi Anime · Aplicación de streaming

Web app responsive con Supabase Auth y base de datos, temporadas y episodios relacionales, Cloudinary para alojar vídeos, enlaces MP4/HLS/Google Drive y reproductor con progreso.

## Publicación
Cloudflare Pages: conectar este repositorio, rama `main`, directorio raíz `/`, comando de build vacío, directorio de salida `/`. El archivo de entrada es `index.html`.

## Base de datos (paso obligatorio)
Ejecuta una vez `database/migration-v2.sql` en Supabase > SQL Editor. La migración conserva `public.series`, sincroniza `name` y `titulo` para corregir el error de columna obligatoria, crea tablas de temporadas, episodios, perfiles, lista e historial, y activa RLS.
No se puede completar este paso desde el conector conectado en esta sesión porque Supabase devolvió un error de permisos al intentar consultar el proyecto. No borres la tabla existente ni ejecutes un DROP.

## Cloudinary
Entra con la cuenta administradora, abre Administración > Vídeos / Cloudinary y configura:
- Cloud name
- Upload preset unsigned (creado en Cloudinary con permiso de carga unsigned)
No uses API Secret en el navegador. Los archivos subidos quedan en la carpeta `mi-anime`. También puedes pegar directamente URL de Cloudinary, MP4/HLS o Google Drive.

## Cuenta administradora
El panel reconoce el correo `castillovictoria652@gmail.com`. El permiso real de escritura se valida en RLS con el JWT; el botón de administración no sustituye las políticas SQL. La cuenta debe existir en Supabase Auth.

## Funciones incluidas
1. Registro de usuario; 2. inicio/cierre de sesión; 3. recuperación de contraseña; 4. perfiles; 5. avatar; 6. búsqueda; 7. filtro por género; 8. orden A-Z/recientes/calificación; 9. catálogo de series; 10. catálogo de películas; 11. ficha de contenido; 12. lista personal; 13. temporadas; 14. episodios numerados; 15. carga Cloudinary; 16. enlaces MP4; 17. HLS; 18. Google Drive preview; 19. reproductor integrado; 20. subtítulos WebVTT; 21. velocidad; 22. calidad HLS cuando la fuente la ofrece; 23. pantalla completa; 24. progreso/seguir viendo; 25. reproducción automática del siguiente episodio; 26. panel admin/estadísticas; 27. CRUD de títulos, temporadas y episodios; 28. listado de perfiles; 29. sincronización de datos con Supabase.

## Límites conocidos
- Los permisos y la migración deben ejecutarse en el proyecto Supabase correcto.
- Cloudinary requiere el Cloud name y Upload preset del propietario.
- Google Drive debe tener permiso “Cualquier persona con el enlace”.
- La lista de usuarios muestra perfiles de la aplicación, no permite modificar contraseñas ni elevar roles de Auth.
- El navegador puede reproducir MP4 y HLS compatible; la reproducción de Drive se realiza en iframe y depende de los permisos del archivo.


## Mux Uploader (subida directa de episodios)
La aplicación incorpora Mux Uploader mediante su componente web CDN y dos Cloudflare Pages Functions:
- `POST /api/mux/create-upload`: valida la sesión del administrador en Supabase y crea una URL de carga directa en Mux.
- `GET /api/mux/upload-status?upload_id=...`: consulta a Mux hasta que el vídeo esté listo y devuelve el Playback ID y la URL HLS.
Los vídeos se suben directamente desde el navegador a Mux; el servidor nunca recibe el archivo.

### Worker de Mux para el alojamiento actual en Cloudflare Workers
Si el sitio está publicado como Worker con `workers.dev` (y no como Cloudflare Pages), crea un segundo Worker independiente llamado, por ejemplo, `mi-anime-mux-api` y copia el contenido completo de `cloudflare/mux-api-worker.js` en su editor. En Settings > Variables and Secrets añade:
- `APP_ORIGIN`: origen exacto de Mi Anime, por ejemplo `https://netflix.castillovictoria652.workers.dev`.
- `SUPABASE_URL`: `https://bwtpanqpjioneorjsnxw.supabase.co`.
- `SUPABASE_ANON_KEY`: la clave publishable/anon pública que ya utiliza la app.
- `MUX_TOKEN_ID` (secret): ID de un Access Token de Mux con permisos Video Read + Write.
- `MUX_TOKEN_SECRET` (secret): secreto de ese Access Token.

Despliega ese Worker y copia su URL `https://...workers.dev`. En Mi Anime abre Administración > Vídeos / Cloudinary, pega la URL en “URL del Worker Mux” y guarda. No pongas el token de Mux en `js/app.js`, HTML ni repositorio, ni lo envíes por el chat. Si el sitio se publica como Cloudflare Pages, también están disponibles las funciones en `functions/api/mux/` y se deben configurar las cuatro variables de entorno indicadas allí.

La carga Mux aparece en el formulario de cada episodio; cuando Mux termina el procesamiento, el enlace HLS se rellena automáticamente. Pulsa Guardar episodio para persistirlo. Se conserva Cloudinary como alternativa. La URL pública de reproducción es `https://stream.mux.com/{PLAYBACK_ID}.m3u8`.
