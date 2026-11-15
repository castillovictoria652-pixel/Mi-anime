import { json, requireAdmin, muxHeaders } from "./_utils.js";

export async function onRequestGet({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (!auth.ok) return auth.response;

  const uploadId = new URL(request.url).searchParams.get("upload_id") || "";
  if (!/^[a-zA-Z0-9_-]{8,100}$/.test(uploadId)) return json({ error: "ID de carga inválido." }, 400);

  try {
    const headers = muxHeaders(env);
    const uploadResponse = await fetch("https://api.mux.com/video/v1/uploads/" + encodeURIComponent(uploadId), { headers });
    const uploadPayload = await uploadResponse.json();
    if (!uploadResponse.ok) return json({ error: "No se pudo consultar la carga en Mux." }, uploadResponse.status);

    const assetId = uploadPayload?.data?.asset_id;
    if (!assetId) {
      const status = uploadPayload?.data?.status || "waiting";
      if (status === "errored" || status === "cancelled") return json({ status: "error", error: "Mux no pudo completar la carga." });
      return json({ status: "uploading" });
    }

    const assetResponse = await fetch("https://api.mux.com/video/v1/assets/" + encodeURIComponent(assetId), { headers });
    const assetPayload = await assetResponse.json();
    if (!assetResponse.ok) return json({ error: "No se pudo consultar el procesamiento del vídeo." }, assetResponse.status);

    const asset = assetPayload?.data || {};
    if (asset.status === "errored") return json({ status: "error", error: "Mux encontró un problema al procesar este vídeo." });
    if (asset.status !== "ready") return json({ status: "processing" });

    const playback = (asset.playback_ids || []).find(item => item.policy === "public");
    if (!playback?.id) return json({ status: "error", error: "El vídeo terminó de procesarse, pero no tiene Playback ID público." });

    return json({
      status: "ready",
      asset_id: asset.id,
      playback_id: playback.id,
      playback_url: "https://stream.mux.com/" + playback.id + ".m3u8",
      duration: asset.duration || 0
    });
  } catch (error) {
    return json({ error: "No se pudo consultar Mux: " + (error?.message || "error desconocido") }, 502);
  }
}
