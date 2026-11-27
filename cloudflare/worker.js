import {
  HttpClient, FetchTransport, AllmangaProvider, GogoanimeProvider, MangadexProvider,
  AnimeParadiseProvider, AnikotoProvider, MegaPlayProvider,
  AnilistMeta, MalMeta, MappingClient, BloggerExtractor
} from "anime-sdk";

const APP_ORIGIN = "https://netflix.castillovictoria652.workers.dev";
const APP_ORIGINS = new Set([APP_ORIGIN, "https://mi-anime.castillovictoria652.workers.dev"]);


const sdkHttp = new HttpClient({ timeoutMs: 25000, transport: new FetchTransport() });
const SDK_CACHE_MAX_ENTRIES = 500;
const sdkCacheStore = new Map();
const sdkCache = {
  get: async key => {
    const entry = sdkCacheStore.get(key);
    if (!entry || entry.expiresAt <= Date.now()) { sdkCacheStore.delete(key); return undefined; }
    sdkCacheStore.delete(key);
    sdkCacheStore.set(key, entry);
    return entry.value;
  },
  set: async (key, value, ttlMs = 5 * 60 * 1000) => {
    sdkCacheStore.delete(key);
    while (sdkCacheStore.size >= SDK_CACHE_MAX_ENTRIES) {
      const oldestKey = sdkCacheStore.keys().next().value;
      if (oldestKey === undefined) break;
      sdkCacheStore.delete(oldestKey);
    }
    sdkCacheStore.set(key, { value, expiresAt: Date.now() + Math.max(1000, ttlMs) });
  }
};
const sdkProviders = new Map([
  // Fuentes de anime intercambiables. El cliente puede consultar una o varias.
  ["allmanga", new AllmangaProvider(sdkHttp)],
  ["animeparadise", new AnimeParadiseProvider(sdkHttp)],
  ["anikoto", new AnikotoProvider(sdkHttp)],
  ["megaplay", new MegaPlayProvider(sdkHttp)],
  ["gogoanime", new GogoanimeProvider(sdkHttp)],
  // MangaDex se conserva como fuente de manga, no como proveedor de vídeo.
  ["mangadex", new MangadexProvider(sdkHttp)]
]);
const sdkMapping = new MappingClient(sdkHttp, { cache: sdkCache });
const sdkMetaProviders = new Map([
  ["anilist", new AnilistMeta(sdkHttp, { mappingClient: sdkMapping, cache: sdkCache })],
  ["mal", new MalMeta(sdkHttp, { mappingClient: sdkMapping, cache: sdkCache })]
]);
const bloggerExtractor = new BloggerExtractor(sdkHttp);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Vary": "Origin"
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Runtime JASSUB empaquetado: worker y WASM se sirven bajo el mismo origen.
    if (url.pathname.startsWith("/jassub-assets/")) {
      if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405 });
      const asset = url.pathname.slice("/jassub-assets/".length);
      const allowed = new Set(["worker.js", "jassub-worker.js", "jassub-worker.wasm", "jassub-worker-modern.wasm"]);
      if (!allowed.has(asset)) return new Response("Not Found", { status: 404 });
      try {
        const packagePath = { "worker.js": "assets/worker.js", "jassub-worker.js": "assets/jassub-worker.js", "jassub-worker.wasm": "assets/jassub-worker.wasm", "jassub-worker-modern.wasm": "assets/jassub-worker-modern.wasm" }[asset];
        const upstream = await fetch("https://cdn.jsdelivr.net/npm/@scrpr/jassub@2.5.14-zimuzoo.2/" + packagePath, {
          method: request.method,
          headers: { "Accept": "*/*" },
          cf: { cacheTtl: 86400, cacheEverything: true }
        });
        if (!upstream.ok) return new Response("JASSUB asset unavailable", { status: upstream.status });
        const headers = new Headers();
        const type = upstream.headers.get("Content-Type");
        if (type) headers.set("Content-Type", type);
        else headers.set("Content-Type", asset.endsWith(".js") ? "text/javascript; charset=utf-8" : "application/wasm");
        headers.set("Cache-Control", "public, max-age=86400, s-maxage=604800");
        headers.set("X-Content-Type-Options", "nosniff");
        return new Response(request.method === "HEAD" ? null : upstream.body, { status: 200, headers });
      } catch (error) {
        return new Response("No se pudo obtener el recurso JASSUB: " + (error?.message || "error"), { status: 502 });
      }
    }

    if (url.pathname === "/api/pcloud-stream") {
      const origin = request.headers.get("Origin") || "";
      if (origin && !APP_ORIGINS.has(origin)) return json({ error: "Origen no autorizado." }, 403);
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": origin || APP_ORIGIN,
            "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
            "Access-Control-Allow-Headers": "Range, If-Range, Accept, Content-Type",
            "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, Content-Type, ETag, Last-Modified",
            "Access-Control-Max-Age": "86400",
            "Vary": "Origin"
          }
        });
      }
      if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Método no permitido." }, 405);

      const code = url.searchParams.get("code") || "";
      const fileid = url.searchParams.get("fileid") || "";
      if (!/^[a-zA-Z0-9_-]{8,120}$/.test(code)) return json({ error: "El código del enlace pCloud no es válido." }, 400);
      if (fileid && !/^\d{5,20}$/.test(fileid)) return json({ error: "El fileid de pCloud no es válido." }, 400);

      try {
        const range = request.headers.get("Range");
        const upstreamHeaders = new Headers({
          "Referer": "https://my.pcloud.com/",
          "Accept": "video/mp4,video/*;q=0.9,*/*;q=0.8"
        });
        if (range) upstreamHeaders.set("Range", range);
        const ifRange = request.headers.get("If-Range");
        if (ifRange) upstreamHeaders.set("If-Range", ifRange);

        // Probar primero la variante de vídeo y después el enlace público de descarga.
        // Algunos archivos devuelven una variante de vídeo válida pero un host 410.
        const linkMethods = ["getpubvideolinks", "getpublinkdownload"];
        let upstream = null;
        let lastStatus = 0;
        let lastError = "";

        for (const method of linkMethods) {
          const apiUrl = new URL("https://api.pcloud.com/" + method);
          apiUrl.searchParams.set("code", code);
          if (fileid) apiUrl.searchParams.set("fileid", fileid);
          const apiResponse = await fetch(apiUrl.toString(), {
            headers: { "Referer": "https://my.pcloud.com/" }
          });
          const payload = await apiResponse.json();
          if (!apiResponse.ok || payload.result !== 0) {
            lastError = payload.error || (method + " no pudo generar el enlace.");
            lastStatus = apiResponse.status || 502;
            continue;
          }

          // pCloud's download API returns a short-lived dwltag cookie. Without it,
          // the download host may return an HTML error page instead of the video.
          const pcloudHeaders = new Headers(upstreamHeaders);
          if (payload.dwltag) pcloudHeaders.set("Cookie", "dwltag=" + payload.dwltag);

          let candidates = [];
          if (Array.isArray(payload.variants)) {
            candidates = payload.variants.slice().sort((a, b) => Number(!!a.isoriginal) - Number(!!b.isoriginal) || Number(b.height || 0) - Number(a.height || 0));
          } else if (payload.path && Array.isArray(payload.hosts)) {
            candidates = [payload];
          } else if (payload.downloadlink) {
            // Some pCloud shares return a direct temporary URL instead of hosts + path.
            candidates = [{ downloadlink: payload.downloadlink, hosts: [] }];
          }

          for (const candidate of candidates) {
            if (candidate.downloadlink) {
              const direct = await fetch(candidate.downloadlink, {
                method: request.method,
                headers: pcloudHeaders,
                redirect: "follow"
              });
              const directType = (direct.headers.get("Content-Type") || "").toLowerCase();
              const directErrorPage = directType.startsWith("text/") || directType.includes("application/json") || directType.includes("application/xml");
              if ((direct.status === 200 || direct.status === 206) && !directErrorPage) {
                upstream = direct;
                break;
              }
              lastStatus = direct.status;
              lastError = "pCloud devolvió HTTP " + direct.status + " en el enlace temporal.";
              try { await direct.body?.cancel(); } catch (_) {}
              continue;
            }
            if (!candidate.path || !Array.isArray(candidate.hosts) || !candidate.hosts.length) continue;
            // Mantener el contrato de hosts y lanzar las peticiones en paralelo:
            // así no se suma la latencia de cada host lento o caído.
            const controllers = [];
            const attempts = [];
            for (const host of candidate.hosts) {
              attempts.push((async () => {
                const hostname = String(host || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
                const path = String(candidate.path || "");
                if (!hostname || !path.startsWith("/")) throw new Error("Host o ruta pCloud no válidos.");
                const controller = new AbortController();
                controllers.push(controller);
                const response = await fetch("https://" + hostname + path, {
                  method: request.method,
                  headers: pcloudHeaders,
                  redirect: "follow",
                  signal: controller.signal
                });
                const contentType = (response.headers.get("Content-Type") || "").toLowerCase();
                const looksLikeErrorPage = contentType.startsWith("text/") || contentType.includes("application/json") || contentType.includes("application/xml") || contentType.includes("text/xml");
                if ((response.status === 200 || response.status === 206) && !looksLikeErrorPage) {
                  return { response, controller };
                }
                lastStatus = response.status;
                lastError = "pCloud host " + host + " devolvió HTTP " + response.status + ".";
                try { await response.body?.cancel(); } catch (_) {}
                throw new Error(lastError);
              })());
            }
            try {
              // Resolver con el primer host válido sin depender de Promise.any.
              const winner = await new Promise((resolve, reject) => {
                let remaining = attempts.length;
                let settled = false;
                for (const attempt of attempts) {
                  attempt.then(value => {
                    if (settled) return;
                    settled = true;
                    resolve(value);
                  }, error => {
                    lastError = error?.message || "No se pudo contactar el servidor de pCloud.";
                    remaining -= 1;
                    if (remaining === 0 && !settled) reject(error);
                  });
                }
              });
              upstream = winner.response;
              for (const controller of controllers) {
                if (controller !== winner.controller) controller.abort();
              }
              break;
            } catch (_) {
              // Si todos los hosts de esta variante fallan, probar la siguiente variante.
            }
          }
          if (upstream) break;
        }

        if (!upstream) {
          return json({
            error: lastError || "pCloud no entregó el vídeo desde sus servidores.",
            upstream_status: lastStatus || null
          }, 502);
        }

        const headers = new Headers({
          "Access-Control-Allow-Origin": APP_ORIGIN,
          "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, Content-Type, ETag, Last-Modified",
          "Cache-Control": "no-store",
          "Content-Disposition": "inline",
          "X-Content-Type-Options": "nosniff",
          "Vary": "Origin"
        });
        for (const name of ["Content-Length", "Content-Range", "Accept-Ranges", "ETag", "Last-Modified"]) {
          const value = upstream.headers.get(name);
          if (value) headers.set(name, value);
        }
        const upstreamType = (upstream.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
        // pCloud download hosts commonly label valid MP4 streams as application/octet-stream.
        // This endpoint is only used for pCloud video shares.
        if (upstreamType.startsWith("video/") || upstreamType === "application/vnd.apple.mpegurl" || upstreamType === "application/x-mpegurl") {
          headers.set("Content-Type", upstreamType);
        } else if (!upstreamType || upstreamType === "application/octet-stream" || upstreamType === "binary/octet-stream") {
          // pCloud suele servir los MP4 como octet-stream; los convertimos solo en ese caso conocido.
          headers.set("Content-Type", "video/mp4");
        } else {
          return json({ error: "pCloud devolvió un formato no compatible: " + upstreamType }, 502);
        }
        if (upstream.status === 206 && !headers.has("Content-Range")) {
          return json({ error: "pCloud devolvió una respuesta parcial sin Content-Range válido." }, 502);
        }
        return new Response(request.method === "HEAD" ? null : upstream.body, {
          status: upstream.status,
          statusText: upstream.statusText,
          headers
        });
      } catch (error) {
        return json({ error: "No se pudo transmitir el vídeo desde pCloud: " + (error?.message || "error desconocido") }, 502);
      }
    }

    if (url.pathname === "/api/pcloud-subtitle") {
      const origin = request.headers.get("Origin") || "";
      if (origin && !APP_ORIGINS.has(origin)) return json({ error: "Origen no autorizado." }, 403);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": APP_ORIGIN, "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", "Vary": "Origin"
      }});
      if (request.method !== "GET") return json({ error: "Método no permitido." }, 405);
      const code = url.searchParams.get("code") || "", fileid = url.searchParams.get("fileid") || "";
      if (!/^[a-zA-Z0-9_-]{8,120}$/.test(code) || (fileid && !/^\d{5,20}$/.test(fileid))) return json({ error: "El enlace público del subtítulo no es válido." }, 400);
      try {
        const apiUrl = new URL("https://api.pcloud.com/getpublinkdownload");
        apiUrl.searchParams.set("code", code); if (fileid) apiUrl.searchParams.set("fileid", fileid);
        const apiResponse = await fetch(apiUrl.toString(), { headers: { "Referer": "https://my.pcloud.com/" } });
        const payload = await apiResponse.json();
        if (!apiResponse.ok || payload.result !== 0) return json({ error: payload.error || "pCloud no pudo abrir el subtítulo." }, 502);
        const subtitleHeaders = {
          "Referer": "https://my.pcloud.com/",
          "Accept": "text/plain,text/*,application/octet-stream,*/*",
          // pCloud requires the short-lived dwltag cookie returned by getpublinkdownload.
          ...(payload.dwltag ? { "Cookie": "dwltag=" + payload.dwltag } : {})
        };
        if (payload.downloadlink) {
          const direct = await fetch(payload.downloadlink, { headers: subtitleHeaders, redirect: "follow" });
          if (!direct.ok) return json({ error: "pCloud devolvió HTTP " + direct.status + " al descargar el subtítulo." }, 502);
          const body = await direct.text();
          if (new TextEncoder().encode(body).byteLength > 8 * 1024 * 1024) return json({ error: "El subtítulo supera el límite de 8 MB." }, 413);
          if (!body.trim() || /^\s*(?:<!doctype html|<html|\{\s*"result")/i.test(body)) return json({ error: "pCloud no entregó el contenido del archivo." }, 502);
          return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": APP_ORIGIN, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Vary": "Origin" } });
        }
        if (payload.path && Array.isArray(payload.hosts)) {
          let lastHostStatus = 0;
          for (const host of payload.hosts) {
            const hostname = String(host || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
            if (!hostname || !String(payload.path).startsWith("/")) continue;
            try {
              const upstream = await fetch("https://" + hostname + payload.path, { headers: subtitleHeaders, redirect: "follow" });
              lastHostStatus = upstream.status;
              if (!upstream.ok) { try { await upstream.body?.cancel(); } catch (_) {} continue; }
              const body = await upstream.text(), type = (upstream.headers.get("Content-Type") || "").toLowerCase();
              if (new TextEncoder().encode(body).byteLength > 8 * 1024 * 1024) return json({ error: "El subtítulo supera el límite de 8 MB." }, 413);
              if (type.includes("text/html") || type.includes("application/json") || !body.trim()) continue;
              return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": APP_ORIGIN, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Vary": "Origin" } });
            } catch (_) { continue; }
          }
          return json({ error: "Los servidores de descarga de pCloud rechazaron el archivo.", upstream_status: lastHostStatus || null }, 502);
        }
        return json({ error: "pCloud no entregó el archivo .srt o .vtt. Comprueba que sea público." }, 502);
      } catch (error) {
        return json({ error: "No se pudo descargar el subtítulo desde pCloud: " + (error?.message || "error desconocido") }, 502);
      }
    }

    if (url.pathname === "/api/pcloud-video") {
      const origin = request.headers.get("Origin") || "";
      if (origin && !APP_ORIGINS.has(origin)) return json({ error: "Origen no autorizado." }, 403);
      if (request.method !== "GET") return json({ error: "Método no permitido." }, 405);

      const code = url.searchParams.get("code") || "";
      const fileid = url.searchParams.get("fileid") || "";
      if (!/^[a-zA-Z0-9_-]{8,120}$/.test(code) || (fileid && !/^\d{5,20}$/.test(fileid))) {
        return json({ error: "Se requiere un código público válido y, si el enlace es de carpeta, un fileid válido." }, 400);
      }
      try {
        const apiUrl = new URL("https://api.pcloud.com/getpubvideolinks");
        apiUrl.searchParams.set("code", code);
        if (fileid) apiUrl.searchParams.set("fileid", fileid);
        const response = await fetch(apiUrl.toString(), { headers: { "Referer": "https://my.pcloud.com/" } });
        const payload = await response.json();
        if (!response.ok || payload.result !== 0) {
          return json({ error: payload.error || "pCloud no pudo generar el enlace.", pcloud_code: payload.result ?? null }, 502);
        }
        return json({ variants: (payload.variants || []).map(v => ({
          width: v.width || 0, height: v.height || 0, duration: v.duration || 0,
          isoriginal: !!v.isoriginal, hosts: v.hosts || [], expires: v.expires || null
        })) });
      } catch (error) {
        return json({ error: "No se pudo conectar con pCloud: " + (error?.message || "error desconocido") }, 502);
      }
    }




    // Proxy de reproducción limitado a dominios de proveedores conocidos. No acepta
    // destinos arbitrarios, IPs privadas ni cabeceras sensibles.
    if (url.pathname === "/api/media-proxy") {
      const origin = request.headers.get("Origin") || "";
      if (origin && !APP_ORIGINS.has(origin)) return json({ error: "Origen no autorizado." }, 403);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": origin || url.origin, "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "Range, If-Range, Accept", "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, Content-Type, ETag",
        "Vary": "Origin"
      }});
      if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Método no permitido." }, 405);
      const allowedHosts = ["allanime.day","allmanga.to","wixstatic.com","wixmp.com","mp4upload.com","fast4speed.rsvp","googlevideo.com","sharepoint.com","1drv.ms","1drv.com","anineko.to","megaplay.buzz","anikototv.to","anikotoapi.site","animeparadise.moe","stream.animeparadise.moe","mangadex.org","uploads.mangadex.org","weebcentral.com","mangapill.com"];
      const allowed = host => allowedHosts.some(domain => host === domain || host.endsWith("." + domain));
      const validTarget = value => {
        try { const target = new URL(value); return target.protocol === "https:" && !target.username && !target.password && (!target.port || target.port === "443") && allowed(target.hostname.toLowerCase()) ? target : null; }
        catch { return null; }
      };
      const target = validTarget(url.searchParams.get("url") || "");
      if (!target) return json({ error: "El dominio de la fuente no está permitido." }, 403);
      let customHeaders = {};
      const encodedHeaders = url.searchParams.get("h") || "";
      if (encodedHeaders.length > 5000) return json({ error: "Cabeceras demasiado extensas." }, 400);
      if (encodedHeaders) {
        try {
          const bytes = Uint8Array.from(atob(encodedHeaders), char => char.charCodeAt(0));
          const parsed = JSON.parse(new TextDecoder().decode(bytes));
          for (const [key, value] of Object.entries(parsed || {})) {
            const name = key.toLowerCase();
            if (["referer","origin","user-agent","accept"].includes(name) && typeof value === "string" && value.length <= 1000 && !/[\r\n]/.test(value)) customHeaders[key] = value;
          }
        } catch { return json({ error: "Cabeceras codificadas no válidas." }, 400); }
      }
      const headers = new Headers(customHeaders);
      headers.set("Accept", request.headers.get("Accept") || headers.get("Accept") || "*/*");
      const range = request.headers.get("Range"), ifRange = request.headers.get("If-Range");
      if (range) headers.set("Range", range);
      if (ifRange) headers.set("If-Range", ifRange);
      try {
        let current = target, upstream;
        for (let hop = 0; hop < 5; hop++) {
          upstream = await fetch(current.href, { method: request.method, headers, redirect: "manual", signal: request.signal });
          if (![301,302,303,307,308].includes(upstream.status)) break;
          const location = upstream.headers.get("Location");
          if (!location || hop === 4) return json({ error: "Demasiadas redirecciones de la fuente." }, 502);
          const next = validTarget(new URL(location, current).href);
          if (!next) return json({ error: "La fuente redirigió a un dominio no permitido." }, 403);
          current = next;
        }
        if (!upstream || upstream.status >= 500) return json({ error: "El servidor de vídeo no está disponible." }, 502);
        const responseHeaders = new Headers();
        for (const name of ["Accept-Ranges","Content-Length","Content-Range","Content-Type","ETag","Last-Modified"]) {
          const value = upstream.headers.get(name); if (value) responseHeaders.set(name, value);
        }
        responseHeaders.set("Access-Control-Allow-Origin", origin || url.origin);
        responseHeaders.set("Access-Control-Expose-Headers", "Accept-Ranges, Content-Length, Content-Range, Content-Type, ETag, Last-Modified");
        responseHeaders.set("Vary", "Origin");
        responseHeaders.set("Cache-Control", "no-store");
        const contentType = upstream.headers.get("Content-Type") || "";
        const isPlaylist = url.searchParams.get("format") === "hls" || /\.m3u8(?:$|[?#])/i.test(current.pathname) || /mpegurl/i.test(contentType);
        if (isPlaylist && request.method !== "HEAD" && upstream.ok) {
          const manifest = await upstream.text();
          const h = encodedHeaders ? "&h=" + encodeURIComponent(encodedHeaders) : "";
          const wrap = value => {
            try { const absolute = new URL(value, current).href; return "/api/media-proxy?url=" + encodeURIComponent(absolute) + h; }
            catch { return value; }
          };
          const rewritten = manifest.split(/\r?\n/).map(line => {
            const trimmed = line.trim(); if (!trimmed) return line;
            if (trimmed.startsWith("#")) return trimmed.replace(/URI=(["'])(.*?)\1/g, (_match, quote, value) => "URI=" + quote + wrap(value) + quote);
            return wrap(trimmed);
          }).join("\n");
          responseHeaders.set("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
          responseHeaders.delete("Content-Length");
          return new Response(rewritten, { status: upstream.status, headers: responseHeaders });
        }
        return new Response(request.method === "HEAD" ? null : upstream.body, { status: upstream.status, headers: responseHeaders });
      } catch (error) {
        if (error?.name === "AbortError") return json({ error: "La reproducción fue cancelada." }, 408);
        return json({ error: "No se pudo obtener la fuente: " + (error?.message || "error desconocido") }, 502);
      }
    }

    // API unificada del SDK: IDs URN del proveedor, no IDs inventados por el cliente.
    if (url.pathname.startsWith("/api/anime/") || url.pathname.startsWith("/api/meta/") || url.pathname === "/api/extract") {
      if (request.method !== "GET") return json({ error: "Método no permitido." }, 405);
      try {
        const providerId = (url.searchParams.get("provider") || "allmanga").toLowerCase();
        const query = (url.searchParams.get("q") || "").trim().slice(0, 100);
        const mediaId = (url.searchParams.get("mediaId") || "").trim().slice(0, 240);
        const unitId = (url.searchParams.get("unitId") || "").trim().slice(0, 300);
        const language = ["sub", "dub", "raw"].includes(url.searchParams.get("language")) ? url.searchParams.get("language") : "sub";
        const provider = sdkProviders.get(providerId);
        const cached = async (key, ttl, operation) => {
          const hit = await sdkCache.get(key);
          if (hit !== undefined) return json({ data: hit, cached: true });
          const value = await operation();
          await sdkCache.set(key, value, ttl * 1000);
          return json({ data: value, cached: false });
        };
        if (url.pathname === "/api/anime/search") {
          if (!provider || query.length < 2) return json({ error: "Proveedor o búsqueda no válidos." }, 400);
          return await cached("sdk:search:" + providerId + ":" + query.toLowerCase(), 300, () => provider.search(query, { signal: request.signal }));
        }
        if (url.pathname === "/api/anime/content") {
          if (!provider || !mediaId) return json({ error: "Proveedor o mediaId no válido." }, 400);
          return await cached("sdk:content:" + providerId + ":" + mediaId, 180, () => provider.fetchContentUnits(mediaId, { signal: request.signal }));
        }
        if (url.pathname === "/api/anime/play") {
          const fallbackProviderId = (url.searchParams.get("fallbackProvider") || "").toLowerCase();
          const fallbackUnitId = (url.searchParams.get("fallbackUnitId") || "").trim().slice(0, 300);
          const attempts = [{ provider, unitId, providerId }];
          if (fallbackProviderId && fallbackUnitId) attempts.push({ provider: sdkProviders.get(fallbackProviderId), unitId: fallbackUnitId, providerId: fallbackProviderId });
          const allowedHosts = ["allanime.day","allmanga.to","wixstatic.com","wixmp.com","mp4upload.com","fast4speed.rsvp","googlevideo.com","sharepoint.com","1drv.ms","1drv.com","anineko.to","megaplay.buzz","anikototv.to","anikotoapi.site","animeparadise.moe","stream.animeparadise.moe","mangadex.org","uploads.mangadex.org","weebcentral.com","mangapill.com"];
          for (const attempt of attempts) {
            if (!attempt.provider || !attempt.unitId) continue;
            const result = await attempt.provider.resolveStream(attempt.unitId, language, { signal: request.signal });
            const streams = result?.type === "video" && Array.isArray(result.streams) ? result.streams : [];
            for (const candidate of streams) {
              let target;
              try { target = new URL(candidate.sourceUrl); } catch (_) { continue; }
              const host = target.hostname.toLowerCase();
              if (target.protocol !== "https:" || !allowedHosts.some(domain => host === domain || host.endsWith("." + domain))) continue;
              const headers = {};
              for (const [key, value] of Object.entries(candidate.headers || {})) {
                if (["referer","origin","user-agent","accept"].includes(key.toLowerCase()) && typeof value === "string" && value.length <= 1000 && !/[\\r\\n]/.test(value)) headers[key] = value;
              }
              const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(headers))));
              const proxy = new URL("/api/media-proxy", url.origin);
              proxy.searchParams.set("url", target.href);
              if (Object.keys(headers).length) proxy.searchParams.set("h", encoded);
              if (candidate.isHLS) proxy.searchParams.set("format", "hls");
              if (url.searchParams.get("resolve") === "json") return json({ data: { sourceUrl: target.href, playbackUrl: proxy.href, url: proxy.href, provider: attempt.providerId, quality: candidate.quality || null, isHLS: !!candidate.isHLS } });
              return new Response(null, { status: 302, headers: { "Location": proxy.href, "Cache-Control": "no-store", "Access-Control-Allow-Origin": request.headers.get("Origin") || url.origin } });
            }
          }
          return json({ error: "El proveedor no entregó un stream de vídeo válido." }, 502);
        }
        if (url.pathname === "/api/anime/stream") {
          if (!provider || !unitId) return json({ error: "Proveedor o unitId no válido." }, 400);
          const result = await provider.resolveStream(unitId, language, { signal: request.signal });
          return json({ data: result });
        }
        if (url.pathname === "/api/meta/search") {
          const meta = sdkMetaProviders.get(providerId);
          if (!meta || query.length < 2) return json({ error: "Proveedor o búsqueda no válidos." }, 400);
          return await cached("sdk:meta-search:" + providerId + ":" + query.toLowerCase(), 300, () => meta.search(query, { signal: request.signal }));
        }
        if (url.pathname === "/api/meta/browse") {
          const meta = sdkMetaProviders.get(providerId), kind = url.searchParams.get("kind") || "trending";
          if (!meta || !["trending", "popular", "seasonal", "top"].includes(kind)) return json({ error: "Consulta de catálogo no válida." }, 400);
          const catalogType = url.searchParams.get("catalogType") === "MANGA" ? "MANGA" : "ANIME";
          const now = new Date(), month = now.getUTCMonth() + 1;
          const season = url.searchParams.get("season") || (month <= 3 ? "WINTER" : month <= 6 ? "SPRING" : month <= 9 ? "SUMMER" : "FALL");
          const year = Math.max(1970, Math.min(2100, Number(url.searchParams.get("year")) || now.getUTCFullYear()));
          const browseKind = providerId === "mal" && kind === "trending" ? "popular" : kind;
          if (providerId === "mal" && browseKind === "seasonal" && catalogType !== "ANIME") return json({ error: "La temporada estacional de Jikan solo admite anime." }, 400);
          return await cached("sdk:meta-browse:" + providerId + ":" + browseKind + ":" + catalogType + ":" + season + ":" + year, 300, () => meta.browse(browseKind, { catalogType, season, year, perPage: 20, signal: request.signal }));
        }
        if (url.pathname === "/api/meta/info") {
          const meta = sdkMetaProviders.get(providerId), id = (url.searchParams.get("id") || "").trim().slice(0, 120);
          if (!meta || !/^(anilist:\d+|mal:anime:\d+)$/.test(id)) return json({ error: "Proveedor o ID de metadatos no válido." }, 400);
          return await cached("sdk:meta-info:" + id, 600, () => meta.fetchMediaInfo(id, { signal: request.signal }));
        }
        if (url.pathname === "/api/meta/stream") {
          const meta = sdkMetaProviders.get(providerId), contentProvider = sdkProviders.get((url.searchParams.get("contentProvider") || "allmanga").toLowerCase());
          const id = (url.searchParams.get("id") || "").trim().slice(0, 120), episode = Math.max(1, Math.min(10000, Number(url.searchParams.get("episode")) || 1));
          if (!meta || !contentProvider || !/^(anilist:\d+|mal:anime:\d+)$/.test(id)) return json({ error: "Proveedor, ID o episodio no válido." }, 400);
          return json({ data: await meta.resolveStream(id, episode, contentProvider, language, { signal: request.signal }) });
        }
        if (url.pathname === "/api/extract") {
          const raw = url.searchParams.get("url") || "";
          let embed;
          try { embed = new URL(raw); } catch { return json({ error: "URL de extractor no válida." }, 400); }
          if (embed.protocol !== "https:" || embed.hostname !== "www.blogger.com" || embed.pathname !== "/video.g" || !embed.searchParams.has("token")) return json({ error: "Solo se admite un embed público de Blogger Video." }, 400);
          return json({ data: await bloggerExtractor.extract(embed.href) });
        }
      } catch (error) {
        if (error?.name === "AbortError") return json({ error: "La consulta fue cancelada." }, 408);
        return json({ error: error?.message || "Error del proveedor." }, 502);
      }
    }

    // Catálogo externo: únicamente consulta APIs públicas conocidas. No acepta URLs
    // arbitrarias ni convierte al Worker en un proxy abierto.
    if (url.pathname === "/api/catalog") {
      if (request.method !== "GET") return json({ error: "Método no permitido." }, 405);
      const source = (url.searchParams.get("source") || "anilist").toLowerCase();
      const mode = (url.searchParams.get("mode") || "search").toLowerCase();
      const query = (url.searchParams.get("q") || "").trim().slice(0, 100);
      const id = (url.searchParams.get("id") || "").trim().slice(0, 24);
      const page = Math.max(1, Math.min(20, Number(url.searchParams.get("page")) || 1));
      const type = url.searchParams.get("type") === "MANGA" ? "MANGA" : "ANIME";
      if (!["anilist", "mal", "mangadex"].includes(source)) return json({ error: "Proveedor no permitido." }, 400);
      if (mode === "search" && query.length < 2) return json({ error: "Escribe al menos dos caracteres." }, 400);
      if (mode === "info" && !(source === "mangadex" ? /^[0-9a-f-]{36}$/i.test(id) : /^\d{1,12}$/.test(id))) return json({ error: "Identificador no válido." }, 400);
      if (!["search", "trending", "popular", "seasonal", "top", "info"].includes(mode)) return json({ error: "Consulta no permitida." }, 400);
      try {
        let upstream, init = { headers: { "Accept": "application/json" } };
        if (source === "anilist") {
          const fields = `id idMal type format status season seasonYear episodes duration averageScore genres tags { name rank } description(asHtml:false) coverImage { extraLarge large } bannerImage title { romaji english native userPreferred } startDate { year month day } endDate { year month day } studios(isMain:true) { nodes { name } } relations { edges { relationType(version:2) node { id type format title { romaji english } coverImage { large } } } } characters(perPage:10, sort:ROLE) { edges { role node { name { full } image { large } } voiceActors(language:JAPANESE, sort:RELEVANCE) { name { full } } } } recommendations(perPage:6) { nodes { mediaRecommendation { id title { romaji english } coverImage { large } } } } streamingEpisodes { title thumbnail url site } `;
          let gql, variables;
          if (mode === "info") {
            gql = `query($id:Int,$type:MediaType!){ Media(id:$id,type:$type,isAdult:false){ ${fields} } }`;
            variables = { id: Number(id), type };
          } else if (mode === "search") {
            gql = `query($q:String!,$type:MediaType!,$page:Int!){ Page(page:$page,perPage:20){ media(search:$q,type:$type,isAdult:false,sort:SEARCH_MATCH){ ${fields} } } }`;
            variables = { q: query, type, page };
          } else {
            const sort = mode === "trending" ? "TRENDING_DESC" : mode === "top" ? "SCORE_DESC" : "POPULARITY_DESC";
            const now = new Date();
            const month = now.getUTCMonth() + 1;
            const season = month <= 3 ? "WINTER" : month <= 6 ? "SPRING" : month <= 9 ? "SUMMER" : "FALL";
            gql = mode === "seasonal"
              ? `query($page:Int!,$season:MediaSeason!,$year:Int!){ Page(page:$page,perPage:20){ media(type:ANIME,season:$season,seasonYear:$year,isAdult:false,sort:POPULARITY_DESC){ ${fields} } } }`
              : `query($page:Int!,$type:MediaType!){ Page(page:$page,perPage:20){ media(type:$type,isAdult:false,sort:${sort}){ ${fields} } } }`;
            variables = mode === "seasonal" ? { page, season, year: now.getUTCFullYear() } : { page, type };
          }
          upstream = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify({ query: gql, variables }), signal: request.signal });
        } else if (source === "mal") {
          const base = "https://api.jikan.moe/v4";
          const path = mode === "info" ? `/anime/${id}/full` : mode === "top" || mode === "popular" || mode === "trending" ? `/top/anime?page=${page}` : mode === "seasonal" ? `/seasons/now?page=${page}` : `/anime?q=${encodeURIComponent(query)}&limit=20&sfw=true&page=${page}`;
          upstream = await fetch(base + path, { headers: init.headers, signal: request.signal });
        } else {
          const base = "https://api.mangadex.org";
          const path = mode === "info" ? `/manga/${id}?includes[]=cover_art&includes[]=author&includes[]=artist` : `/manga?title=${encodeURIComponent(query)}&limit=20&offset=${(page-1)*20}&includes[]=cover_art&includes[]=author&includes[]=artist&contentRating[]=safe&contentRating[]=suggestive`;
          upstream = await fetch(base + path, { headers: init.headers, signal: request.signal });
        }
        if (!upstream.ok) return json({ error: "El proveedor respondió con HTTP " + upstream.status, provider: source }, 502);
        const payload = await upstream.json();
        const response = json(payload);
        response.headers.set("Cache-Control", "public, max-age=120, s-maxage=300");
        return response;
      } catch (error) {
        if (error?.name === "AbortError") return json({ error: "La consulta fue cancelada." }, 408);
        return json({ error: "No se pudo consultar " + source + ": " + (error?.message || "error desconocido") }, 502);
      }
    }

    if (url.pathname === "/api/netflix-catalog") {
      if (request.method !== "GET") return json({ error: "Método no permitido." }, 405);
      const authorization = request.headers.get("Authorization") || "";
      if (!authorization.startsWith("Bearer ")) return json({ error: "Inicia sesión como administrador para usar Netflix." }, 401);
      const authCheck = await fetch("https://decgateulvuuxofksmii.supabase.co/auth/v1/user", {
        headers: { "Authorization": authorization, "apikey": "sb_publishable_uoeZPmJbAQeDh-lrS27F0g_ZqE8HfWk", "Accept": "application/json" },
        signal: request.signal
      });
      const authUser = authCheck.ok ? await authCheck.json().catch(() => null) : null;
      if (authUser?.email?.toLowerCase() !== "castillovictoria652@gmail.com") return json({ error: "Solo el administrador principal puede consultar esta fuente." }, 403);
      const apiKey = env.WATCHMODE_API_KEY;
      if (!apiKey) return json({ error: "La fuente Netflix aún no está configurada. Añade WATCHMODE_API_KEY como secreto del Worker en Cloudflare." }, 503);
      const mode = (url.searchParams.get("mode") || "browse").toLowerCase();
      const region = (url.searchParams.get("region") || "DO").toUpperCase();
      const type = (url.searchParams.get("type") || "all").toLowerCase();
      const query = (url.searchParams.get("q") || "").trim().slice(0, 100);
      const page = Math.max(1, Math.min(20, Number(url.searchParams.get("page")) || 1));
      if (!/^[A-Z]{2}$/.test(region) || !["all", "movie", "tv"].includes(type) || !["browse", "search"].includes(mode)) return json({ error: "Parámetros de catálogo no válidos." }, 400);
      if (mode === "search" && query.length < 2) return json({ error: "Escribe al menos dos caracteres." }, 400);
      const headers = { "Accept": "application/json", "X-API-Key": apiKey };
      const api = async (path) => {
        const response = await fetch("https://api.watchmode.com/v1" + path, { headers, signal: request.signal });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
          const message = body?.statusMessage || body?.errorMessage || body?.message || "Watchmode HTTP " + response.status;
          throw new Error(message);
        }
        return body;
      };
      try {
        const sources = await api("/sources/?regions=" + region + "&types=sub");
        const sourceRows = Array.isArray(sources) ? sources : (sources?.sources || []);
        const netflix = sourceRows.find(source => /netflix/i.test(source?.name || ""));
        if (!netflix?.id && !netflix?.source_id) return json({ error: "Watchmode no devuelve Netflix como servicio de suscripción para " + region + "." }, 404);
        const sourceId = netflix.id || netflix.source_id;
        let titles = [];
        if (mode === "browse") {
          const types = type === "all" ? "movie,tv" : type;
          const list = await api("/list-titles/?source_ids=" + encodeURIComponent(String(sourceId)) + "&regions=" + region + "&types=" + types + "&sort_by=popularity_desc&page=" + page + "&limit=20");
          titles = Array.isArray(list) ? list : (list?.titles || list?.title_results || list?.results || list?.data || []);
        } else {
          const results = await api("/search/?search_field=name&search_value=" + encodeURIComponent(query));
          const matches = (results?.title_results || results?.results || []).filter(item => type === "all" || String(item?.type || "").toLowerCase() === type).slice(0, 12);
          const checked = await Promise.all(matches.map(async item => {
            try {
              const available = await api("/title/" + encodeURIComponent(String(item.id)) + "/sources/?regions=" + region);
              const rows = Array.isArray(available) ? available : (available?.sources || []);
              const match = rows.find(row => Number(row?.source_id) === Number(sourceId) || /netflix/i.test(row?.name || ""));
              return match ? { ...item, netflix_url: match.web_url || "https://www.netflix.com/", netflix_region: region } : null;
            } catch { return null; }
          }));
          titles = checked.filter(Boolean);
        }
        const normalized = titles.map(item => ({
          id: item.id || item.title_id,
          title: item.title || item.name || "Título sin nombre",
          type: String(item.type || "").toLowerCase(),
          year: item.year || item.release_year || null,
          poster: item.poster || item.image_url || item.poster_url || "",
          overview: item.plot_overview || item.overview || item.description || "",
          netflixUrl: item.netflix_url || item.web_url || "https://www.netflix.com/",
          region
        }));
        const response = json({ source: "Netflix", region, page, results: normalized, total: titles.length });
        response.headers.set("Cache-Control", "public, max-age=180, s-maxage=300");
        return response;
      } catch (error) {
        if (error?.name === "AbortError") return json({ error: "La consulta fue cancelada." }, 408);
        return json({ error: "No se pudo consultar Netflix en Watchmode: " + (error?.message || "error desconocido") }, 502);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
