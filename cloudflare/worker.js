const APP_ORIGIN = "https://netflix.castillovictoria652.workers.dev";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": APP_ORIGIN,
      "Vary": "Origin"
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/pcloud-stream") {
      const origin = request.headers.get("Origin") || "";
      if (origin && origin !== APP_ORIGIN) return json({ error: "Origen no autorizado." }, 403);
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": APP_ORIGIN,
            "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
            "Access-Control-Allow-Headers": "Range, Content-Type, Accept",
            "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, Content-Type",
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

        // Probar primero la variante de vídeo y después el enlace público de descarga.
        // Algunos archivos devuelven una variante de vídeo válida pero un host 410.
        // Resolver vídeo primero; descarga pública solo como respaldo.
        let upstream = null;
        let lastStatus = 0;
        let lastError = "";
        for (const method of ["getpubvideolinks", "getpublinkdownload"]) {
          const apiUrl = new URL("https://api.pcloud.com/" + method);
          apiUrl.searchParams.set("code", code);
          if (fileid) apiUrl.searchParams.set("fileid", fileid);
          const apiResponse = await fetch(apiUrl.toString(), { headers: { "Referer": "https://my.pcloud.com/" } });
          const payload = await apiResponse.json();
          if (!apiResponse.ok || payload.result !== 0) {
            lastError = payload.error || (method + " no pudo generar el enlace.");
            lastStatus = apiResponse.status || 502;
            continue;
          }
          let candidates = [];
          if (Array.isArray(payload.variants)) {
            // 720p primero: mejor equilibrio entre tiempo de inicio y calidad en móviles.
            candidates = payload.variants.slice().sort((a, b) =>
              Math.abs(Number(a.height || 0) - 720) - Math.abs(Number(b.height || 0) - 720) ||
              Number(!!a.isoriginal) - Number(!!b.isoriginal)
            );
          } else if (payload.path && Array.isArray(payload.hosts)) candidates = [payload];

          for (const candidate of candidates) {
            if (!candidate.path || !Array.isArray(candidate.hosts)) continue;
            const attempts = candidate.hosts.map(async host => {
              const hostname = String(host || "").trim().replace(/^https?:\\/\\//i, "").replace(/\\/+$/, "");
              const path = String(candidate.path || "");
              if (!hostname || !path.startsWith("/")) throw new Error("Host pCloud inválido.");
              const response = await fetch("https://" + hostname + path, {
                method: request.method, headers: upstreamHeaders, redirect: "follow"
              });
              const contentType = (response.headers.get("Content-Type") || "").toLowerCase();
              const badType = contentType.startsWith("text/") || contentType.includes("application/json") || contentType.includes("application/xml") || contentType.includes("text/xml");
              if ((response.status === 200 || response.status === 206) && !badType) return response;
              try { await response.body?.cancel(); } catch (_) {}
              throw new Error("pCloud host " + host + " devolvió HTTP " + response.status + ".");
            });
            try {
              upstream = await Promise.any(attempts);
              break;
            } catch (errors) {
              lastError = errors?.errors?.[0]?.message || "Ningún host de pCloud entregó el vídeo.";
              lastStatus = 502;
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
          "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, Content-Type",
          "Cache-Control": "public, max-age=60, stale-while-revalidate=30",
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

    if (url.pathname === "/api/pcloud-video") {
      const origin = request.headers.get("Origin") || "";
      if (origin && origin !== APP_ORIGIN) return json({ error: "Origen no autorizado." }, 403);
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

    return env.ASSETS.fetch(request);
  }
};
