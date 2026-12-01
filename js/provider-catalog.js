// Catálogo virtual de proveedores: no escribe en Supabase ni altera el catálogo local.
const PROVIDERS = [
  ["auto","Todas las fuentes"],
  ["allmanga","AllManga"],
  ["animeparadise","AnimeParadise"],
  ["anikoto","Anikoto"],
  ["megaplay","MegaPlay"],
  ["gogoanime","Gogoanime"],
  ["animes","AnimES"]
];
const PREF_KEY = "mi-anime-provider-catalog-v1";
const $ = id => document.getElementById(id);
let selectedProvider = "local";
let requestController = null;
let activeTitle = null;
let activeUnits = [];

function safeText(value){return String(value ?? "").replace(/[<>]/g,"").trim();}
function escapeHtml(value){return String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function providerName(id){return PROVIDERS.find(x=>x[0]===id)?.[1]||id;}
async function api(path,params,signal){
 const response=await fetch("/api/"+path+"?"+new URLSearchParams(params),{signal,headers:{accept:"application/json"}});
 const payload=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(payload.error||"HTTP "+response.status);
 return payload.data;
}
function ensureControls(){
 const head=document.querySelector(".catalog-results-head");
 if(!head||$("providerCatalogSelect"))return;
 const wrap=document.createElement("div");
 wrap.className="provider-catalog-controls";
 wrap.style.cssText="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px";
 const label=document.createElement("label");label.textContent="Catálogo:";
 const select=document.createElement("select");select.id="providerCatalogSelect";select.setAttribute("aria-label","Elegir catálogo");
 select.style.cssText="max-width:220px;min-height:40px";
 select.add(new Option("Mi Anime (biblioteca)","local"));
 PROVIDERS.forEach(([id,name])=>select.add(new Option(name,id)));
 const note=document.createElement("small");note.id="providerCatalogStatus";note.className="muted";note.setAttribute("role","status");note.setAttribute("aria-live","polite");
 wrap.append(label,select,note);head.append(wrap);
 try{const saved=localStorage.getItem(PREF_KEY);if(saved&&[...select.options].some(o=>o.value===saved))selectedProvider=saved;}catch{}
 select.value=selectedProvider;
 select.addEventListener("change",()=>{
  selectedProvider=select.value;
  try{localStorage.setItem(PREF_KEY,selectedProvider);}catch{}
  const search=$("search");if(search){search.dispatchEvent(new Event("input",{bubbles:true}));}
  if(selectedProvider==="local"){note.textContent="";return;}
  searchRemote();
 });
}
function setStatus(message,error=false){const el=$("providerCatalogStatus");if(el){el.textContent=message;el.style.color=error?"#ff7777":"";}}
function renderCards(items){
 const host=$("catalog");if(!host)return;
 host.replaceChildren(...items.slice(0,40).map(item=>{
  const title=safeText(item.title||item.name||"Sin título");
  const card=document.createElement("article");card.className="anime-card";
  const poster=item.thumbnailUrl||item.poster||item.cover||"https://placehold.co/600x900/151515/eeeeee?text=ANIME";
  card.innerHTML='<div class="card-poster"><img loading="lazy" alt=""><span class="card-type">SERIE</span><button class="card-play" type="button" aria-label="Abrir">▶</button></div><div class="card-meta"><b></b><small></small></div>';
  const img=card.querySelector("img");img.src=poster;img.onerror=()=>{img.onerror=null;img.src="https://placehold.co/600x900/151515/eeeeee?text=ANIME";};
  card.querySelector(".card-meta b").textContent=title;
  card.querySelector(".card-meta small").textContent=providerName(item.providerId||selectedProvider);
  card.addEventListener("click",()=>openProviderTitle({...item,title,providerId:item.providerId||selectedProvider}));
  return card;
 }));
 const count=$("catalogCount");if(count)count.textContent=items.length+" resultados · "+(selectedProvider==="auto"?"Todas las fuentes":providerName(selectedProvider));
 $("emptyState")?.classList.toggle("hidden",items.length>0);
}
async function searchRemote(){
 const query=$("search")?.value.trim()||"";
 if(selectedProvider==="local"||query.length<2)return;
 requestController?.abort();requestController=new AbortController();
 setStatus("Buscando en "+providerName(selectedProvider)+"…");
 try{
  const sources=selectedProvider==="auto"?PROVIDERS.filter(([id])=>id!=="auto").map(([id])=>id):[selectedProvider];
  const batches=await Promise.all(sources.map(async provider=>{
   try{const data=await api("anime/search",{provider,q:query},requestController.signal);return (Array.isArray(data)?data:[]).map(item=>({...item,providerId:provider}));}
   catch(error){if(error.name==="AbortError")throw error;console.info("Proveedor no disponible:",provider,error.message);return [];}
  }));
  const items=batches.flat();
  if(!items.length){renderCards([]);setStatus("Ningún proveedor encontró títulos disponibles.");return;}
  renderCards(items);setStatus(items.length+" títulos encontrados en "+sources.length+" fuente(s).");
 }catch(error){
  if(error.name==="AbortError")return;
  renderCards([]);setStatus("Esta fuente no está disponible: "+error.message,true);
 }
}
function ensureModal(){
 let modal=$("providerCatalogModal");if(modal)return modal;
 modal=document.createElement("div");modal.id="providerCatalogModal";
 modal.style.cssText="display:none;position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.88);overflow:auto;padding:20px";
 modal.innerHTML='<section style="max-width:900px;margin:4vh auto;background:#111722;color:#fff;border:1px solid #303b4b;border-radius:18px;padding:20px"><div style="display:flex;justify-content:space-between;gap:12px;align-items:center"><div><small id="providerModalSource" style="color:#9aa8bb"></small><h2 id="providerModalTitle" style="margin:6px 0"></h2></div><button id="providerModalClose" type="button" class="secondary">Cerrar ×</button></div><p id="providerModalDescription" style="color:#b8c2d0"></p><div id="providerModalUnits" class="episode-list"></div><p id="providerModalStatus" role="status" style="color:#aab7c8"></p></section>';
 document.body.append(modal);
 $("providerModalClose").onclick=()=>{modal.style.display="none";activeTitle=null;};
 modal.addEventListener("click",e=>{if(e.target===modal)modal.style.display="none";});
 return modal;
}
async function openProviderTitle(item){
 activeTitle=item;const modal=ensureModal();modal.style.display="block";
 $("providerModalSource").textContent=providerName(item.providerId);
 $("providerModalTitle").textContent=item.title;
 $("providerModalDescription").textContent=safeText(item.description||item.synopsis||"Contenido obtenido directamente del proveedor. No se guarda en tu biblioteca.");
 $("providerModalUnits").replaceChildren();$("providerModalStatus").textContent="Cargando episodios…";
 try{
  const units=await api("anime/content",{provider:item.providerId,mediaId:item.id});
  activeUnits=Array.isArray(units)?units:[];
  if(!activeUnits.length){$("providerModalStatus").textContent="Este título no tiene episodios disponibles en la fuente.";return;}
  $("providerModalUnits").replaceChildren(...activeUnits.slice(0,150).map((unit,index)=>{
   const row=document.createElement("article");row.className="episode-row netflix-episode";
   const title=safeText(unit.title||"Episodio "+(unit.number||index+1));
   row.innerHTML='<div class="episode-info"><div class="episode-heading"><span class="episode-number">'+String(unit.number||index+1).padStart(2,"0")+'</span><b></b></div><small>Fuente: '+escapeHtml(providerName(item.providerId))+'</small></div><button class="secondary episode-play" type="button">Reproducir</button>';
   row.querySelector("b").textContent=title;
   row.querySelector("button").onclick=()=>resolveAndPlay(unit,title,row);
   return row;
  }));
  $("providerModalStatus").textContent=activeUnits.length+" episodios encontrados. La reproducción se abrirá en el reproductor de Mi Anime.";
 }catch(error){$("providerModalStatus").textContent="No se pudieron cargar los episodios: "+error.message;}
}
async function resolveAndPlay(unit,title,row){
 const button=row.querySelector("button");
 const languages=(Array.isArray(unit.availableLanguages)?unit.availableLanguages:[]).map(value=>String(value||"").toLowerCase().replace(/_/g,"-"));
 const latinoTags=["es-la","es-419","lat","latam","dub-latam","spanish-latin","espanol-latino","es-mx","es-ar","es-co","es-cl","es-do","es-ve","es-pe","es-uy","es-ec","es-bo","es-py","es-gt","es-hn","es-sv","es-ni","es-cr","es-pa","es-cu","es-pr"];
 if(activeTitle?.providerId!=="animes"&&!languages.some(value=>latinoTags.includes(value))){setStatus("No se puede reproducir como español latino: la fuente no confirma el idioma de audio.");return;}
 button.disabled=true;button.textContent=activeTitle?.providerId==="animes"?"Resolviendo fuente…":"Resolviendo audio latino…";
 try{
  // Usar el resolvedor unificado: normaliza sourceUrl/url, cabeceras y HLS/DASH.
  const result=await api("anime/play",{provider:activeTitle.providerId,unitId:unit.id,language:"dub",resolve:"json"});
  const url=result?.playbackUrl||result?.url||"";
  if(!url)throw new Error("El proveedor encontró el episodio, pero no entregó una URL reproducible.");
  const target=new URL(url,location.href);
  if(target.protocol!=="https:"&&target.origin!==location.origin)throw new Error("El proveedor devolvió una URL de reproducción no segura.");
  const iframeSource=result?.mode==="iframe"&&result?.provider==="animes"&&target.protocol==="https:"&&target.origin!==location.origin;
  const dashSource=result?.isDASH===true&&target.protocol==="https:"&&target.origin!==location.origin;
  const proxiedVideo=target.origin===location.origin&&target.pathname==="/api/media-proxy";
  if(!proxiedVideo&&!iframeSource&&!dashSource)throw new Error("El Worker no devolvió una ruta de vídeo o un reproductor externo válido.");
  window.dispatchEvent(new CustomEvent("mi-anime:play-provider-source",{detail:{url:target.href,title:activeTitle.title+" · "+title,provider:result.provider||activeTitle.providerId,mode:result.mode||"video",languageEvidence:result.languageEvidence||"unverified",mediaType:result.isHLS?"hls":result.isDASH?"dash":iframeSource?"iframe":"video"}}));
  if(result?.languageEvidence!=="es-la")setStatus("Fuente abierta. El idioma del audio no está verificado; puede variar según el enlace.");
  $("providerCatalogModal").style.display="none";
 }catch(error){$("providerModalStatus").textContent="No se pudo iniciar la reproducción: "+error.message;button.disabled=false;button.textContent="Reintentar";}
}
function init(){
 ensureControls();
 const search=$("search");if(search)search.addEventListener("input",()=>{if(selectedProvider!=="local")setTimeout(searchRemote,180);});
 ["genreFilter","sortFilter"].forEach(id=>$(id)?.addEventListener("change",()=>{if(selectedProvider!=="local")setTimeout(searchRemote,180);}));
 document.querySelectorAll("[data-view]").forEach(button=>button.addEventListener("click",()=>{if(selectedProvider!=="local")setTimeout(searchRemote,220);}));
 if(selectedProvider!=="local"){if(search&&search.value.trim().length>=2)searchRemote();}
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
