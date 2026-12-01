import {
  HttpClient, FetchTransport, AllmangaProvider, GogoanimeProvider, MangadexProvider,
  AnimeParadiseProvider, AnikotoProvider, MegaPlayProvider,
  AnilistMeta, MalMeta, MappingClient, BloggerExtractor
} from "anime-sdk";
import { WorkflowEntrypoint } from "cloudflare:workers";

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

const SUPABASE_URL = "https://decgateulvuuxofksmii.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_uoeZPmJbAQeDh-lrS27F0g_ZqE8HfWk";

async function supabaseRpc(fn, args) {
  const response = await fetch(SUPABASE_URL + "/rest/v1/rpc/" + fn, {
    method: "POST",
    headers: { "apikey": SUPABASE_PUBLISHABLE_KEY, "Authorization": "Bearer " + SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(args)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.message || payload?.hint || "Supabase RPC HTTP " + response.status);
  return payload;
}
async function internalJson(path, params) {
  const u = new URL(path, APP_ORIGIN);
  for (const [k,v] of Object.entries(params||{})) u.searchParams.set(k,String(v));
  const r = await fetch(u.href,{headers:{"Accept":"application/json"}});
  const p = await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(p?.error||"Mi Anime API HTTP "+r.status);
  return p?.data;
}
export class MiAnimeImportWorkflow extends WorkflowEntrypoint {
 async run(event,step) {
  const {jobId,workerToken}=event.payload||{};
  if(!jobId||!workerToken)throw new Error("Importación inválida.");
  try {
   const job=await step.do("load-job",()=>supabaseRpc("mi_anime_import_job_get",{p_job_id:jobId,p_worker_token:workerToken}));
   if(!job)throw new Error("La importación no existe.");
   await step.do("mark-running",()=>supabaseRpc("mi_anime_import_job_update",{p_job_id:jobId,p_worker_token:workerToken,p_patch:{status:"running",workflow_id:event.instanceId||""}}));

   const units=await step.do("load-episodes",()=>internalJson("/api/anime/content",{provider:job.provider,mediaId:job.media_id}));
   const total=Array.isArray(units)?units.length:0;
   if(total<=0)throw new Error("El proveedor no devolvió episodios para importar.");
   await step.do("save-total",()=>supabaseRpc("mi_anime_import_job_update",{p_job_id:jobId,p_worker_token:workerToken,p_patch:{total,status:"running",last_error:null}}));

   const seriesId=job.series_id||(job.anilist_id?"anilist-"+job.anilist_id:"provider-"+job.provider+"-"+String(job.media_id).replace(/[^a-zA-Z0-9_-]/g,"-").slice(0,100));
   const batchSize=10;
   const maxBatchesPerRun=3;
   let cursor=Math.max(0,Number(job.cursor||0));
   let batchesProcessed=0;

   while(cursor<total&&batchesProcessed<maxBatchesPerRun){
    const current=await step.do("batch-status-"+cursor,()=>supabaseRpc("mi_anime_import_job_get",{p_job_id:jobId,p_worker_token:workerToken}));
    if(["completed","cancelled"].includes(current?.status))return;

    const batchEnd=Math.min(cursor+batchSize,total);
    const batch=units.slice(cursor,batchEnd);
    const outcomes=await step.do("import-batch-"+cursor,async()=>{
     const saveUnit=async(u,absoluteIndex)=>{
      const unit=u||{},n=Number(unit.number)>0?Math.floor(Number(unit.number)):absoluteIndex+1;
      const unitId=String(unit.id||"").trim();
      if(!unitId)throw new Error("E"+n+": identificador de episodio vacío");
      for(let attempt=0;attempt<3;attempt++){
       try{
        let resolved=null;
        if(job.provider!=="animes"){
         resolved=await internalJson("/api/anime/play",{provider:job.provider,unitId,language:"dub",resolve:"json"});
         if(!resolved?.url)throw new Error("el proveedor no devolvió una fuente");
        }
        if(job.provider==="animes"&&!/^(animeav1|henaojara|tioanime|latanime):[a-zA-Z0-9._-]+:\d+$/.test(unitId)){
         throw new Error("identificador AnimES no válido");
        }
        if(job.provider==="animes"&&resolved?.languageEvidence!=="es-la"&&resolved){
         throw new Error("audio latino no confirmado");
        }
        const saved=await supabaseRpc("mi_anime_import_save_episode",{p_job_id:jobId,p_worker_token:workerToken,p_series:{id:seriesId,name:job.title,titulo:job.title,description:"",poster:"",genres:"",rating:0,anilist_id:job.anilist_id||null},p_season_number:Number(job.season_number||1),p_episode:{id:crypto.randomUUID(),episode_number:n,title:String(unit.title||"Episodio "+n).slice(0,150),description:"",source_url:new URL("/api/anime/play",APP_ORIGIN).toString()+"?"+new URLSearchParams({provider:job.provider,unitId,language:"dub"}).toString(),source_type:"direct",duration_seconds:Math.max(0,Number(unit.durationSeconds||unit.duration)||0),subtitle_url:null,subtitle_language:"es",vidsrc_url:null}});
        return {action:saved?.action||"unchanged",series_id:saved?.series_id||seriesId,season_id:saved?.season_id||""};
       }catch(error){
        if(attempt<2){await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));continue;}
        throw new Error("E"+n+": "+String(error?.message||error).slice(0,220));
       }
      }
     };
     const ordered=[];
     let next=0,seasonReady=Boolean(current?.season_id);
     while(next<batch.length&&!seasonReady){
      ordered.push(await saveUnit(batch[next],cursor+next));
      seasonReady=true;
      next++;
     }
     const parallel=await Promise.all(batch.slice(next).map((unit,offset)=>saveUnit(unit,cursor+next+offset)));
     return ordered.concat(parallel);
    });

    const imported=outcomes.filter(x=>x.action==="inserted").length;
    const updated=outcomes.filter(x=>x.action==="updated").length;
    const lastSaved=outcomes[outcomes.length-1];
    cursor=batchEnd;
    await step.do("batch-progress-"+cursor,()=>supabaseRpc("mi_anime_import_job_update",{p_job_id:jobId,p_worker_token:workerToken,p_patch:{series_id:lastSaved?.series_id||current?.series_id||seriesId,season_id:lastSaved?.season_id||current?.season_id||"",cursor,imported:Number(current?.imported||0)+imported,updated:Number(current?.updated||0)+updated,skipped:0,last_error:null,status:"running"}}));
    batchesProcessed++;
   }

   if(cursor<total){
    const nextWorkflow=await this.env.MI_ANIME_IMPORT_WORKFLOW.create({id:crypto.randomUUID(),params:{jobId,workerToken}});
    await supabaseRpc("mi_anime_import_job_update",{p_job_id:jobId,p_worker_token:workerToken,p_patch:{status:"queued",workflow_id:nextWorkflow.id,last_error:null,cursor}});
    return;
   }

   await step.do("finish",()=>supabaseRpc("mi_anime_import_job_update",{p_job_id:jobId,p_worker_token:workerToken,p_patch:{status:"completed",cursor:total,last_error:null}}));
  } catch(error) {
   try {
    const current=await supabaseRpc("mi_anime_import_job_get",{p_job_id:jobId,p_worker_token:workerToken});
    await supabaseRpc("mi_anime_import_job_update",{p_job_id:jobId,p_worker_token:workerToken,p_patch:{status:"failed",last_error:String(error?.message||error).slice(0,500),cursor:Number(current?.cursor||0)}});
   } catch(_) {}
   throw error;
  }
 }
}

