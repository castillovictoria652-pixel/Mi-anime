import {
  HttpClient, FetchTransport, AllmangaProvider, MangadexProvider, AnilistMeta, MalMeta,
  MappingClient, GogoanimeProvider, BloggerExtractor
} from "anime-sdk";

const http = new HttpClient({ timeoutMs: 25_000, transport: new FetchTransport() });
const mapping = new MappingClient(http);
const allmanga = new AllmangaProvider(http);
const mangadex = new MangadexProvider(http);
const gogo = new GogoanimeProvider(http);
const anilist = new AnilistMeta(http, { mappingClient: mapping });
const mal = new MalMeta(http);
const cacheStore = new Map();
const cache = {
  get(key) { return cacheStore.get(key); },
  set(key, value) { cacheStore.set(key, value); }
};
const blogger = new BloggerExtractor(http);
const providers = { allmanga, mangadex, gogoanime: gogo };
const metadata = { anilist, mal };
const ALLOWED_PROXY_HOSTS = new Set(["wixstatic.com", "allanime.day", "allmanga.to", "anineko.to", "mangadex.org", "api.mangadex.org", "googlevideo.com", "blogger.com"]);

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "https://netflix.castillovictoria652.workers.dev",
    "vary": "Origin"
  }});
}
function required(url, key) {
  const value = url.searchParams.get(key);
  if (!value) throw new Error("Falta el parámetro " + key);
  return value;
}
function providerFor(url) {
  const name = url.searchParams.get("provider") || "allmanga";
  const provider = providers[name];
  if (!provider) throw new Error("Proveedor no permitido.");
  return provider;
}
function metaFor(url) {
  const name = url.searchParams.get("catalog") || "anilist";
  const provider = metadata[name];
  if (!provider) throw new Error("Catálogo no permitido.");
  return provider;
}
function jsonSafe(value) {
  return JSON.parse(JSON.stringify(value, (_, v) => typeof v === "bigint" ? String(v) : v));
}

export async function handleAnimeSdkRequest(request) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/anime/")) return null;
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
    "access-control-allow-origin": "https://netflix.castillovictoria652.workers.dev",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400"
  }});
  if (request.method !== "GET" && request.method !== "POST") return reply({ error: "Método no permitido." }, 405);
  try {
    const ac = new AbortController();
    const timeout = setTimeout(() => ac.abort(), 25_000);
    try {
      const route = url.pathname.slice("/api/anime/".length);
      let result;
      if (route === "search") {
        result = await providerFor(url).search(required(url, "q"), { signal: ac.signal });
      } else if (route === "content") {
        result = await providerFor(url).fetchContentUnits(required(url, "mediaId"), { signal: ac.signal });
      } else if (route === "stream") {
        result = await providerFor(url).resolveStream(required(url, "unitId"), url.searchParams.get("language") || "sub", { signal: ac.signal });
      } else if (route === "meta/search") {
        result = await metaFor(url).search(required(url, "q"), { signal: ac.signal });
      } else if (route === "meta/info") {
        result = await metaFor(url).fetchMediaInfo(required(url, "id"), { signal: ac.signal });
      } else if (route === "meta/content") {
        result = await metaFor(url).fetchContentUnits(required(url, "id"), providerFor(url), { signal: ac.signal });
      } else if (route === "meta/stream") {
        result = await metaFor(url).resolveStream(required(url, "id"), Number(required(url, "episode")), providerFor(url), url.searchParams.get("language") || "sub", { signal: ac.signal });
      } else if (route === "meta/browse") {
        const kind = url.searchParams.get("kind") || "trending";
        const options = {};
        if (url.searchParams.has("season")) options.season = url.searchParams.get("season");
        if (url.searchParams.has("year")) options.year = Number(url.searchParams.get("year"));
        if (url.searchParams.has("perPage")) options.perPage = Math.min(50, Math.max(1, Number(url.searchParams.get("perPage")) || 10));
        if (url.searchParams.has("catalogType")) options.catalogType = url.searchParams.get("catalogType");
        result = await metaFor(url).browse(kind, options, { signal: ac.signal });
      } else if (route === "extract/blogger") {
        const target = new URL(required(url, "url"));
        if (target.protocol !== "https:" || !["blogger.com", "www.blogger.com"].includes(target.hostname)) throw new Error("Solo se permiten enlaces HTTPS de Blogger.");
        result = await blogger.extract(target.toString(), { signal: ac.signal });
      } else if (route === "proxy") {
        const target = new URL(required(url, "url"));
        const hostAllowed = [...ALLOWED_PROXY_HOSTS].some(host => target.hostname === host || target.hostname.endsWith("." + host));
        if (target.protocol !== "https:" || !hostAllowed) return reply({ error: "Dominio no permitido por el proxy." }, 403);
        const upstream = await fetch(target, { headers: { "user-agent": "Mozilla/5.0 MiAnime/1.0", "accept": request.headers.get("accept") || "*/*" }, signal: ac.signal, redirect: "follow" });
        const headers = new Headers(upstream.headers);
        headers.set("access-control-allow-origin", "https://netflix.castillovictoria652.workers.dev");
        headers.set("cache-control", "no-store");
        return new Response(upstream.body, { status: upstream.status, headers });
      } else if (route === "health") {
        result = { ok: true, providers: Object.keys(providers), metadata: Object.keys(metadata), extractors: ["blogger"], cacheEntries: cacheStore.size };
      } else {
        return reply({ error: "Ruta no encontrada." }, 404);
      }
      const safeResult = jsonSafe(result);
      if (cacheable) cacheStore.set(cacheKey, { value: safeResult, expiresAt: Date.now() + 5 * 60_000 });
      return reply(safeResult);
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    const aborted = error?.name === "AbortError";
    return reply({ error: aborted ? "La solicitud superó el tiempo límite o fue cancelada." : (error?.message || "Error del proveedor.") }, aborted ? 504 : 502);
  }
}
