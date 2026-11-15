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
      if (!/^\d{5,20}$/.test(fileid)) return json({ error: "Falta un fileid válido de pCloud." }, 400);

      try {
        const apiUrl = new URL("https://api.pcloud.com/getpubvideolinks");
        apiUrl.searchParams.set("code", code);
        apiUrl.searchParams.set("fileid", fileid);
        const apiResponse = await fetch(apiUrl.toString(), {
          headers: { "Referer": "https://my.pcloud.com/", "Origin": "https://my.pcloud.com" }
        });
        const payload = await apiResponse.json();
        if (!apiResponse.ok || payload.result !== 0) {
          return json({ error: payload.error || "pCloud no pudo generar el enlace de reproducción.", pcloud_code: payload.result ?? null }, 502);
        }

        const variants = Array.isArray(payload.variants) ? payload.variants : [];
        const variant = variants.find(item => item.isoriginal) || variants.slice().sort((a, b) => Number(b.width || 0) - Number(a.width || 0))[0];
        const hosts = Array.isArray(variant?.hosts) ? variant.hosts : [];
        if (!hosts.length || !variant?.path) return json({ error: "pCloud no devolvió una variante reproducible para este episodio." }, 502);

        const upstreamHeaders = new Headers({
          "Referer": "https://my.pcloud.com/",
          "Origin": "https://my.pcloud.com"
        });
        const range = request.headers.get("Range");
        if (range) upstreamHeaders.set("Range", range);
        let upstream = null;
        let upstreamHost = "";
        for (const host of hosts) {
          try {
            const candidate = await fetch("https://" + host + variant.path, {
              method: request.method,
              headers: upstreamHeaders,
              redirect: "follow"
            });
            if (candidate.ok || candidate.status === 206) {
              upstream = candidate;
              upstreamHost = host;
              break;
            }
            upstream = candidate;
          } catch (_) {}
        }
        if (!upstream || (!upstream.ok && upstream.status !== 206)) {
          return json({ error: "pCloud no entregó el vídeo desde sus servidores. HTTP " + (upstream?.status || "sin respuesta") + "." }, 502);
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
      if (!/^[a-zA-Z0-9_-]{8,120}$/.test(code)) return json({ error: "El código del enlace pCloud no es válido." }, 400);

      try {
        const apiUrl = new URL("https://api.pcloud.com/getpubvideolinks");
        apiUrl.searchParams.set("code", code);
        const apiResponse = await fetch(apiUrl.toString(), {
          headers: {
            "Referer": "https://my.pcloud.com/",
            "Origin": "https://my.pcloud.com"
          }
        });
        const payload = await apiResponse.json();
        if (!apiResponse.ok || payload.result !== 0) {
          return json({ error: payload.error || "pCloud no pudo generar el enlace de reproducción.", pcloud_code: payload.result ?? null }, 502);
        }

        const variants = Array.isArray(payload.variants) ? payload.variants : [];
        if (!variants.length) return json({ error: "pCloud no encontró versiones reproducibles para este archivo." }, 404);

        const variant = variants.slice().sort((a, b) => Number(b.width || 0) - Number(a.width || 0))[0];
        const host = Array.isArray(variant.hosts) ? variant.hosts[0] : "";
        if (!host || !variant.path) return json({ error: "pCloud devolvió un enlace incompleto." }, 502);

        const streamUrl = "https://" + host + variant.path;
        return json({
          url: streamUrl,
          duration: Number(variant.duration || 0),
          width: Number(variant.width || 0),
          height: Number(variant.height || 0),
          expires: variant.expires || null
        });
      } catch (error) {
        return json({ error: "No se pudo conectar con pCloud: " + (error?.message || "error desconocido") }, 502);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
