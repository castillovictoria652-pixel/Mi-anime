const ADMIN_EMAIL = "castillovictoria652@gmail.com";

function response(data, status, origin, env) {
  const allowed = origin && origin === env.APP_ORIGIN ? origin : "null";
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": allowed,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Vary": "Origin"
    }
  });
}

async function authenticate(request, env) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return { error: "Inicia sesión como administrador.", status: 401 };
  const check = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/user", {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: "Bearer " + token }
  });
  if (!check.ok) return { error: "La sesión no es válida. Vuelve a iniciar sesión.", status: 401 };
  const user = await check.json();
  if (String(user.email || "").toLowerCase() !== ADMIN_EMAIL) {
    return { error: "Solo el administrador puede gestionar vídeos.", status: 403 };
  }
  if (!env.MUX_TOKEN_ID || !env.MUX_TOKEN_SECRET) {
    return { error: "Faltan MUX_TOKEN_ID y MUX_TOKEN_SECRET en los secretos del Worker.", status: 500 };
  }
  return { user };
}

function muxAuth(env) {
  return { Authorization: "Basic " + btoa(env.MUX_TOKEN_ID + ":" + env.MUX_TOKEN_SECRET), "Content-Type": "application/json" };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (!env.APP_ORIGIN || origin !== env.APP_ORIGIN) return response({ error: "Origen no autorizado." }, 403, origin, env);
    if (request.method === "OPTIONS") return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Max-Age": "86400",
        "Vary": "Origin"
      }
    });

    const url = new URL(request.url);
    const auth = await authenticate(request, env);
    if (auth.error) return response({ error: auth.error }, auth.status, origin, env);

    if (url.pathname === "/create-upload" && request.method === "POST") {
      try {
        const mux = await fetch("https://api.mux.com/video/v1/uploads", {
          method: "POST",
          headers: muxAuth(env),
          body: JSON.stringify({
            cors_origin: env.APP_ORIGIN,
            new_asset_settings: {
              playback_policies: ["public"],
              video_quality: "basic"
            }
          })
        });
        const payload = await mux.json();
        if (!mux.ok) return response({ error: payload?.error?.messages?.join(", ") || payload?.error?.message || "Mux no pudo crear la carga." }, mux.status, origin, env);
        const upload = payload.data;
        if (!upload?.id || !upload?.url) return response({ error: "Mux no devolvió una URL de carga válida." }, 502, origin, env);
        return response({ upload_id: upload.id, upload_url: upload.url }, 201, origin, env);
      } catch (error) {
        return response({ error: "No se pudo conectar con Mux: " + (error?.message || "error desconocido") }, 502, origin, env);
      }
    }

    if (url.pathname === "/upload-status" && request.method === "GET") {
      const uploadId = url.searchParams.get("upload_id") || "";
      if (!/^[a-zA-Z0-9_-]{8,100}$/.test(uploadId)) return response({ error: "ID de carga inválido." }, 400, origin, env);
      try {
        const headers = muxAuth(env);
        const upRes = await fetch("https://api.mux.com/video/v1/uploads/" + encodeURIComponent(uploadId), { headers });
        const up = await upRes.json();
        if (!upRes.ok) return response({ error: "No se pudo consultar la carga en Mux." }, upRes.status, origin, env);
        const assetId = up?.data?.asset_id;
        if (!assetId) {
          const status = up?.data?.status || "waiting";
          if (status === "errored" || status === "cancelled" || status === "timed_out") return response({ status: "error", error: "Mux no pudo completar la carga." }, 200, origin, env);
          return response({ status: "uploading" }, 200, origin, env);
        }
        const assetRes = await fetch("https://api.mux.com/video/v1/assets/" + encodeURIComponent(assetId), { headers });
        const assetPayload = await assetRes.json();
        if (!assetRes.ok) return response({ error: "No se pudo consultar el procesamiento del vídeo." }, assetRes.status, origin, env);
        const asset = assetPayload?.data || {};
        if (asset.status === "errored") return response({ status: "error", error: "Mux encontró un problema al procesar este vídeo." }, 200, origin, env);
        if (asset.status !== "ready") return response({ status: "processing" }, 200, origin, env);
        const playback = (asset.playback_ids || []).find(item => item.policy === "public");
        if (!playback?.id) return response({ status: "error", error: "El vídeo no tiene Playback ID público." }, 200, origin, env);
        return response({
          status: "ready",
          asset_id: asset.id,
          playback_id: playback.id,
          playback_url: "https://stream.mux.com/" + playback.id + ".m3u8",
          duration: asset.duration || 0
        }, 200, origin, env);
      } catch (error) {
        return response({ error: "No se pudo consultar Mux: " + (error?.message || "error desconocido") }, 502, origin, env);
      }
    }

    return response({ error: "Ruta no encontrada." }, 404, origin, env);
  }
};
