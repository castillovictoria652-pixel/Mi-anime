const ADMIN_EMAIL = "castillovictoria652@gmail.com";

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

export async function requireAdmin(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return { ok: false, response: json({ error: "Inicia sesión como administrador." }, 401) };

  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return { ok: false, response: json({ error: "Faltan SUPABASE_URL y SUPABASE_ANON_KEY en las variables de Cloudflare." }, 500) };
  }

  const userResponse = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/user", {
    headers: { "apikey": env.SUPABASE_ANON_KEY, "Authorization": "Bearer " + token }
  });
  if (!userResponse.ok) return { ok: false, response: json({ error: "La sesión no es válida. Vuelve a iniciar sesión." }, 401) };

  const user = await userResponse.json();
  if (String(user.email || "").toLowerCase() !== ADMIN_EMAIL) {
    return { ok: false, response: json({ error: "Solo el administrador puede gestionar vídeos." }, 403) };
  }

  if (!env.MUX_TOKEN_ID || !env.MUX_TOKEN_SECRET) {
    return { ok: false, response: json({ error: "Faltan MUX_TOKEN_ID y MUX_TOKEN_SECRET en Cloudflare." }, 500) };
  }
  return { ok: true };
}

export function muxHeaders(env) {
  return {
    "Authorization": "Basic " + btoa(env.MUX_TOKEN_ID + ":" + env.MUX_TOKEN_SECRET),
    "Content-Type": "application/json"
  };
}
