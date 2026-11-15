import { json, requireAdmin, muxHeaders } from "./_utils.js";

export async function onRequestPost({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (!auth.ok) return auth.response;

  const origin = request.headers.get("Origin");
  const appOrigin = new URL(request.url).origin;
  if (origin && origin !== appOrigin) return json({ error: "Origen no autorizado." }, 403);

  try {
    const response = await fetch("https://api.mux.com/video/v1/uploads", {
      method: "POST",
      headers: muxHeaders(env),
      body: JSON.stringify({
        cors_origin: appOrigin,
        new_asset_settings: {
          playback_policies: ["public"],
          video_quality: "basic"
        }
      })
    });
    const payload = await response.json();
    if (!response.ok) {
      return json({ error: payload?.error?.messages?.join(", ") || payload?.error?.message || "Mux no pudo crear la carga." }, response.status);
    }
    const upload = payload.data;
    if (!upload?.id || !upload?.url) return json({ error: "Mux no devolvió una URL de carga válida." }, 502);
    return json({ upload_id: upload.id, upload_url: upload.url }, 201);
  } catch (error) {
    return json({ error: "No se pudo conectar con Mux: " + (error?.message || "error desconocido") }, 502);
  }
}
