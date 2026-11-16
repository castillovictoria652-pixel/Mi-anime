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
      if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Método no permitido." }, 405);

      const code = url.searchParams.get("code") || "";
      const fileid = url.searchParams.get("fileid") || "";
      if (!/^[a-zA-Z0-9_-]{8,120}$/.test(code)) return json({ error: "El código del enlace pCloud no es válido." }, 400);
      if (fileid && !/^\d{5,20}$/.test(fileid)) return json({ error: "El fileid de pCloud no es válido." }, 400);

      try {
        const range = request.headers.get("Range");
        const upstreamHeaders = new Headers({ "Referer": "https://my.pcloud.com/" });
        if (range) upstreamHeaders.set("Range", range);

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

          let candidates = [];
          if (Array.isArray(payload.variants)) {
            candidates = payload.variants.slice().sort((a, b) => Number(!!b.isoriginal) - Number(!!a.isoriginal));
          } else if (payload.path && Array.isArray(payload.hosts)) {
            candidates = [payload];
          }

          for (const candidate of candidates) {
            if (!candidate.path || !Array.isArray(candidate.hosts)) continue;
            for (const host of candidate.hosts) {
              try {
                const response = await fetch("https://" + host + candidate.path, {
                  method: request.method,
                  headers: upstreamHeaders,
                  redirect: "follow"
                });
                if (response.ok || response.status === 206) {
                  upstream = response;
                  break;
                }
                lastStatus = response.status;
                lastError = "pCloud host " + host + " devolvió HTTP " + response.status + ".";
              } catch (error) {
                lastError = error?.message || "No se pudo contactar el servidor de pCloud.";
              }
            }
            if (upstream) break;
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
          "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range",
          "Cache-Control": "no-store",
          "Content-Disposition": "inline",
          "Vary": "Origin"
        });
        for (const name of ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "ETag", "Last-Modified"]) {
          const value = upstream.headers.get(name);
          if (value) headers.set(name, value);
        }
        if (!headers.has("Content-Type")) headers.set("Content-Type", "video/mp4");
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