const normalizeAnimeTitle = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
async function searchAniListCandidates(query, signal) {
  const gql = `query($q:String!){Page(page:1,perPage:20){media(search:$q,type:ANIME,isAdult:false,sort:SEARCH_MATCH){id idMal title{english romaji native} synonyms startDate{year} externalLinks{site url}}}}`;
  const response = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({ query: gql, variables: { q: query } }),
    signal
  });
  if (!response.ok) throw new Error("AniList HTTP " + response.status);
  const payload = await response.json();
  return Array.isArray(payload?.data?.Page?.media) ? payload.data.Page.media : [];
}
function matchAniListExternalIds(title, candidates) {
  const wanted = normalizeAnimeTitle(title);
  if (!wanted) return {};
  let best = null, bestScore = 0;
  for (const media of candidates || []) {
    const names = [media?.title?.english, media?.title?.romaji, media?.title?.native, ...(media?.synonyms || [])].filter(Boolean);
    let score = 0;
    for (const name of names) {
      const candidate = normalizeAnimeTitle(name);
      if (!candidate) continue;
      if (candidate === wanted) { score = 1; break; }
      const a = new Set(wanted.split(" ").filter(x => x.length > 1));
      const b = new Set(candidate.split(" ").filter(x => x.length > 1));
      const overlap = [...a].filter(x => b.has(x)).length;
      if (a.size && b.size) score = Math.max(score, overlap / Math.max(a.size, b.size));
    }
    if (score > bestScore) { best = media; bestScore = score; }
  }
  if (!best || bestScore < 0.85) return {};
  const links = Array.isArray(best.externalLinks) ? best.externalLinks : [];
  const imdbUrl = links.find(link => /imdb/i.test(String(link.site || "")) || /imdb\.com\/title\//i.test(String(link.url || "")))?.url || "";
  const tmdbUrl = links.find(link => /themoviedb/i.test(String(link.site || "")) || /themoviedb\.org\/(?:tv|movie)\//i.test(String(link.url || "")))?.url || "";
  const imdbId = String(imdbUrl).match(/\btt\d{7,10}\b/i)?.[0] || "";
  const tmdbId = String(tmdbUrl).match(/themoviedb\.org\/(?:tv|movie)\/(\d+)/i)?.[1] || "";
  return { anilistId: Number(best.id) || null, malId: Number(best.idMal) || null, imdbId, tmdbId, year: Number(best.startDate?.year) || null };
}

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
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Permitir preflight CORS para las APIs públicas consumidas desde la interfaz web.
    if (request.method === "OPTIONS" && (url.pathname.startsWith("/api/anime/") || url.pathname === "/api/catalog")) {
      return new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Accept, Content-Type, Authorization, Range",
        "Access-Control-Max-Age": "86400",
        "Vary": "Origin"
      }});
    }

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
      const allowedHosts = ["allanime.day","allmanga.to","wixstatic.com","wixmp.com","mp4upload.com","fast4speed.rsvp","googlevideo.com","sharepoint.com","1drv.ms","1drv.com","anineko.to","megaplay.buzz","anikototv.to","anikotoapi.site","animeparadise.moe","stream.animeparadise.moe","mangadex.org","uploads.mangadex.org","weebcentral.com","mangapill.com","animeav1.com","cdn.animeav1.com","henaojara.net","latanime.org","tioanime.com","yourupload.com","uqload.com","streamtape.com","mixdrop.co","mixdrop.to","filemoon.sx","vidhide.com","vidguard.to","streamwish.to","voe.sx","hqq.tv","pdrain.com","doodstream.com","dood.pm","vidmoly.to","ok.ru","vidsrc.sh","cdn.vidsrc.sh","animeav1.net","henaojara.com","latanime.com","tioanime.net"];
      const allowed = host => allowedHosts.some(domain => host === domain || host.endsWith("." + domain));
      const validTarget = value => {
        try { const target = new URL(value); const mp4upload = target.hostname.toLowerCase() === "mp4upload.com" || target.hostname.toLowerCase().endsWith(".mp4upload.com"); return target.protocol === "https:" && !target.username && !target.password && (!target.port || target.port === "443" || (target.port === "183" && mp4upload)) && allowed(target.hostname.toLowerCase()) ? target : null; }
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
    if (url.pathname === "/api/anime/import-job") {
      if(request.method!=="POST")return json({error:"Método no permitido."},405);
      const token=(request.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"").trim();
      if(!token)return json({error:"Falta la sesión administrativa."},401);
      try{
       const auth=await fetch(SUPABASE_URL+"/auth/v1/user",{headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+token}});
       const user=await auth.json().catch(()=>({}));
       if(!auth.ok||String(user?.email||"").toLowerCase()!=="castillovictoria652@gmail.com")return json({error:"Solo la cuenta administradora puede importar en segundo plano."},403);
       const body=await request.json(),title=String(body?.title||"").trim().slice(0,180),provider=String(body?.provider||"").trim().toLowerCase(),mediaId=String(body?.mediaId||"").trim().slice(0,300);
       if(title.length<2||!mediaId||!/^[a-z0-9_-]+$/.test(provider))return json({error:"Datos de importación incompletos."},400);
       const jobId=crypto.randomUUID(),workerToken=crypto.randomUUID()+"-"+crypto.randomUUID();
       const insert=await fetch(SUPABASE_URL+"/rest/v1/mi_anime_import_jobs",{method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+token,"Content-Type":"application/json","Prefer":"return=minimal"},body:JSON.stringify({id:jobId,status:"queued",title,provider,media_id:mediaId,anilist_id:Number(body?.anilistId)||null,season_number:Math.max(1,Math.min(100,Number(body?.seasonNumber)||1)),worker_token:workerToken,created_by:user.id})});
       const bodyResult=await insert.text();
       if(!insert.ok)return json({error:bodyResult||"No se pudo crear el trabajo."},insert.status);
       const instance=await env.MI_ANIME_IMPORT_WORKFLOW.create({id:jobId,params:{jobId,workerToken}});
       await supabaseRpc("mi_anime_import_job_update",{p_job_id:jobId,p_worker_token:workerToken,p_patch:{workflow_id:instance.id}});
       return json({data:{jobId,workflowId:instance.id,status:"queued"}},202);
      }catch(error){return json({error:error?.message||"No se pudo iniciar la importación."},502);}
    }

    if (url.pathname === "/api/anime/import-jobs") {
      if(request.method!=="GET")return json({error:"Método no permitido."},405);
      const token=(request.headers.get("Authorization")||"").replace(/^Bearer\\s+/i,"").trim();
      if(!token)return json({error:"Falta la sesión administrativa."},401);
      try{
       const auth=await fetch(SUPABASE_URL+"/auth/v1/user",{headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+token}});
       const user=await auth.json().catch(()=>({}));
       if(!auth.ok||String(user?.email||"").toLowerCase()!=="castillovictoria652@gmail.com")return json({error:"Solo la cuenta administradora puede consultar las importaciones."},403);
       const q=new URLSearchParams({
        select:"id,status,title,provider,media_id,season_number,total,cursor,imported,updated,skipped,failed,last_error,workflow_id,created_at,updated_at",
        created_by:"eq."+String(user.id),
        order:"updated_at.desc",
        limit:"30"
       });
       const response=await fetch(SUPABASE_URL+"/rest/v1/mi_anime_import_jobs?"+q.toString(),{headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+token,Accept:"application/json"}});
       const payload=await response.json().catch(()=>[]);
       if(!response.ok)return json({error:"No se pudieron consultar las importaciones."},response.status);
       return json({data:Array.isArray(payload)?payload:[]});
      }catch(error){return json({error:error?.message||"No se pudieron consultar las importaciones."},502);}
    }

    if (url.pathname === "/api/anime/import-job/resume") {
      if(request.method!=="POST")return json({error:"Método no permitido."},405);
      const token=(request.headers.get("Authorization")||"").replace(/^Bearer\\s+/i,"").trim();
      if(!token)return json({error:"Falta la sesión administrativa."},401);
      try{
       const auth=await fetch(SUPABASE_URL+"/auth/v1/user",{headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+token}});
       const user=await auth.json().catch(()=>({}));
       if(!auth.ok||String(user?.email||"").toLowerCase()!=="castillovictoria652@gmail.com")return json({error:"Solo la cuenta administradora puede reanudar importaciones."},403);
       const body=await request.json().catch(()=>({})),jobId=String(body?.jobId||"").trim();
       if(!/^[0-9a-f-]{36}$/i.test(jobId))return json({error:"Identificador de importación no válido."},400);
       const lookup=await fetch(SUPABASE_URL+"/rest/v1/mi_anime_import_jobs?"+new URLSearchParams({select:"id,status,worker_token,cursor,total,created_by,title",id:"eq."+jobId,created_by:"eq."+String(user.id),limit:"1"}).toString(),{headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+token,Accept:"application/json"}});
       const rows=await lookup.json().catch(()=>[]);
       const job=Array.isArray(rows)?rows[0]:null;
       if(!job)return json({error:"La importación no existe."},404);
       if(job.status==="completed")return json({data:{jobId,status:"completed",cursor:Number(job.cursor||0),total:Number(job.total||0)}});
       if(job.status==="running"||job.status==="queued")return json({data:{jobId,status:job.status,cursor:Number(job.cursor||0),total:Number(job.total||0),message:"La importación ya está en curso."}});
       if(!job.worker_token)return json({error:"La importación no tiene token de reanudación."},409);
       const patch=await fetch(SUPABASE_URL+"/rest/v1/mi_anime_import_jobs?id=eq."+encodeURIComponent(jobId),{method:"PATCH",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+token,"Content-Type":"application/json","Prefer":"return=minimal"},body:JSON.stringify({status:"queued",last_error:null,updated_at:new Date().toISOString()})});
       if(!patch.ok)return json({error:"No se pudo poner la importación en cola."},patch.status);
       const instance=await env.MI_ANIME_IMPORT_WORKFLOW.create({id:crypto.randomUUID(),params:{jobId,workerToken:job.worker_token}});
       await supabaseRpc("mi_anime_import_job_update",{p_job_id:jobId,p_worker_token:job.worker_token,p_patch:{workflow_id:instance.id}});
       return json({data:{jobId,status:"queued",workflowId:instance.id,cursor:Number(job.cursor||0),total:Number(job.total||0)}},202);
      }catch(error){return json({error:error?.message||"No se pudo reanudar la importación."},502);}
    }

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
        // AnimES: addon Stremio público. Consulta catálogos, metadatos y streams.
        if (providerId === "animes" && url.pathname === "/api/anime/search") {
          if (query.length < 2) return json({ error: "Escribe al menos dos caracteres." }, 400);
          return await cached("animes:search:" + query.toLowerCase(), 180, async () => {
            const catalogs = ["henaojara", "latanime", "animeav1", "tioanime"];
            const outcomes = await Promise.allSettled(catalogs.map(async catalog => {
              const endpoint = "https://pigamer37.alwaysdata.net/catalog/series/" + catalog + "/search=" + encodeURIComponent(query) + ".json";
              const response = await fetch(endpoint, { headers: { "Accept": "application/json" }, signal: request.signal });
              if (!response.ok) throw new Error(catalog + " HTTP " + response.status);
              const payload = await response.json();
              return (Array.isArray(payload?.metas) ? payload.metas : []).map(item => ({
                id: String(item.id || ""), title: String(item.name || "Sin título"), name: String(item.name || "Sin título"),
                description: String(item.description || ""), poster: String(item.poster || ""),
                providerCatalog: catalog, genres: Array.isArray(item.genres) ? item.genres : [],
                seasonName: String(item.seasonName || item.season || ""),
                seasonNumber: Number(item.seasonNumber || item.season_number || item.season) || null,
                year: Number(item.year || item.releaseYear) || null,
                languageEvidence: (Array.isArray(item.genres) ? item.genres : []).some(g => /anime-latino|latino/i.test(String(g))) ? "possible-latin" : "unverified"
              })).filter(item => item.id && item.title !== "Sin título");
            }));
            const good = outcomes.filter(x => x.status === "fulfilled").flatMap(x => x.value);
            if (!good.length) throw new Error("AnimES no devolvió resultados: " + outcomes.filter(x => x.status === "rejected").map(x => String(x.reason?.message || x.reason)).join("; ").slice(0, 220));
            const unique = new Map();
            for (const item of good) { const key = item.providerCatalog + "|" + item.id; if (!unique.has(key)) unique.set(key, item); }
            const found = Array.from(unique.values()).slice(0, 60);
            let metadata = [];
            try { metadata = await searchAniListCandidates(query, request.signal); }
            catch (error) { console.info("No se pudieron enriquecer IDs externos desde AniList:", error?.message || error); }
            return found.map(item => ({ ...item, ...matchAniListExternalIds(item.title, metadata) }));
          });
        }
        if (providerId === "animes" && url.pathname === "/api/anime/content") {
          if (!/^(animeav1|henaojara|tioanime|latanime):[a-zA-Z0-9._-]+$/.test(mediaId)) return json({ error: "Identificador AnimES no válido." }, 400);
          return await cached("animes:meta:" + mediaId, 120, async () => {
            const endpoint = "https://pigamer37.alwaysdata.net/meta/series/" + encodeURIComponent(mediaId) + ".json";
            const response = await fetch(endpoint, { headers: { "Accept": "application/json" }, signal: request.signal });
            if (!response.ok) throw new Error("AnimES metadata HTTP " + response.status);
            const payload = await response.json();
            const videos = Array.isArray(payload?.meta?.videos) ? payload.meta.videos : [];
            const units = videos.map((video, index) => ({
              id: String(video.id || ""), title: String(video.title || ("Episodio " + (video.episode || index + 1))),
              number: Number(video.episode || video.number) || index + 1,
              availableLanguages: [], durationSeconds: Math.max(0, Number(video.runtime) || 0),
              languageEvidence: "unverified"
            })).filter(video => video.id);
            if (!units.length) throw new Error("AnimES no devolvió episodios para este título.");
            return units;
          });
        }
        if (providerId === "animes" && url.pathname === "/api/anime/vidsrc") {
          const imdbId = (url.searchParams.get("imdbId") || "").trim();
          const tmdbId = (url.searchParams.get("tmdbId") || "").trim();
          const id = /^tt\d{7,10}$/i.test(imdbId) ? imdbId : /^\d{1,10}$/.test(tmdbId) ? tmdbId : "";
          const season = Math.max(1, Math.min(100, Number(url.searchParams.get("season")) || 1));
          const episode = Math.max(1, Math.min(10000, Number(url.searchParams.get("episode")) || 1));
          const title = String(url.searchParams.get("title") || "").trim().slice(0, 120);
          if (!id || !title) return json({ error: "VidSrc requiere un ID IMDb/TMDB válido y el título del anime." }, 400);
          const endpoint = "https://vidsrc.sh/info/tv/" + encodeURIComponent(id) + "/" + season + "/" + episode + ".json";
          const response = await fetch(endpoint, { headers: { "Accept": "application/json" }, signal: request.signal });
          if (response.status === 404) return json({ error: "VidSrc no tiene ese episodio disponible." }, 404);
          if (!response.ok) return json({ error: "VidSrc respondió HTTP " + response.status + "." }, 502);
          const info = await response.json();
          if (Number(info?.status_code) !== 200 || String(info?.type || "").toLowerCase() !== "episode") return json({ error: "VidSrc no confirmó la disponibilidad del episodio." }, 404);
          const expected = normalizeAnimeTitle(title), actual = normalizeAnimeTitle(info.show_title || "");
          if (!actual || !(actual === expected || actual.includes(expected) || expected.includes(actual))) {
            return json({ error: "El título devuelto por VidSrc no coincide con el anime buscado." }, 409);
          }
          const embedUrl = String(info.embed_url || ("https://vidsrc.sh/embed/tv/" + encodeURIComponent(id) + "/" + season + "/" + episode));
          let embed;
          try { embed = new URL(embedUrl); } catch (_) { return json({ error: "VidSrc devolvió un enlace no válido." }, 502); }
          if (embed.protocol !== "https:" || !["vidsrc.sh", "www.vidsrc.sh"].includes(embed.hostname)) return json({ error: "Dominio de reproducción VidSrc no permitido." }, 403);
          return json({ data: { url: embed.href, imdbId: info.imdb_id || imdbId || null, tmdbId: info.tmdb_id || tmdbId || null, quality: info.quality || null, season, episode, audioVerified: false, audioNote: "VidSrc no confirma doblaje latino; se conserva como fuente alternativa, no como audio latino verificado." } });
        }
        if (providerId === "animes" && url.pathname === "/api/anime/play") {
          if (!/^(animeav1|henaojara|tioanime|latanime):[a-zA-Z0-9._-]+:\d+$/.test(unitId)) return json({ error: "Identificador de episodio AnimES no válido." }, 400);
          const endpoint = "https://pigamer37.alwaysdata.net/stream/series/" + encodeURIComponent(unitId) + ".json";
          // El servicio de AnimES puede responder 502/503 de forma transitoria.
          // Reintentar solo errores recuperables; no repetir 4xx ni solicitudes canceladas.
          let response = null;
          let payload = null;
          let upstreamError = "";
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              response = await fetch(endpoint, {
                headers: { "Accept": "application/json", "User-Agent": "MiAnime/1.0" },
                signal: request.signal
              });
              if (response.ok) {
                const body = await response.text();
                try { payload = JSON.parse(body); }
                catch (_) {
                  return json({ error: "AnimES devolvió una respuesta que no es JSON válido.", upstream_status: response.status }, 502);
                }
                break;
              }
              upstreamError = "AnimES streams HTTP " + response.status;
              if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 2 || request.signal.aborted) {
                return json({ error: upstreamError, upstream_status: response.status, retryable: [429, 500, 502, 503, 504].includes(response.status) }, 502);
              }
            } catch (error) {
              if (request.signal.aborted) throw error;
              upstreamError = String(error?.message || "Error de conexión con AnimES").slice(0, 180);
              if (attempt === 2) return json({ error: "No se pudo contactar AnimES: " + upstreamError, retryable: true }, 502);
            }
            await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
          }
          if (!response?.ok || !payload) {
            return json({ error: upstreamError || "AnimES no entregó una respuesta válida.", retryable: true }, 502);
          }
          const streams = Array.isArray(payload?.streams) ? payload.streams : [];
          const allowedHosts = ["animeav1.com","cdn.animeav1.com","henaojara.net","latanime.org","tioanime.com","mp4upload.com","fast4speed.rsvp","wixstatic.com","wixmp.com","yourupload.com","uqload.com","streamtape.com","mixdrop.co","mixdrop.to","filemoon.sx","vidhide.com","vidguard.to","streamwish.to","voe.sx","hqq.tv","pdrain.com","doodstream.com","dood.pm","vidmoly.to","ok.ru","googlevideo.com"];
          const candidates = streams.filter(candidate => {
            if (!candidate?.url || candidate.externalUrl) return false;
            try { const u = new URL(candidate.url); const mp4upload = u.hostname.toLowerCase() === "mp4upload.com" || u.hostname.toLowerCase().endsWith(".mp4upload.com"); return u.protocol === "https:" && !u.username && !u.password && (!u.port || u.port === "443" || (u.port === "183" && mp4upload)) && allowedHosts.some(domain => u.hostname === domain || u.hostname.endsWith("." + domain)); } catch (_) { return false; }
          });
          // Never silently select a stream with unknown audio language.
          const languageEvidence = candidate => [
            candidate.language, candidate.lang, candidate.audio, candidate.audioLanguage,
            candidate.country, candidate.name, candidate.title, candidate.description,
            candidate.behaviorHints?.filename, candidate.behaviorHints?.audio
          ].filter(Boolean).join(" ").toLowerCase();
          const latin = candidates.find(candidate => {
            const evidence = languageEvidence(candidate);
            return /es[-_ ]?(419|la)(?:\b|$)|latam|latino(?:americano)?|español latino|spanish latin|latin spanish/i.test(evidence)
              && !/castellano|españa|spain|es[-_ ]?es|iberian/i.test(evidence);
          });
          // AnimES no siempre publica la etiqueta de idioma en el stream aunque el
          // catálogo seleccionado sea latino. Si no hay evidencia explícita, usa el
          // primer stream HTTPS permitido como último recurso en vez de romper la
          // reproducción. La interfaz lo marca como idioma no verificado.
          const selected = latin || candidates[0] || null;
          if (!selected) return json({ error: "AnimES no entregó enlaces de vídeo válidos para este episodio.", streamsFound: streams.length, allowedCandidates: candidates.length }, 422);
                    const target = new URL(selected.url);
          const mime = String(selected.mimeType || selected.type || selected.contentType || "").toLowerCase();
          const filename = String(selected.behaviorHints?.filename || selected.filename || "").toLowerCase();
          const isHLS = /\.m3u8(?:$|[?#])/i.test(target.href) || /mpegurl|application\/x-mpegurl|hls/.test(mime);
          const isDASH = /\.mpd(?:$|[?#])/i.test(target.href) || /dash|application\/dash\+xml/.test(mime);
          const directMedia = /\.(?:m3u8|mpd|mp4|m4v|mov|webm|ogv|ogg)(?:$|[?#])/i.test(target.href)
            || /\.(?:mp4|m4v|mov|webm|ogv|ogg)$/i.test(filename)
            || /^video\//.test(mime) || isHLS || isDASH
            || /googlevideo\.com$/.test(target.hostname);
          let playbackUrl = target.href;
          if (directMedia && !isDASH) {
            const proxy = new URL("/api/media-proxy", url.origin);
            proxy.searchParams.set("url", target.href);
            if (isHLS) proxy.searchParams.set("format", "hls");
            const suppliedHeaders = { ...(selected.headers || {}), ...(selected.behaviorHints?.proxyHeaders?.request || {}) };
            const safeHeaders = {};
            for (const [key, value] of Object.entries(suppliedHeaders)) {
              if (["referer","origin","user-agent","accept"].includes(key.toLowerCase()) && typeof value === "string" && value.length <= 1000 && !/[\r\n]/.test(value)) safeHeaders[key] = value;
            }
            if (Object.keys(safeHeaders).length) {
              const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(safeHeaders))));
              proxy.searchParams.set("h", encoded);
            }
            playbackUrl = proxy.href;
          }
          const result = { sourceUrl: target.href, playbackUrl, url: playbackUrl, provider: "animes",
            quality: selected.name || null, isHLS, isDASH, mode: directMedia ? "video" : "iframe",
            languageEvidence: latin ? "es-la" : "unverified", languageLabel: latin ? "Español latino" : "Idioma no verificado" };
          if (url.searchParams.get("resolve") === "json") return json({ data: result });
          if (directMedia) return new Response(null, { status: 302, headers: { "Location": playbackUrl, "Cache-Control": "no-store" } });
          return new Response(null, { status: 302, headers: { "Location": target.href, "Cache-Control": "no-store" } });
        }
        if (providerId === "animelatam" && url.pathname === "/api/anime/search") {
          if (query.length < 2) return json({ error: "Escribe al menos dos caracteres." }, 400);
          return await cached("animelatam:search:" + query.toLowerCase(), 300, async () => {
            const catalogs = ["animeav1", "henaojara", "latanime"];
            const outcomes = await Promise.allSettled(catalogs.map(async catalog => {
              const endpoint = "https://anine-latam.vercel.app/catalog/anime/" + catalog + "/search=" + encodeURIComponent(query) + ".json";
              const response = await fetch(endpoint, {
                headers: { "Accept": "application/json", "User-Agent": "Mozilla/5.0 MiAnime/1.0" },
                signal: request.signal
              });
              if (!response.ok) throw new Error(catalog + " HTTP " + response.status);
              const payload = await response.json();
              const message = String(payload?.message || "");
              if (/failed getting info|failed on search|requires valid|error/i.test(message)) throw new Error(message);
              const entries = Array.isArray(payload?.metas) ? payload.metas : [];
              return entries.map(item => ({
                id: String(item.id || ""),
                title: String(item.name || item.title || "Sin título"),
                name: String(item.name || item.title || "Sin título"),
                description: String(item.description || item.overview || ""),
                poster: String(item.poster || item.background || ""),
                genres: Array.isArray(item.genres) ? item.genres : [],
                providerCatalog: catalog,
                availableLanguages: ["es-la"]
              })).filter(item => item.id && item.title !== "Sin título");
            }));
            const successful = outcomes.filter(result => result.status === "fulfilled").map(result => result.value);
            if (!successful.length) {
              const reasons = outcomes.filter(result => result.status === "rejected").map(result => String(result.reason?.message || result.reason)).join("; ");
              throw new Error("AnimeLatam no pudo consultar sus catálogos: " + reasons.slice(0, 240));
            }
            const unique = new Map();
            for (const item of successful.flat()) {
              const key = item.title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
              if (!unique.has(key)) unique.set(key, item);
            }
            return Array.from(unique.values());
          });
        }
        if (providerId === "animelatam" && url.pathname === "/api/anime/content") {
          if (!/^(animeav1|henaojara|latanime):[a-zA-Z0-9._-]+$/.test(mediaId)) return json({ error: "Identificador AnimeLatam no válido." }, 400);
          return await cached("animelatam:content:" + mediaId, 180, async () => {
            const endpoint = "https://anine-latam.vercel.app/meta/series/" + encodeURIComponent(mediaId) + ".json";
            const response = await fetch(endpoint, {
              headers: { "Accept": "application/json", "User-Agent": "Mozilla/5.0 MiAnime/1.0" },
              signal: request.signal
            });
            if (!response.ok) throw new Error("AnimeLatam metadata HTTP " + response.status);
            const payload = await response.json();
            const message = String(payload?.message || "");
            if (/failed|error|wrong id|no search results/i.test(message)) throw new Error(message);
            const videos = Array.isArray(payload?.meta?.videos) ? payload.meta.videos : [];
            const units = videos.filter(video => video.available !== false).map((video, index) => ({
              id: String(video.id || ""),
              title: String(video.title || ("Episodio " + (video.episode || video.number || index + 1))),
              number: Number(video.episode || video.number) || index + 1,
              availableLanguages: ["es-la"],
              durationSeconds: Math.max(0, Number(payload?.meta?.runtime) || 0)
            })).filter(video => video.id);
            if (!units.length) throw new Error("AnimeLatam no devolvió episodios disponibles.");
            return units;
          });
        }
        if (providerId === "animelatam" && url.pathname === "/api/anime/play") {
          if (!/^(animeav1|henaojara|latanime):[a-zA-Z0-9._-]+:\d+$/.test(unitId)) return json({ error: "Identificador de episodio AnimeLatam no válido." }, 400);
          const endpoint = "https://anine-latam.vercel.app/stream/series/" + encodeURIComponent(unitId) + ".json";
          const response = await fetch(endpoint, {
            headers: { "Accept": "application/json", "User-Agent": "Mozilla/5.0 MiAnime/1.0" },
            signal: request.signal
          });
          if (!response.ok) return json({ error: "AnimeLatam streams HTTP " + response.status }, 502);
          const payload = await response.json();
          const message = String(payload?.message || "");
          if (/failed|error|wrong id/i.test(message)) return json({ error: message }, 502);
          const streams = Array.isArray(payload?.streams) ? payload.streams : [];
          const allowedHosts = ["allanime.day","allmanga.to","wixstatic.com","wixmp.com","mp4upload.com","fast4speed.rsvp","googlevideo.com","sharepoint.com","1drv.ms","1drv.com","animeav1.com","cdn.animeav1.com","henaojara.net","latanime.org","yourupload.com","uqload.com","streamtape.com","mixdrop.co","mixdrop.to","filemoon.sx","vidhide.com","vidguard.to","streamwish.to","voe.sx","hqq.tv","pdrain.com","doodstream.com","dood.pm","vidmoly.to","ok.ru"];
          for (const candidate of streams) {
            if (!candidate?.url || candidate.externalUrl) continue;
            let target;
            try { target = new URL(candidate.url); } catch (_) { continue; }
            const host = target.hostname.toLowerCase();
            if (target.protocol !== "https:" || !allowedHosts.some(domain => host === domain || host.endsWith("." + domain))) continue;
            const headers = {};
            for (const [key, value] of Object.entries(candidate.behaviorHints?.proxyHeaders?.request || {})) {
              if (["referer","origin","user-agent","accept"].includes(key.toLowerCase()) && typeof value === "string" && value.length <= 1000 && !/[\r\n]/.test(value)) headers[key] = value;
            }
            const proxy = new URL("/api/media-proxy", url.origin);
            proxy.searchParams.set("url", target.href);
            if (Object.keys(headers).length) {
              const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(headers))));
              proxy.searchParams.set("h", encoded);
            }
            const isHLS = /\.m3u8(?:$|[?#])/i.test(target.href);
            if (isHLS) proxy.searchParams.set("format", "hls");
            const result = { sourceUrl: target.href, playbackUrl: proxy.href, url: proxy.href, provider: "animelatam", quality: candidate.name || null, isHLS };
            if (url.searchParams.get("resolve") === "json") return json({ data: result });
            return new Response(null, { status: 302, headers: { "Location": proxy.href, "Cache-Control": "no-store", "Access-Control-Allow-Origin": request.headers.get("Origin") || url.origin } });
          }
          return json({ error: "AnimeLatam no entregó un enlace interno reproducible en español latino para este episodio." }, 502);
        }
        if (url.pathname === "/api/anime/search") {
          if (!provider || query.length < 2) return json({ error: "Proveedor o búsqueda no válidos." }, 400);
          return await cached("sdk:search:" + providerId + ":" + query.toLowerCase(), 300, () => provider.search(query, { signal: request.signal }));
        }
        if (url.pathname === "/api/anime/content") {
          if (!provider || !mediaId) return json({ error: "Proveedor o mediaId no válido." }, 400);
          return await cached("sdk:content:" + providerId + ":" + mediaId, 180, () => provider.fetchContentUnits(mediaId, { signal: request.signal }));
        }
        if (url.pathname === "/api/anime/subtitles") {
          const title = (url.searchParams.get("title") || "").trim().slice(0, 160);
          const episodeNumber = Math.max(1, Math.min(10000, Number(url.searchParams.get("episode")) || 1));
          if (!title) return json({ error: "Falta el título para buscar los subtítulos." }, 400);
          const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
          const wanted = normalize(title);
          const subtitleProviders = ["animeparadise", "anikoto", "megaplay"];
          const allowedSubtitleHosts = ["animeparadise.moe", "anikototv.to", "anikotoapi.site", "megaplay.buzz"];
          for (const subtitleProviderId of subtitleProviders) {
            const subtitleProvider = sdkProviders.get(subtitleProviderId);
            if (!subtitleProvider) continue;
            try {
              const matches = await subtitleProvider.search(title, { signal: request.signal });
              const match = (matches || []).find(item => {
                const candidate = normalize(item.title || item.name);
                return candidate && (candidate === wanted || candidate.startsWith(wanted + " ") || wanted.startsWith(candidate + " "));
              });
              if (!match) continue;
              const units = await subtitleProvider.fetchContentUnits(match.id, { signal: request.signal });
              const unit = (units || []).find((item, index) => (Number(item.number) || index + 1) === episodeNumber);
              if (!unit) continue;
              let trackInfo = null;
              if (typeof subtitleProvider.fetchUnitTracks === "function") {
                try { trackInfo = await subtitleProvider.fetchUnitTracks(unit.id, "sub", { signal: request.signal }); }
                catch (error) { console.info("No se pudieron consultar pistas de " + subtitleProviderId + ":", error?.message || error); }
              }
              let tracks = Array.isArray(trackInfo?.subtitles) ? trackInfo.subtitles : [];
              if (!tracks.length) {
                try {
                  const resolved = await subtitleProvider.resolveStream(unit.id, "sub", { signal: request.signal });
                  tracks = resolved?.type === "video" ? (resolved.streams || []).flatMap(stream => stream.subtitles || []) : [];
                  if (!trackInfo && resolved?.type === "video") trackInfo = { headers: resolved.streams?.[0]?.headers || {} };
                } catch (error) { console.info("No se pudieron resolver pistas de " + subtitleProviderId + ":", error?.message || error); }
              }
              for (const track of tracks) {
                const language = String(track?.language || "").trim();
                if (!/^es(?:[-_]|$)/i.test(language) && !/español|spanish/i.test(String(track?.label || ""))) continue;
                let target;
                try { target = new URL(track.url); } catch (_) { continue; }
                const host = target.hostname.toLowerCase();
                if (target.protocol !== "https:" || !allowedSubtitleHosts.some(domain => host === domain || host.endsWith("." + domain))) continue;
                try {
                  const headers = { "Accept": "text/vtt,text/plain,*/*", "User-Agent": "Mozilla/5.0 MiAnime/1.0" };
                  for (const [key, value] of Object.entries(trackInfo?.headers || {})) {
                    if (["referer", "origin", "user-agent", "accept"].includes(key.toLowerCase()) && typeof value === "string" && value.length <= 1000 && !/[\r\n]/.test(value)) headers[key] = value;
                  }
                  const response = await fetch(target.href, { headers, redirect: "follow", signal: request.signal });
                  if (!response.ok) continue;
                  const text = await response.text();
                  if (!text.trim() || text.length > 10 * 1024 * 1024 || !/-->/m.test(text)) continue;
                  return json({ data: { subtitles: [{ language: language || "es", label: String(track.label || "Español"), format: String(track.format || (target.pathname.toLowerCase().endsWith(".srt") ? "srt" : "vtt")).toLowerCase(), text, provider: subtitleProviderId }] } });
                } catch (error) { console.info("Falló la descarga de subtítulos de " + subtitleProviderId + ":", error?.message || error); }
              }
            } catch (error) {
              if (error?.name === "AbortError") throw error;
              console.info("Proveedor de subtítulos no disponible (" + subtitleProviderId + "):", error?.message || error);
            }
          }
          return json({ data: { subtitles: [], reason: "No se encontró una pista de subtítulos en español para este episodio en las fuentes alternativas." } });
        }
        if (url.pathname === "/api/anime/play") {
          const fallbackProviderId = (url.searchParams.get("fallbackProvider") || "").toLowerCase();
          const fallbackUnitId = (url.searchParams.get("fallbackUnitId") || "").trim().slice(0, 300);
          const attempts = [{ provider, unitId, providerId }];
          if (fallbackProviderId && fallbackUnitId) attempts.push({ provider: sdkProviders.get(fallbackProviderId), unitId: fallbackUnitId, providerId: fallbackProviderId });
          const allowedHosts = ["allanime.day","allmanga.to","wixstatic.com","wixmp.com","mp4upload.com","fast4speed.rsvp","googlevideo.com","sharepoint.com","1drv.ms","1drv.com","anineko.to","megaplay.buzz","anikototv.to","anikotoapi.site","animeparadise.moe","stream.animeparadise.moe","mangadex.org","uploads.mangadex.org","weebcentral.com","mangapill.com","animeav1.com","cdn.animeav1.com","henaojara.net","latanime.org","tioanime.com","yourupload.com","uqload.com","streamtape.com","mixdrop.co","mixdrop.to","filemoon.sx","vidhide.com","vidguard.to","streamwish.to","voe.sx","hqq.tv","pdrain.com","doodstream.com","dood.pm","vidmoly.to","ok.ru","vidsrc.sh","cdn.vidsrc.sh","animeav1.net","henaojara.com","latanime.com","tioanime.net"]
          for (const attempt of attempts) {
            if (!attempt.provider || !attempt.unitId) continue;
            const result = await attempt.provider.resolveStream(attempt.unitId, language, { signal: request.signal });
            const streams = result?.type === "video" && Array.isArray(result.streams) ? result.streams : [];
            for (const candidate of streams) {
              let target;
              try { target = new URL(candidate.sourceUrl || candidate.url || ''); } catch (_) { continue; }
              const host = target.hostname.toLowerCase();
              if (target.protocol !== "https:" || !allowedHosts.some(domain => host === domain || host.endsWith("." + domain))) continue;
              const suppliedHeaders = { ...(candidate.headers || {}), ...(candidate.behaviorHints?.proxyHeaders?.request || {}) };
              const headers = {};
              for (const [key, value] of Object.entries(suppliedHeaders)) {
                if (["referer","origin","user-agent","accept"].includes(key.toLowerCase()) && typeof value === "string" && value.length <= 1000 && !/[\r\n]/.test(value)) headers[key] = value;
              }
              const mime = String(candidate.mimeType || candidate.type || candidate.contentType || "").toLowerCase();
              const isHLS = !!(candidate.isHLS || candidate.isHls || /mpegurl|m3u8|hls/.test(mime) || /\.m3u8(?:$|[?#])/i.test(target.href));
              const isDASH = /\.mpd(?:$|[?#])/i.test(target.href) || /dash|application\/dash\+xml/.test(mime);
              const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(headers))));
              const proxy = new URL("/api/media-proxy", url.origin);
              proxy.searchParams.set("url", target.href);
              if (Object.keys(headers).length) proxy.searchParams.set("h", encoded);
              if (isHLS) proxy.searchParams.set("format", "hls");
              const playbackUrl = isDASH ? target.href : proxy.href;
              if (url.searchParams.get("resolve") === "json") return json({ data: { sourceUrl: target.href, playbackUrl, url: playbackUrl, provider: attempt.providerId, quality: candidate.quality || candidate.name || null, isHLS, isDASH } });
              return new Response(null, { status: 302, headers: { "Location": playbackUrl, "Cache-Control": "no-store", "Access-Control-Allow-Origin": request.headers.get("Origin") || url.origin } });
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
      if (!["anilist", "mal", "mangadex", "animelatam"].includes(source)) return json({ error: "Proveedor no permitido." }, 400);
      if (mode === "search" && query.length < 2) return json({ error: "Escribe al menos dos caracteres." }, 400);
      if (mode === "info" && !(source === "mangadex" ? /^[0-9a-f-]{36}$/i.test(id) : /^\d{1,12}$/.test(id))) return json({ error: "Identificador no válido." }, 400);
      if (source === "animelatam" ? mode !== "search" : !["search", "trending", "popular", "seasonal", "top", "info"].includes(mode)) return json({ error: "Consulta no permitida." }, 400);
      try {
        let upstream, init = { headers: { "Accept": "application/json" } };
        if (source === "animelatam") {
          const catalogs = ["animeav1", "henaojara", "latanime"];
          const results = await Promise.all(catalogs.map(async catalog => {
            const endpoint = "https://anine-latam.vercel.app/catalog/anime/" + catalog + "/search=" + encodeURIComponent(query) + ".json";
            try {
              const response = await fetch(endpoint, { headers: { "Accept": "application/json", "User-Agent": "Mozilla/5.0 MiAnime/1.0" }, signal: request.signal });
              if (!response.ok) return { catalog, ok: false, status: response.status, items: [] };
              const payload = await response.json();
              const providerMessage = String(payload?.message || "");
              if (/failed getting info|failed on search|requires valid|error/i.test(providerMessage)) {
                return { catalog, ok: false, status: response.status, error: providerMessage.slice(0, 180), items: [] };
              }
              const entries = Array.isArray(payload) ? payload : Array.isArray(payload?.metas) ? payload.metas : Array.isArray(payload?.data) ? payload.data : Array.isArray(payload?.results) ? payload.results : Array.isArray(payload?.items) ? payload.items : [];
              const items = entries.map(item => ({
                id: String(item.id || item.sourceId || ""),
                type: item.type || "series",
                name: String(item.name || item.title || item.title_es || item.name_es || "Sin título"),
                poster: item.poster || item.background || item.logo || "",
                description: item.description || item.overview || "",
                genres: Array.isArray(item.genres) ? item.genres : [],
                releaseInfo: item.releaseInfo || item.year || "",
                source: "AnimeLatam",
                catalog
              })).filter(item => item.id && item.name !== "Sin título");
              return { catalog, ok: true, items };
            } catch (error) {
              if (error?.name === "AbortError") throw error;
              return { catalog, ok: false, error: String(error?.message || error).slice(0, 180), items: [] };
            }
          }));
          const successful = results.filter(result => result.ok);
          if (!successful.length) {
            return json({
              error: "AnimeLatam no está respondiendo desde sus catálogos. No se devolvieron resultados vacíos como si la búsqueda hubiera sido correcta.",
              providers: results.map(({ catalog, status, error }) => ({ catalog, status: status || null, error: error || null }))
            }, 502);
          }
          const unique = new Map();
          for (const item of successful.flatMap(result => result.items)) {
            const key = item.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
            if (!unique.has(key)) unique.set(key, item);
          }
          const response = json({ data: Array.from(unique.values()), providers: results.map(({ catalog, ok, status, error, items }) => ({ catalog, ok, status: status || null, error: error || null, count: items.length })) });
          response.headers.set("Cache-Control", "public, max-age=60, s-maxage=120");
          return response;
        }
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
          const path = mode === "info" ? `/manga/${id}?includes[]=cover_art&includes[]=author&includes[]=artist` : `/manga?title=${encodeURIComponent(query)}&limit=20&offset=${(page-1)*20}&includes[]=cover_art&includes[]=author&includes[]=artist&availableTranslatedLanguage[]=es-la&contentRating[]=safe&contentRating[]=suggestive`;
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

    return env.ASSETS.fetch(request);
  }
};
