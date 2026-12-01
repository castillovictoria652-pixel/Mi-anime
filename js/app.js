import { createClient } from './supabase-loader.js';
import { initRustEngine } from './rust-engine.js';
import { createDiagnostics } from './diagnostics.js';
import { initCatalogDiscovery } from './catalog-discovery.js?v=20261128-animes-vidsrc-v1';
import { readNativePlatform, buildIntegrationStatus } from './platform-contracts.js';
import { createNativePlayer } from './native-player.js';

// Rust se reserva para análisis costosos de manifiestos; las operaciones ligeras permanecen en JavaScript.
const rustEngineReady = initRustEngine();

const SUPABASE_URL='https://decgateulvuuxofksmii.supabase.co';
const SUPABASE_KEY='sb_publishable_uoeZPmJbAQeDh-lrS27F0g_ZqE8HfWk';
const ADMIN_EMAIL='castillovictoria652@gmail.com';
const supabase=createClient(SUPABASE_URL,SUPABASE_KEY);
const $=id=>document.getElementById(id);
const androidNative=window.MiAnimeAndroid||null;
const androidPlatform=readNativePlatform(androidNative);
window.MiAnimePlatform=Object.freeze({platform:androidPlatform.platform||'web',native:!!androidPlatform.native,bridgeVersion:androidPlatform.bridgeVersion||null,sdkInt:androidPlatform.sdkInt||null,webViewVersion:androidPlatform.webViewVersion||null,capabilities:Object.freeze(androidPlatform.capabilities||{})});
// La presentación inmersiva solicitada se aplica solo al navegador web; la APK conserva su interfaz actual.
document.documentElement.classList.toggle('mianime-web',!window.MiAnimePlatform.native);
// La consola diagnóstica completa se inicializa después del estado principal.
function registerMiAnimeServiceWorker(){if(!('serviceWorker'in navigator)||location.protocol!=='https:')return;navigator.serviceWorker.register('/sw.js?v=20261128-playback-rate-v2',{scope:'/'}).then(reg=>{if(reg.waiting)window.dispatchEvent(new CustomEvent('mianime:update-ready'));reg.addEventListener('updatefound',()=>{const worker=reg.installing;if(!worker)return;worker.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)window.dispatchEvent(new CustomEvent('mianime:update-ready'));});});}).catch(error=>console.info('Service worker no disponible:',error));}
if(document.readyState==='complete')registerMiAnimeServiceWorker();else window.addEventListener('load',registerMiAnimeServiceWorker,{once:true});
function syncNativePlayback(active){try{androidNative?.setKeepScreenOn?.(!!active);}catch(error){console.info('Puente Android no disponible:',error);}}
function syncNativeOrientation(mode){try{if(window.MiAnimePlatform.native)androidNative?.setOrientation?.(mode);}catch(error){console.info('Orientación nativa no disponible:',error);}}
function syncNativeImmersive(enabled){try{if(window.MiAnimePlatform.native)androidNative?.setImmersiveMode?.(!!enabled);}catch(error){console.info('Modo inmersivo nativo no disponible:',error);}}
// El motor usa directamente el elemento <video> HTML5; no envuelve ni sustituye el nodo.
let subtitleTimingAdjustmentMs=0;
let assSubtitleRenderer=null,assSubtitleModulePromise=null;
async function renderAssSubtitle(source,language='es',originalUrl=''){
 const video=mediaEl();if(!video)throw new Error('No se encontró el vídeo.');
 // No iniciar JASSUB: su Worker intenta clonar callbacks de fuentes locales
 // y falla en navegadores y WebView. ASS/SSA se convierte directamente a WebVTT.
 try{
  const compatibleVtt=convertAssSubtitleToVtt(String(source||''));
  installExternalSubtitle(compatibleVtt,language,originalUrl,'ass-native');
  diagnostics?.record?.('player.ass-native',{renderer:'html5-webvtt'},'info');
  msg('playerNotice','Subtítulos ASS activos en modo compatible. Los estilos avanzados pueden variar.');
 }catch(error){
  clearExternalSubtitle();
  throw new Error('No se pudo convertir el archivo ASS/SSA: '+(error?.message||'formato no compatible'));
 }
}
function mediaEl(){return $('player')||null;}
function mediaDuration(){const value=Number(mediaEl()?.duration);return Number.isFinite(value)&&value>0?value:0;}
function onMediaPlaying(){syncNativePlayback(true);}
function onMediaStopped(){syncNativePlayback(false);}
window.addEventListener('pagehide',()=>{syncNativePlayback(false);syncNativeOrientation('auto');syncNativeImmersive(false);});
document.addEventListener('visibilitychange',()=>{syncNativePlayback(!document.hidden&&!mediaEl()?.paused);});
const OFFLINE_KEY='miAnimeOfflineCatalogV1';
const GUEST_HISTORY_KEY='miAnimeGuestHistoryV1';
const USER_HISTORY_KEY='miAnimeUserHistoryV1';
function loadGuestHistory(){
 try{
  const rows=JSON.parse(localStorage.getItem(GUEST_HISTORY_KEY)||'[]');
  state.history=Array.isArray(rows)?rows.filter(row=>row&&row.episode_id&&row.series_id).slice(0,30):[];
  state.watched=new Set(state.history.filter(row=>row.duration_seconds>0&&row.progress_seconds>=row.duration_seconds-15).map(row=>String(row.episode_id)));
 }catch(error){state.history=[];state.watched=new Set();diagnostics.record('history.local-read-error',{message:error.message},'warning');}
}
function loadCachedUserHistory(){
 if(!state.user?.id)return;
 try{
  const rows=JSON.parse(localStorage.getItem(USER_HISTORY_KEY+':'+state.user.id)||'[]');
  state.history=Array.isArray(rows)?rows.filter(row=>row&&row.episode_id&&row.series_id).slice(0,30):[];
  state.watched=new Set(state.history.filter(row=>row.duration_seconds>0&&row.progress_seconds>=row.duration_seconds*.95).map(row=>String(row.episode_id)));
 }catch(error){state.history=[];state.watched=new Set();diagnostics.record('history.cache-read-error',{message:error.message},'warning');}
}
function saveCachedUserHistory(){
 if(!state.user?.id)return;
 try{localStorage.setItem(USER_HISTORY_KEY+':'+state.user.id,JSON.stringify(state.history.slice(0,30)));}
 catch(error){diagnostics.record('history.cache-write-error',{message:error.message},'warning');}
}
function saveGuestProgress(ep,seconds,duration){
 if(!ep?.id||seconds<=2)return;
 const row={episode_id:ep.id,series_id:String(ep.series_id),progress_seconds:Math.floor(seconds),duration_seconds:Math.floor(duration||0),updated_at:new Date().toISOString()};
 try{
  const rows=JSON.parse(localStorage.getItem(GUEST_HISTORY_KEY)||'[]');
  const list=Array.isArray(rows)?rows.filter(item=>String(item.episode_id)!==String(ep.id)):[];
  list.unshift(row);
  state.history=list.slice(0,30);
  localStorage.setItem(GUEST_HISTORY_KEY,JSON.stringify(state.history));
  renderContinue();
 }catch(error){diagnostics.record('history.local-write-error',{message:error.message},'warning');}
}

function restoreOfflineCatalog(){try{const saved=JSON.parse(localStorage.getItem(OFFLINE_KEY)||'null');if(!saved?.titles)return false;state.titles=saved.titles.map(normTitle);rebuildSearchIndex();state.seasons=saved.seasons||[];state.episodes=saved.episodes||[];state.watchlist=new Set(JSON.parse(localStorage.getItem('miAnimeWatchlistV1')||'[]').map(String));if(state.guest)loadGuestHistory();else loadCachedUserHistory();state.genres=[...new Set(state.titles.flatMap(x=>String(x.genres||'').split(',').map(s=>s.trim()).filter(Boolean)))].sort();render();return true;}catch(e){console.warn('No se pudo recuperar el catálogo local',e);return false;}}
function saveOfflineCatalog(titles,seasons,episodes){try{localStorage.setItem(OFFLINE_KEY,JSON.stringify({savedAt:Date.now(),titles,seasons,episodes}));}catch(e){console.warn('No hay espacio para guardar el catálogo local',e);}}

const state={user:null,admin:false,guest:false,titles:[],seasons:[],episodes:[],genres:[],watchlist:new Set(),history:[],watched:new Set(),selected:null,selectedSeason:null,activeEpisode:null,episodeQueue:[],playerEngine:null,view:'home',publicSiteUrl:'',searchIndex:new Map(),playerRetryCount:0,playerRetryTimer:null,currentSourceUrl:'',currentSourceType:'video/mp4',resumeAt:0,currentAudioLanguage:localStorage.getItem('miAnimeAudioLanguageV1')||'es',dataLoaded:false};
// Puente único: la nueva UI del reproductor controla el motor activo.
window.MiAnimePlayerEngine=()=>state.playerEngine;
function publishStreamHubCatalog(){
 const frame=document.getElementById('streamhubFrame');if(!frame?.contentWindow)return;
 const items=state.titles.map(t=>{
  const seasons=state.seasons.filter(s=>String(s.series_id)===String(t.id)).sort((a,b)=>a.season_number-b.season_number);
  const episodes=state.episodes.filter(ep=>String(ep.series_id)===String(t.id)).sort((a,b)=>a.episode_number-b.episode_number).map(ep=>({
   id:ep.id,title:ep.title||'Episodio '+ep.episode_number,episode_number:ep.episode_number,season_id:ep.season_id,
   season_name:state.seasons.find(s=>String(s.id)===String(ep.season_id))?.name||'Temporada',
   source_url:ep.source_url||ep.url||'',vidsrc_url:ep.vidsrc_url||'',subtitle_url:ep.subtitle_url||'',subtitle_language:ep.subtitle_language||'es',
   duration_seconds:ep.duration_seconds||0,description:ep.description||''
  }));
  const firstEpisode=episodes[0];
  return {id:t.id,title:t.name,year:t.year||'',genre:t.genres||'Anime',description:t.description||'',poster:t.poster||'',backdrop:t.poster||'',type:t.type||'series',media_category:t.media_category||'anime',src:t.type==='movie'?(t.url||''):(firstEpisode?.source_url||''),episodes,seasons};
 });
 frame.contentWindow.postMessage({type:'MIANIME_STREAMHUB_CATALOG',items},location.origin);
}
window.addEventListener('message',event=>{
 if(event.origin!==location.origin)return;
 const frame=document.getElementById('streamhubFrame');
 if(!frame||event.source!==frame.contentWindow)return;
 if(event.data?.type==='MIANIME_STREAMHUB_CATALOG_REQUEST')publishStreamHubCatalog();
 if(event.data?.type==='MIANIME_ADMIN_EDIT_EPISODE'){
  if(!adminOnly())return;
  const episode=state.episodes.find(item=>String(item.id)===String(event.data.episodeId));
  if(!episode){alert('No se encontró este episodio en el catálogo.');return;}
  const owner=titleById(episode.series_id);
  if(!owner){alert('No se encontró el anime al que pertenece este episodio.');return;}
  state.selected=owner;state.selectedSeason=episode.season_id;
  history.pushState({miAnimeRoute:'admin',returnView:state.view,editEpisodeId:String(episode.id)},'',appRouteUrl('admin'));
  setPageRouteClass('admin');renderAdmin();modal('adminModal',true);editEpisode(episode);
 }
});

try{localStorage.removeItem('miAnimeMuxApiUrl');localStorage.removeItem('miAnimeCloudinary');}catch{}
const normalizeSearchText=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
function classifyMediaUrlJS(value){
 const raw=String(value??'').trim();if(!raw)return 'empty';
 if(/^blob:/i.test(raw))return 'blob';if(/^data:/i.test(raw))return 'data';
 let parsed;try{parsed=new URL(raw,location.href);}catch{return 'unknown';}
 const host=parsed.hostname.toLowerCase(),url=parsed.href.toLowerCase(),path=parsed.pathname.toLowerCase();
 if(/stream\.mux\.com\//.test(url))return 'mux-hls';
 if(/youtube\.com|youtu\.be/.test(host))return 'youtube';
 if(/vimeo\.com$/.test(host))return 'vimeo';
 if(/dailymotion\.com$|dai\.ly$/.test(host))return 'dailymotion';
 if(host==='drive.google.com')return 'google-drive';
 if(/mega\.(?:nz|co\.nz)$/.test(host))return 'mega';
 if(/dropbox(?:usercontent)?\.com$/.test(host))return 'dropbox';
 if(host==='res.cloudinary.com')return 'cloudinary';
 const declared=(parsed.searchParams.get('mime')||parsed.searchParams.get('type')||parsed.searchParams.get('format')||'').toLowerCase();
 if(/mpegurl|m3u8|hls/.test(declared))return 'hls';
 if(/dash|mpd/.test(declared))return 'dash';
 if(/^video\//.test(declared)||/mp4|webm|ogg/.test(declared))return 'mp4';
 if(/\.m3u8$/.test(path))return 'hls';if(/\.mpd$/.test(path))return 'dash';
 if(/\.(?:mp4|m4v|mov|mp4v|mpeg|mpg)$/.test(path))return 'mp4';
 if(/\.webm$/.test(path))return 'webm';
 if(/\.(?:ogv|ogg)$/.test(path))return 'ogg';
 return /^https?:$/.test(parsed.protocol)?'web-url':'unknown';
}
function rebuildSearchIndex(){state.searchIndex=new Map(state.titles.map(title=>[String(title.id),normalizeSearchText([title.name,title.description,title.genres].join(' '))]));}

const diagnostics=createDiagnostics();
window.MiAnimeIntegrationStatus=()=>buildIntegrationStatus({
 platform:window.MiAnimePlatform,
 rust:window.MiAnimeRuntime||null,
 supabaseClientReady:!!supabase,
 serviceWorkerSupported:'serviceWorker'in navigator,
 nativePlayerReady:typeof createNativePlayer==='function',
 nativeVideoReady:!!$('player'),
 origin:location.origin
});
window.MiAnimeDiagnostics=()=>diagnostics.snapshot({
 integration:window.MiAnimeIntegrationStatus(),
 platform:window.MiAnimePlatform,
 engine:window.MiAnimeRuntime||null,
 online:navigator.onLine,
 serviceWorker:'serviceWorker'in navigator,
 viewport:{width:window.innerWidth,height:window.innerHeight,devicePixelRatio:window.devicePixelRatio||1},
 device:{cores:navigator.hardwareConcurrency||null,memoryGb:navigator.deviceMemory||null},
 network:{effectiveType:navigator.connection?.effectiveType||null,downlink:navigator.connection?.downlink||null},
 memory:performance.memory?{usedHeapMb:Math.round(performance.memory.usedJSHeapSize/1048576),totalHeapMb:Math.round(performance.memory.totalJSHeapSize/1048576),limitHeapMb:Math.round(performance.memory.jsHeapSizeLimit/1048576)}:null,
 player:{active:!!state.activeEpisode,paused:mediaEl()?.paused??true,readyState:mediaEl()?.readyState??0,native:!!state.playerEngine}
});
diagnostics.record('app.initialized',{platform:window.MiAnimePlatform?.platform||'web',contractVersion:'1.0.0'});
window.addEventListener('mianime:rust-ready',event=>diagnostics.record('rust.ready',event.detail||{}));
window.addEventListener('mianime:rust-fallback',event=>diagnostics.record('rust.fallback',{reason:event.detail?.reason||'No disponible'} ,'warning'));
window.addEventListener('mianime:update-ready',()=>diagnostics.record('service-worker.update-ready'));

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const msg=(id,text)=>{if($(id))$(id).textContent=text||''};
const modal=(id,open=true)=>$(id).classList.toggle('open',open);
const adminOnly=()=>{if(!state.admin){alert('Solo la cuenta administradora puede realizar esta acción.');return false;}return true;};
const normTitle=r=>({...r,name:r.name||r.titulo||r.title||'Sin título',type:r.type||r.tipo||'series',media_category:r.media_category||(r.type==='movie'?'movie':'anime'),description:r.description||r.descripcion||'',poster:r.poster||r.portada||'',url:r.url||'',rating:Number(r.rating||0)});
const isDrive=u=>/drive\.google\.com/i.test(u||'');
const driveEmbed=u=>{const m=(u||'').match(/\/d\/([\w-]+)/)|| (u||'').match(/[?&]id=([\w-]+)/);return m?'https://drive.google.com/file/d/'+m[1]+'/preview':u;};
const isMega=u=>/(?:mega\.nz|mega\.co\.nz)\/(?:file|embed)\//i.test(u||'');
const megaEmbed=u=>{const m=(u||'').match(/(?:mega\.nz|mega\.co\.nz)\/(?:file|embed)\/([\w-]+)(?:#([\w-]+))?/i);return m?'https://mega.nz/embed/'+m[1]+(m[2]?'#'+m[2]:''):u;};
const cloudVideo=u=>/res\.cloudinary\.com/i.test(u||'');
const muxVideo=u=>/stream\.mux\.com\/[\w-]+\.m3u8/i.test(u||'');
const isDropbox=u=>/dropbox\.com/i.test(u||'');
const isPcloud=u=>/(?:pcloud\.link|pcloud\.com)/i.test(u||'');
const isPcloudStream=u=>/\/api\/pcloud-stream\?/i.test(u||'');
function parsePcloudShare(value){
 try{
  const raw=String(value??'').trim();
  const parsed=new URL(raw,location.href);
  const query=parsed.searchParams;
  const fragment=new URLSearchParams(String(parsed.hash||'').replace(/^#/,'').replace(/^\?/,''));
  const code=(query.get('code')||fragment.get('code')||'').trim();
  const fileid=(query.get('fileid')||fragment.get('fileid')||'').trim();
  if(!/(?:^|\.)pcloud\.(?:com|link)$/i.test(parsed.hostname))return {code:'',fileid:''};
  return {code,fileid:/^\d{5,20}$/.test(fileid)?fileid:''};
 }catch{return {code:'',fileid:''};}
}
const pcloudCode=u=>parsePcloudShare(u).code;
const dropboxRaw=u=>{try{const x=new URL(u);x.searchParams.delete('dl');x.searchParams.set('raw','1');return x.toString();}catch{return u;}};
const iframeEmbed=u=>{try{const x=new URL(u),host=x.hostname.replace(/^www\./,'');if(host==='youtube.com'||host==='m.youtube.com'||host==='youtu.be'){let id=x.searchParams.get('v')||x.pathname.split('/').filter(Boolean).pop();const parts=x.pathname.split('/').filter(Boolean);if(['embed','shorts','live'].includes(parts[0]))id=parts[1];return id?'https://www.youtube.com/embed/'+id+'?'+new URLSearchParams({autoplay:'1',controls:'1',enablejsapi:'1',playsinline:'1',rel:'0',iv_load_policy:'3',cc_load_policy:'0',fs:'1',modestbranding:'1',origin:location.origin}).toString():u;}if(host==='vimeo.com'||host==='player.vimeo.com'){const id=x.pathname.split('/').filter(Boolean).pop();return id?'https://player.vimeo.com/video/'+id:u;}if(host==='dai.ly'||host==='dailymotion.com'){const m=x.pathname.match(/(?:video\/|\/)([a-zA-Z0-9]+)/);return m?'https://www.dailymotion.com/embed/video/'+m[1]:u;}if(isDrive(u))return driveEmbed(u);if(isMega(u))return megaEmbed(u);return u;}catch{return u;}};
const isDirectMedia=u=>{const kind=classifyMediaUrlJS(u);return ['mux-hls','hls','dash','mp4','webm','ogg','cloudinary','dropbox'].includes(kind)||/\/api\/(?:media-proxy|anime\/play|pcloud-stream)\?/.test(u||'');};
const resolveSource=u=>{if(!u)return {url:'',mode:'video',kind:'empty'};let parsed;try{parsed=new URL(u,location.href);}catch{return {url:u,mode:'iframe',kind:'unknown'};}if(parsed.origin===location.origin&&['/api/anime/play','/api/media-proxy','/api/pcloud-stream'].includes(parsed.pathname))return {url:parsed.href,mode:'video',kind:parsed.pathname==='/api/pcloud-stream'?'pcloud-proxy':'provider-proxy'};const host=parsed.hostname.toLowerCase();if(/^vidsrc(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(host))return {url:u,mode:'iframe',kind:'vidsrc'};const kind=classifyMediaUrlJS(u);if(kind==='dropbox')return {url:dropboxRaw(u),mode:'video',kind};if(['google-drive','mega','youtube','vimeo','dailymotion'].includes(kind))return {url:iframeEmbed(u),mode:'iframe',kind};if(isDirectMedia(u))return {url:u,mode:'video',kind};return {url:iframeEmbed(u),mode:'iframe',kind};};
const videoUrl=u=>resolveSource(u).url;
const hlsAnalysisCache=new Map();
async function inspectHlsWithRust(url){
 const engine=await rustEngineReady;
 if(engine?.backend!=='rust-wasm'||!url||!/(?:\.m3u8)(?:$|[?#])/i.test(url))return null;
 let cacheKey=url;
 try{const parsed=new URL(url,location.href);cacheKey=parsed.origin+parsed.pathname;}catch{cacheKey=url.split(/[?#]/,1)[0];}
 if(hlsAnalysisCache.has(cacheKey))return hlsAnalysisCache.get(cacheKey);
 try{
  const response=await fetch(url,{cache:'default'});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const result=engine.analyzeHlsManifest(await response.text());
  if(result){
   document.documentElement.dataset.hlsSegments=String(result.segment_count||0);
   document.documentElement.dataset.hlsVariants=String(result.variant_count||0);
   diagnostics.record('hls.analysis',{segments:result.segment_count||0,variants:result.variant_count||0,durationSeconds:result.duration_seconds||0,live:!result.has_endlist});
   if(result.has_endlist||result.is_master){
    hlsAnalysisCache.set(cacheKey,result);
    if(hlsAnalysisCache.size>25)hlsAnalysisCache.delete(hlsAnalysisCache.keys().next().value);
   }
  }
  return result;
 }catch(error){
  diagnostics.record('hls.analysis-unavailable',{message:error.message},'warning');
  console.info('Análisis HLS Rust no disponible para esta fuente (CORS o acceso):',error);
  return null;
 }
}
async function inspectDashWithRust(url){
 const engine=await rustEngineReady;
 if(engine?.backend!=='rust-wasm'||!url||!/(?:\.mpd)(?:$|[?#])/i.test(url))return null;
 try{
  const response=await fetch(url,{cache:'default'});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const result=engine.analyzeDashManifest(await response.text());
  if(result)diagnostics.record('dash.analysis',{representations:result.representation_count||0,segmentTemplates:result.segment_template_count||0,durationSeconds:result.duration_seconds||0,dynamic:!!result.is_dynamic});
  return result;
 }catch(error){
  diagnostics.record('dash.analysis-unavailable',{message:error.message},'warning');
  console.info('Análisis DASH Rust no disponible para esta fuente (CORS o acceso):',error);
  return null;
 }
}
// Rust/WASM aporta normalización y clasificación compartidas; JavaScript conserva el fallback.
// Reproductor HTML5 nativo: se elimina Plyr para evitar que reaparezca la interfaz anterior.
function openModal(id){modal(id,true)}
function isWatchRoute(){return /^\/watch\//.test(location.pathname);}
function watchRouteForEpisode(id){return '/watch/'+encodeURIComponent(String(id));}
function appRouteUrl(view,id){
 const paths={home:'/',anime:'/anime',series:'/series',movies:'/peliculas',watchlist:'/mi-lista',history:'/historial',episodes:'/episodios',player:'/watch',admin:'/admin'};
 const path=paths[view]||'/';
 return id?path.replace(/\/$/,'')+'/'+encodeURIComponent(String(id)):path;
}
// Genera enlaces públicos absolutos usando la URL global configurada por el administrador.
function publicAppUrl(view='home',id){
 const base=(state.publicSiteUrl||location.origin).trim().replace(/\/+$/,'');
 return new URL(appRouteUrl(view,id),base).toString();
}
function setPageRouteClass(view){document.body.classList.remove('page-detail','page-admin');if(view==='admin')document.body.classList.add('page-admin');else if(view==='detail'||view==='episodes')document.body.classList.add('page-detail');}
function appRouteFromLocation(){
 const parts=location.pathname.split('/').filter(Boolean),first=parts[0]||'home';
 const routes={anime:'anime',series:'series',peliculas:'movies','mi-lista':'watchlist',historial:'history',episodios:'episodes',watch:'player',admin:'admin'};
 return {view:routes[first]||'home',id:decodeURIComponent(parts[1]||'')};
}
function navigateAppView(view,{replace=false}={}){
 if(!['home','anime','series','movies','watchlist','history'].includes(view))return;
 const url=appRouteUrl(view);
 if(replace)history.replaceState({miAnimeRoute:view},'',url);else if(location.pathname!==new URL(url,location.href).pathname)history.pushState({miAnimeRoute:view},'',url);
 state.view=view;setPageRouteClass(view);
 document.querySelectorAll('[data-view]').forEach(button=>button.classList.toggle('active',button.dataset.view===view));
 modal('detailModal',false);
 render();
 window.scrollTo({top:0,behavior:'smooth'});
}
function restoreAppRoute(){
 if(isWatchRoute())return;
 const route=appRouteFromLocation();
 setPageRouteClass(route.id&&['anime','series','movies','episodes'].includes(route.view)?'detail':route.view);
 if(route.view!=='admin')modal('adminModal',false);
 modal('detailModal',false);
 if(route.view==='player')return;
 if(route.view==='episodes'||(['anime','series','movies'].includes(route.view)&&route.id)){
  state.view=route.view==='episodes'?'home':route.view;render();if(route.id)void openDetails(route.id,{fromRoute:true});return;
 }
 if(route.view==='admin'){if(state.admin){history.replaceState({...history.state,miAnimeRoute:'admin',returnView:'home'},'',location.href);renderAdmin();modal('adminModal',true);}else{history.replaceState({miAnimeRoute:'home'},'','/');}return;}
 const view=route.view;
 if(['home','anime','series','movies','watchlist','history'].includes(view)){
  state.view=view;document.querySelectorAll('[data-view]').forEach(button=>button.classList.toggle('active',button.dataset.view===view));modal('detailModal',false);render();
 }
}

function openPlayerModal(){
 const playerPage=$('playerModal');
 if(!playerPage)return;
 // Limpiar el estado de cierre antes de hacer visible el reproductor.
 document.body.classList.remove('player-closing');
 playerPage.inert=false;
 playerPage.removeAttribute('aria-hidden');
 playerPage.style.removeProperty('display');
 playerPage.style.removeProperty('visibility');
 playerPage.style.removeProperty('pointer-events');
 document.body.classList.add('player-route');
 playerPage.classList.add('open');
 playerPage.classList.remove('fake-player-fullscreen');
 modal('playerModal',true);
}
function closePlayerView({fromPopState=false}={}){
 const playerPage=$('playerModal');
 if(!playerPage)return;
 // Cerrar primero la capa visual y detener todos los medios; nunca cambiar
 // el historial desde el manejador de popstate.
 document.body.classList.remove('player-route','fake-player-open','player-closing');
 try{closeAllPlayer();}catch(error){console.error('Error al detener el reproductor:',error);}
 playerPage.classList.remove('open','fake-player-fullscreen');
 playerPage.inert=true;
 playerPage.setAttribute('aria-hidden','true');
 playerPage.style.setProperty('display','none','important');
 playerPage.style.setProperty('visibility','hidden','important');
 playerPage.style.setProperty('pointer-events','none','important');
 syncNativeImmersive(false);
 syncNativeOrientation('auto');
 const appView=$('appView');
 if(appView){
  appView.style.removeProperty('display');
  appView.style.removeProperty('visibility');
  appView.style.removeProperty('pointer-events');
  appView.inert=false;
  appView.removeAttribute('aria-hidden');
  appView.classList.remove('hidden');
 }
 document.body.classList.remove('player-route','player-closing','fake-player-open');
 diagnostics.record('player.closed',{platform:window.MiAnimePlatform?.platform||'web',fromPopState:!!fromPopState});
}
function dismissPlayerModal({fromPopState=false}={}){
 const playerPage=$('playerModal');
 if(!playerPage)return;
 // Si se abrió desde el catálogo, volver a la entrada anterior del historial.
 // Si /watch se abrió directamente, normalizar la URL sin abandonar el sitio.
 if(!fromPopState&&isWatchRoute()){
  const directEntry=history.state?.miAnimeDirectEntry===true;
  if(!directEntry&&history.state?.miAnimePlayer){
   history.back();
   return;
  }
  try{history.replaceState({...history.state,miAnimePlayer:false,miAnimeDirectEntry:false},'', '/');}
  catch(error){console.warn('No se pudo normalizar la ruta del reproductor:',error);}
 }
 closePlayerView({fromPopState});
}
window.addEventListener('popstate',()=>{
 const playerPage=$('playerModal');
 if(isWatchRoute()){
  if(!playerPage?.classList.contains('open'))restorePlayerRoute();
 }else if(playerPage?.classList.contains('open')){
  closePlayerView({fromPopState:true});
 }else{
  // Reparar cualquier estado residual que pudiera bloquear los controles.
  document.body.classList.remove('player-route','player-closing','fake-player-open');
  if(playerPage){
   playerPage.classList.remove('open','fake-player-fullscreen');
   playerPage.inert=true;
   playerPage.setAttribute('aria-hidden','true');
   playerPage.style.setProperty('display','none','important');
   playerPage.style.setProperty('pointer-events','none','important');
  }
  const appView=$('appView');
  if(appView){appView.inert=false;appView.removeAttribute('aria-hidden');}
 }
 if(!isWatchRoute()&&!$('playerModal')?.classList.contains('open'))restoreAppRoute();
});
document.querySelectorAll('[data-close="playerModal"]').forEach(button=>{
 button.addEventListener('click',event=>{
  event.preventDefault();
  // La X detiene el medio y fuerza una carga limpia del catálogo.
  // Esto evita dejar overlays, listeners o estado de historial bloqueando la interfaz.
  try{
   closeAllPlayer();
   syncNativeImmersive(false);
   syncNativeOrientation('auto');
  }catch(error){console.warn('Error al cerrar el reproductor antes de recargar:',error);}
  window.location.replace('/');
 });
});
function closeAllPlayer(){clearExternalSubtitle();$('playerStage')?.classList.remove('video-is-portrait','video-is-landscape','video-aspect-unknown');$('playerModal')?.classList.remove('fake-player-fullscreen');clearExternalSubtitle();updateSubtitleLinkButton(false);document.body.classList.remove('player-route');modal('playerModal',false);flushActiveProgress();subtitleTimingAdjustmentMs=0;if($('subtitleSyncValue'))$('subtitleSyncValue').textContent='−0.5 s';if(state.playerRetryTimer){clearTimeout(state.playerRetryTimer);state.playerRetryTimer=null;}state.currentSourceUrl='';state.playerRetryCount=0;$('playerRetryButton')?.classList.add('hidden');syncNativePlayback(false);syncNativeOrientation('auto');try{if(screen.orientation?.unlock)screen.orientation.unlock();}catch(e){}if(document.fullscreenElement&&$('playerShell')?.contains(document.fullscreenElement))document.exitFullscreen?.().catch(()=>{});if(state.playerEngine){try{state.playerEngine.pause();state.playerEngine.reset();}catch(e){console.warn('No se pudo reiniciar el reproductor nativo',e);}}$('playerModal')?.classList.remove('fake-player-fullscreen');document.body.classList.remove('fake-player-open');const video=mediaEl();if(video){video.pause();video.querySelectorAll('track').forEach(track=>track.remove());video.removeAttribute('src');video.load();}const oldFrame=$('drivePlayer');if(oldFrame){const freshFrame=oldFrame.cloneNode(false);freshFrame.removeAttribute('src');freshFrame.classList.add('hidden');oldFrame.replaceWith(freshFrame);}state.playerEngine?.el()?.classList.add('hidden');}
document.querySelectorAll('[data-close]:not([data-close="playerModal"])').forEach(button=>button.addEventListener('click',()=>{const target=button.dataset.close;modal(target,false);if(['detailModal','adminModal'].includes(target)){const fallback=target==='detailModal'?state.view:(history.state?.returnView||'home');history.replaceState({miAnimeRoute:fallback},'',appRouteUrl(fallback));setPageRouteClass(fallback);}}));
document.querySelectorAll('.modal').forEach(m=>m.addEventListener('click',event=>{if(event.target===m){if(m.id==='playerModal'){dismissPlayerModal();return;}modal(m.id,false);if(['detailModal','adminModal'].includes(m.id)){const fallback=m.id==='detailModal'?state.view:(history.state?.returnView||'home');history.replaceState({miAnimeRoute:fallback},'',appRouteUrl(fallback));setPageRouteClass(fallback);}}}));
function applyUser(user){state.user=user||null;state.guest=!user;const accountEmail=String(user?.email||'').trim().toLowerCase();state.admin=!!user&&accountEmail===ADMIN_EMAIL.trim().toLowerCase();$('adminOpen').classList.toggle('hidden',!state.admin);$('profileOpen')?.classList.remove('hidden');if(user&&$('profileCurrentEmail'))$('profileCurrentEmail').textContent=user.email||'Cuenta conectada';if(state.admin)diagnostics.record('auth.admin-recognized',{email:accountEmail},'info');}
function waitForCatalog(promise,label='catálogo',timeoutMs=12000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Tiempo de espera agotado al consultar '+label+'. La interfaz seguirá disponible.')),timeoutMs);})]).finally(()=>clearTimeout(timer));}
async function loadData(){
 if(!navigator.onLine){if(restoreOfflineCatalog())return;throw new Error('No hay conexión y todavía no existe un catálogo guardado en este dispositivo. Conéctate una vez para sincronizarlo.');}
 if(state.guest){
  const [titlesRes,seasonsRes,episodesRes]=await waitForCatalog(Promise.all([
   supabase.from('series').select('*').order('created_at',{ascending:false}),
   supabase.from('anime_seasons').select('*').order('season_number'),
   supabase.from('anime_episodes').select('*').order('episode_number')
  ]),'consultas del catálogo');
  for(const [r,n] of [[titlesRes,'series'],[seasonsRes,'temporadas'],[episodesRes,'episodios']])if(r.error)throw new Error('Error cargando '+n+': '+r.error.message);
  saveOfflineCatalog(titlesRes.data||[],seasonsRes.data||[],episodesRes.data||[]);state.titles=(titlesRes.data||[]).map(normTitle);rebuildSearchIndex();state.seasons=seasonsRes.data||[];state.episodes=episodesRes.data||[];state.watchlist=new Set(JSON.parse(localStorage.getItem('miAnimeWatchlistV1')||'[]').map(String));loadGuestHistory();
  const g=[...new Set(state.titles.flatMap(x=>String(x.genres||'').split(',').map(s=>s.trim()).filter(Boolean)))].sort();state.genres=g;render();publishStreamHubCatalog();return;
 }
 const [titlesRes,seasonsRes,episodesRes,watchRes,historyRes]=await waitForCatalog(Promise.all([
  supabase.from('series').select('*').order('created_at',{ascending:false}),
  supabase.from('anime_seasons').select('*').order('season_number'),
  supabase.from('anime_episodes').select('*').order('episode_number'),
  supabase.from('anime_watchlist').select('series_id').eq('user_id',state.user.id),
  supabase.from('anime_watch_history').select('*').eq('user_id',state.user.id).order('updated_at',{ascending:false}).limit(30)
 ]),'consultas del catálogo');
 for(const [r,n] of [[titlesRes,'series'],[seasonsRes,'temporadas'],[episodesRes,'episodios']])if(r.error)throw new Error('Error cargando '+n+': '+r.error.message);
 // Los datos personales son complementarios: un fallo de RLS o de una tabla de perfil no debe impedir que una cuenta autenticada entre al catálogo.
 if(watchRes.error)diagnostics.record('data.watchlist-unavailable',{message:watchRes.error.message},'warning');
 if(historyRes.error)diagnostics.record('data.history-unavailable',{message:historyRes.error.message},'warning');
 // Mostrar el catálogo en cuanto Supabase entrega los registros; no esperar a que Storage firme cada archivo.
 saveOfflineCatalog(titlesRes.data||[],seasonsRes.data||[],episodesRes.data||[]);
 state.titles=(titlesRes.data||[]).map(normTitle);rebuildSearchIndex();
 state.seasons=seasonsRes.data||[];state.episodes=episodesRes.data||[];
 state.watchlist=new Set((watchRes.error?[]:(watchRes.data||[])).map(x=>String(x.series_id)));
 state.history=historyRes.error?[]:(historyRes.data||[]);
 state.watched=new Set(state.history.filter(h=>h.duration_seconds>0&&h.progress_seconds>=h.duration_seconds*.95).map(h=>String(h.episode_id)));
 saveCachedUserHistory();
 const g=[...new Set(state.titles.flatMap(x=>String(x.genres||'').split(',').map(s=>s.trim()).filter(Boolean)))].sort();state.genres=g;
 render();
 const signedUrlTasks=[
  ...state.titles.map(async t=>{
   if(t.storage_path){const {data,error}=await supabase.storage.from('mi-anime').createSignedUrl(t.storage_path,3600);if(!error&&data?.signedUrl)t.url=data.signedUrl;}
   if(t.poster&&t.poster.startsWith('posters/')){t.posterStoragePath=t.poster;const {data,error}=await supabase.storage.from('mi-anime').createSignedUrl(t.poster,3600);if(!error&&data?.signedUrl)t.poster=data.signedUrl;}
  }),
  ...state.episodes.map(async ep=>{
   if(ep.storage_path){const {data,error}=await supabase.storage.from('mi-anime').createSignedUrl(ep.storage_path,3600);if(!error&&data?.signedUrl)ep.source_url=data.signedUrl;}
  })
 ];
 void Promise.all(signedUrlTasks).then(()=>{render();publishStreamHubCatalog();}).catch(error=>console.warn('No se pudieron actualizar todas las URLs firmadas',error));
 publishStreamHubCatalog();
}
function titleById(id){return state.titles.find(t=>String(t.id)===String(id));}
function seasonById(id){return state.seasons.find(s=>String(s.id)===String(id));}
function episodesForSeason(id){return state.episodes.filter(e=>String(e.season_id)===String(id)).sort((a,b)=>a.episode_number-b.episode_number);}
function poster(t){return t.poster||'https://placehold.co/600x900/151515/eeeeee?text=MI+ANIME';}
function card(t){const el=document.createElement('article');el.className='anime-card';el.tabIndex=0;el.setAttribute('role','button');el.setAttribute('aria-label','Ver detalles de '+t.name);const description=String(t.description||'Sinopsis no disponible.');el.innerHTML='<div class="card-poster"><img loading="lazy" src="'+esc(poster(t))+'" alt=""><span class="card-type">'+(t.type==='movie'?'PELÍCULA':'SERIE')+'</span><button class="card-play" aria-label="Abrir">▶</button></div><div class="card-meta"><b>'+esc(t.name)+'</b><small>★ '+(t.rating||'—')+'　'+esc(String(t.genres||'Anime'))+'</small></div><div class="tv-card-info"><span class="tv-card-kicker">'+(t.type==='movie'?'PELÍCULA':'SERIE')+'</span><h3>'+esc(t.name)+'</h3><div class="tv-card-facts">'+(t.year?esc(String(t.year))+' · ':'')+'★ '+(t.rating||'—')+' · '+esc(String(t.genres||'Anime'))+'</div><p>'+esc(description)+'</p><span class="tv-card-hint">OK / Enter · Ver detalles</span></div>';el.querySelector('.card-play').onclick=e=>{e.stopPropagation();openDetails(t.id);};{const posterImg=el.querySelector('img');posterImg.onerror=()=>{posterImg.onerror=null;posterImg.src='https://placehold.co/600x900/151515/eeeeee?text=MI+ANIME';};}el.onclick=()=>openDetails(t.id);el.onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&e.target===el){e.preventDefault();openDetails(t.id);}};return el;}
let animeLatamSearchTimer=null;
let animeLatamSearchController=null;
let animeLatamSearchQuery='';
let animeLatamSearchStatus='idle';
let animeLatamSearchItems=[];
let animeLatamSearchSequence=0;
function normalizeAnimeLatamSearchTitle(value){
 return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
function animeLatamTitlesMatch(left,right){
 const a=normalizeAnimeLatamSearchTitle(left),b=normalizeAnimeLatamSearchTitle(right);
 if(!a||!b)return false;
 if(a===b||a.startsWith(b+' ')||b.startsWith(a+' '))return true;
 const aa=new Set(a.split(' ').filter(token=>token.length>2));
 const bb=new Set(b.split(' ').filter(token=>token.length>2));
 if(!aa.size||!bb.size)return false;
 const overlap=[...aa].filter(token=>bb.has(token)).length;
 return overlap/Math.min(aa.size,bb.size)>=0.8&&overlap/Math.max(aa.size,bb.size)>=0.65;
}
function startAnimeLatamImport(item){
 if(!state.admin){alert('Inicia sesión con la cuenta administradora para importar este anime.');return;}
 window.dispatchEvent(new CustomEvent('mi-anime:import-title',{detail:{title:item.name||item.title||'Anime',animeLatamId:item.sourceId||item.id||'',source:'AnimeLatam',provider:'animelatam'}}));
}
function clearAnimeLatamSearchUI(){
 const host=$('catalog');if(!host)return;
 host.querySelectorAll('.animelatam-search-card,.animelatam-search-heading').forEach(node=>node.remove());
 host.querySelectorAll('.animelatam-inline-badge,.animelatam-import-button').forEach(node=>node.remove());
}
function renderAnimeLatamSearchUI(localItems){
 const host=$('catalog');if(!host)return;
 clearAnimeLatamSearchUI();
 const localCards=[...host.querySelectorAll('.anime-card:not(.animelatam-search-card)')];
 const matchedIds=new Set();
 localItems.forEach((title,index)=>{
  const match=animeLatamSearchItems.find(item=>animeLatamTitlesMatch(title.name,item.name||item.title));
  if(!match)return;
  const key=String(match.id||match.sourceId||'');if(key)matchedIds.add(key);
  const target=localCards[index],heading=target?.querySelector('.card-meta b');
  if(heading){
   const badge=document.createElement('span');badge.className='animelatam-inline-badge';badge.textContent='AnimeLatam · Español latino';heading.append(' ',badge);
  }
  const meta=target?.querySelector('.card-meta');
  if(meta){
   const button=document.createElement('button');button.type='button';button.className='primary animelatam-import-button';button.textContent='Importar';
   button.disabled=!state.admin;button.title=state.admin?'Importar episodios desde AnimeLatam':'Solo la cuenta administradora puede importar';
   button.addEventListener('click',event=>{event.stopPropagation();startAnimeLatamImport(match);});
   meta.append(button);
  }
 });
 const unmatched=animeLatamSearchItems.filter(item=>!matchedIds.has(String(item.id||item.sourceId||''))).slice(0,8);
 if(unmatched.length){
  const heading=document.createElement('h3');heading.className='animelatam-search-heading';heading.textContent='También disponible en AnimeLatam · Español latino';host.append(heading);
 }
 unmatched.forEach(item=>{
  const article=document.createElement('article');article.className='anime-card animelatam-search-card';
  const art=document.createElement('div');art.className='card-poster';
  const img=document.createElement('img');img.loading='lazy';img.alt='';img.src=item.poster||'https://placehold.co/600x900/151515/eeeeee?text=Anime';
  img.onerror=()=>{img.onerror=null;img.src='https://placehold.co/600x900/151515/eeeeee?text=Anime';};
  const type=document.createElement('span');type.className='card-type';type.textContent='ANIMELATAM';art.append(img,type);
  const meta=document.createElement('div');meta.className='card-meta';
  const title=document.createElement('b');title.textContent=item.name||item.title||'Sin título';
  const badge=document.createElement('span');badge.className='animelatam-inline-badge';badge.textContent='AnimeLatam · Español latino';title.append(' ',badge);
  const detail=document.createElement('small');detail.textContent='Disponible en español latino';
  const button=document.createElement('button');button.type='button';button.className='primary animelatam-import-button';button.textContent='Importar';
  button.disabled=!state.admin;button.title=state.admin?'Importar episodios desde AnimeLatam':'Solo la cuenta administradora puede importar';
  button.addEventListener('click',event=>{event.stopPropagation();startAnimeLatamImport(item);});
  meta.append(title,detail,button);article.append(art,meta);host.append(article);
 });
 const total=localItems.length+unmatched.length;
 $('emptyState')?.classList.toggle('hidden',total>0);
 const count=$('catalogCount');
 if(count)count.textContent=total+' '+(total===1?'resultado':'resultados')+' para «'+$('search').value.trim()+'»';
}
function queueAnimeLatamSearch(query,localItems){
 const clean=String(query||'').trim();
 if(!['home','anime'].includes(state.view)||clean.length<2){
  clearTimeout(animeLatamSearchTimer);animeLatamSearchController?.abort();animeLatamSearchController=null;
  animeLatamSearchQuery='';animeLatamSearchStatus='idle';animeLatamSearchItems=[];clearAnimeLatamSearchUI();return;
 }
 if(clean===animeLatamSearchQuery){
  if(animeLatamSearchStatus==='ready')renderAnimeLatamSearchUI(localItems);
  return;
 }
 animeLatamSearchQuery=clean;animeLatamSearchStatus='loading';animeLatamSearchItems=[];
 clearTimeout(animeLatamSearchTimer);animeLatamSearchController?.abort();
 const sequence=++animeLatamSearchSequence;
 const count=$('catalogCount');if(count)count.textContent=(count.textContent||'')+' · Buscando AnimeLatam…';
 $('emptyState')?.classList.add('hidden');
 animeLatamSearchTimer=setTimeout(async()=>{
  const controller=new AbortController();animeLatamSearchController=controller;
  try{
   const response=await fetch('/api/catalog?source=animelatam&mode=search&q='+encodeURIComponent(clean),{signal:controller.signal,headers:{accept:'application/json'}});
   const payload=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(payload.error||('HTTP '+response.status));
   if(sequence!==animeLatamSearchSequence||controller.signal.aborted)return;
   animeLatamSearchItems=Array.isArray(payload.data)?payload.data:[];
   animeLatamSearchStatus='ready';render();
  }catch(error){
   if(controller.signal.aborted||sequence!==animeLatamSearchSequence)return;
   animeLatamSearchStatus='error';
   const count=$('catalogCount');if(count)count.textContent=(count.textContent||'').replace(' · Buscando AnimeLatam…','')+' · AnimeLatam no respondió';
   $('emptyState')?.classList.toggle('hidden',localItems.length>0);
   console.warn('Búsqueda global AnimeLatam:',error?.message||error);
  }finally{if(animeLatamSearchController===controller)animeLatamSearchController=null;}
 },350);
}
function renderHomeShelves(all){
 const host=$('homeShelves');if(!host)return;
 const rows=[];
 const add=(title,list)=>{const unique=[...new Map(list.map(t=>[String(t.id),t])).values()];if(unique.length)rows.push({title,items:unique.slice(0,14)});};
 const recent=[...all].sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
 const rated=[...all].sort((a,b)=>(b.rating||0)-(a.rating||0));
 add('Tendencias',rated);
 add('Añadidos recientemente',recent);
 if(state.history.length){const ids=[...new Set(state.history.map(h=>String(h.series_id)))];add('Continúa viendo',ids.map(id=>titleById(id)).filter(Boolean));}
 const latestEpisodes=[...state.episodes].sort((a,b)=>Date.parse(b.created_at||b.updated_at||0)-Date.parse(a.created_at||a.updated_at||0)||((Number(b.season_number)||0)-(Number(a.season_number)||0))||((Number(b.episode_number)||0)-(Number(a.episode_number)||0))).slice(0,14);
 if(latestEpisodes.length)rows.push({title:'Últimos episodios',episodes:latestEpisodes});
 add('Series de anime',all.filter(t=>t.type!=='movie'));
 add('Películas destacadas',all.filter(t=>t.type==='movie').sort((a,b)=>(b.rating||0)-(a.rating||0)));
 add('Para maratonear',all.filter(t=>t.type!=='movie'&&state.episodes.some(ep=>String(ep.series_id)===String(t.id))));
 state.genres.slice(0,8).forEach(g=>add(g,all.filter(t=>String(t.genres||'').split(',').map(x=>x.trim()).includes(g))));
 host.replaceChildren(...rows.map(row=>{
  const section=document.createElement('section');section.className='shelf home-shelf';
  const head=document.createElement('div');head.className='shelf-head';head.innerHTML='<h2>'+esc(row.title)+'</h2><span class="shelf-more">Explorar ›</span>';
  const rail=document.createElement('div');rail.className='poster-row netflix-row';
  if(row.episodes){
   rail.classList.add('episode-shelf-row');
   rail.replaceChildren(...row.episodes.map(ep=>{
    const title=titleById(ep.series_id);if(!title)return null;
    const item=document.createElement('button');item.type='button';item.className='latest-episode-card';
    const image=episodeThumbSources(ep)[0]||poster(title);
    item.innerHTML='<span class="latest-episode-art"><img loading="lazy" alt="" src="'+esc(image)+'"><i>▶</i></span><span class="latest-episode-copy"><b>'+esc(title.name)+'</b><small>E'+String(ep.episode_number||'—').padStart(2,'0')+' · '+esc(ep.title||'Nuevo episodio')+'</small></span>';
    const img=item.querySelector('img');img.onerror=()=>{img.onerror=null;img.src=poster(title);};
    item.onclick=()=>playEpisode(ep);
    return item;
   }).filter(Boolean));
  }else rail.replaceChildren(...row.items.map(card));
  if(rail.children.length)section.append(head,rail);
  return section;
 }).filter(section=>section.children.length));
}
function renderGenreChips(){
 const host=$('genreChips');if(!host)return;
 const selected=$('genreFilter').value||'';
 const values=['',...state.genres];
 host.replaceChildren(...values.map(value=>{
  const button=document.createElement('button');button.type='button';
  button.className='genre-chip'+(selected===value?' active':'');
  button.textContent=value||'Todos';button.setAttribute('aria-pressed',String(selected===value));
  button.onclick=()=>{$('genreFilter').value=value;render();};return button;
 }));
}
function render(){
 const rawQuery=$('search').value;const q=normalizeSearchText(rawQuery),queryTokens=q.split(' ').filter(Boolean),genre=$('genreFilter').value,sort=$('sortFilter').value;
 $('genreFilter').innerHTML='<option value="">Todos los géneros</option>'+state.genres.map(g=>'<option>'+esc(g)+'</option>').join('');$('genreFilter').value=genre;
 const all=state.titles.filter(t=>(!queryTokens.length||queryTokens.every(token=>(state.searchIndex.get(String(t.id))||normalizeSearchText([t.name,t.description,t.genres].join(' '))).includes(token)))&&(!genre||String(t.genres||'').split(',').map(x=>x.trim()).includes(genre)));
 let items=all;
 if(state.view==='anime')items=items.filter(t=>t.type!=='movie'&&t.media_category==='anime');if(state.view==='series')items=items.filter(t=>t.type!=='movie'&&t.media_category==='series');if(state.view==='movies')items=items.filter(t=>t.type==='movie');if(state.view==='watchlist')items=items.filter(t=>state.watchlist.has(String(t.id)));if(state.view==='history')items=items.filter(t=>state.history.some(h=>String(h.series_id)===String(t.id)));
 if(sort==='az')items.sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'}));
 if(sort==='rating')items.sort((a,b)=>(b.rating||0)-(a.rating||0));
 if(sort==='recent')items.sort((a,b)=>Date.parse(b.created_at||b.updated_at||0)-Date.parse(a.created_at||a.updated_at||0));
 const isHome=state.view==='home'&&!q&&!genre;
 $('homeShelves').classList.toggle('hidden',!isHome);
 $('catalogResults').classList.toggle('hidden',isHome);
 $('catalogHeading').textContent=({home:'Resultados',anime:'Anime',series:'Series',movies:'Películas',watchlist:'Mi lista',history:'Seguir viendo'})[state.view];
 $('catalog').replaceChildren(...items.map(card));$('emptyState').classList.toggle('hidden',items.length>0);
 const count=$('catalogCount');if(count)count.textContent=items.length+' '+(items.length===1?'resultado':'resultados')+(q?' para «'+rawQuery.trim()+'»':'');renderGenreChips();queueAnimeLatamSearch(rawQuery,items);
 const featured=(isHome?[...all].sort((a,b)=>(b.rating||0)-(a.rating||0))[0]:items[0])||state.titles[0];
 if(featured){$('featuredTitle').textContent=featured.name;$('featuredDescription').textContent=featured.description||'Una historia que merece ser vista.';$('hero').style.backgroundImage='linear-gradient(90deg,#080808 0%,rgba(8,8,8,.78) 32%,rgba(8,8,8,.12) 76%),linear-gradient(0deg,#080808 0%,transparent 65%),url("'+poster(featured).replace(/["\\]/g,'')+'")';$('featuredPlay').onclick=()=>featured.type==='movie'?playTitle(featured):openDetails(featured.id);$('featuredInfo').onclick=()=>openDetails(featured.id);}else{$('featuredTitle').textContent='Tu próximo anime favorito';$('featuredDescription').textContent='Añade contenido a tu biblioteca para comenzar.';$('hero').style.backgroundImage='';}
 renderContinue();if(isHome)renderHomeShelves(all);if(state.admin)renderAdmin();
}
function renderContinue(){const rows=state.history.filter(h=>h.progress_seconds>0&&(!h.duration_seconds||h.progress_seconds<h.duration_seconds-20)&&titleById(h.series_id)&&state.episodes.some(e=>String(e.id)===String(h.episode_id))).slice(0,10);$('continueSection').classList.toggle('hidden',!rows.length);$('continueList').replaceChildren(...rows.map(h=>{const t=titleById(h.series_id),ep=state.episodes.find(e=>String(e.id)===String(h.episode_id));const b=document.createElement('button');b.className='continue-card';b.innerHTML='<img src="'+esc(poster(t||{}))+'"><span><b>'+esc(t?.name||'Anime')+'</b><small>'+esc(ep?.title||'Continuar')+'</small><i style="width:'+Math.min(100,Math.round(100*h.progress_seconds/Math.max(1,h.duration_seconds||1)))+'%"></i></span>';b.onclick=()=>ep&&playEpisode(ep,Number(h.progress_seconds)||0);return b;}));}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>navigateAppView(b.dataset.view));
let searchRenderTimer=0;$('search').oninput=()=>{clearTimeout(searchRenderTimer);searchRenderTimer=setTimeout(render,90);};$('genreFilter').onchange=render;$('sortFilter').onchange=render;
async function openDetails(id,{fromRoute=false}={}){const t=titleById(id);if(!t)return;const detailRoute=t.type==='movie'?'movies':t.media_category==='series'?'series':'anime';if(!fromRoute){const url=appRouteUrl(detailRoute,id);history.pushState({miAnimeRoute:'detail',id:String(id),returnView:state.view},'',url);}else{history.replaceState({...history.state,miAnimeRoute:'detail',id:String(id),returnView:state.view},'',location.href);}state.selected=t;setPageRouteClass('detail');state.selectedSeason=null;$('detailTitle').textContent=t.name;$('detailDesc').textContent=t.description||'';$('detailType').textContent=(t.type==='movie'?'PELÍCULA':'SERIE')+' · '+(t.genres||'Anime');$('detailHero').style.backgroundImage='linear-gradient(90deg,#101010 0%,rgba(16,16,16,.8) 45%,rgba(16,16,16,.1)),url("'+poster(t).replace(/["\\]/g,'')+'")';$('detailPlay').onclick=()=>{if(t.type==='movie')playTitle(t);else{const first=state.seasons.filter(s=>String(s.series_id)===String(t.id)).sort((a,b)=>a.season_number-b.season_number)[0];const ep=first&&episodesForSeason(first.id)[0];if(ep)playEpisode(ep);else alert('Esta serie todavía no tiene episodios.');}};$('toggleWatchlist').textContent=state.watchlist.has(String(id))?'✓ En mi lista':'＋ Mi lista';$('toggleWatchlist').onclick=()=>toggleWatchlist(id);$('detailEdit').classList.toggle('hidden',!state.admin);$('detailEdit').onclick=()=>editTitle(t);$('addSeason').classList.toggle('hidden',!state.admin||t.type==='movie');$('deleteSeason').classList.toggle('hidden',!state.admin||t.type==='movie'||!state.selectedSeason);$('deleteSeason').onclick=deleteCurrentSeason;$('editSeason').classList.toggle('hidden',!state.admin||t.type==='movie'||!state.selectedSeason);$('editSeason').onclick=editCurrentSeason;$('addEpisode').classList.toggle('hidden',!state.admin||t.type==='movie');const seasons=state.seasons.filter(s=>String(s.series_id)===String(id));$('seasonSelect').innerHTML=seasons.map(s=>'<option value="'+s.id+'">'+esc(s.name||'Temporada '+s.season_number)+'</option>').join('');$('seasonSelect').classList.toggle('hidden',seasons.length<=1);$('seasonSelect').onchange=()=>{state.selectedSeason=$('seasonSelect').value;$('deleteSeason').classList.toggle('hidden',!state.admin||!state.selectedSeason);$('editSeason').classList.toggle('hidden',!state.admin||!state.selectedSeason);renderEpisodes();};state.selectedSeason=seasons[0]?.id||null;$('deleteSeason').classList.toggle('hidden',!state.admin||t.type==='movie'||!state.selectedSeason);renderEpisodes();modal('detailModal');}
function episodeThumbSources(ep){
 const sources=[],source=ep.source_url||ep.url||'';
 // Los enlaces de vídeo pasan por el Worker de Cloudflare; también contienen code y fileid de pCloud.
 if(isPcloud(source)||isPcloudStream(source)){
  try{
   const code=pcloudCode(source),fileid=new URL(source).searchParams.get('fileid');
   if(code&&fileid){const params=new URLSearchParams({code,fileid,size:'640x360',crop:'1'});sources.push('https://api.pcloud.com/getpubthumb?'+params.toString());}
  }catch{}
 }
 if(ep.thumbnail_url&&!sources.includes(ep.thumbnail_url))sources.push(ep.thumbnail_url);
 return [...new Set(sources)];
}
function renderEpisodes(){
 const eps=episodesForSeason(state.selectedSeason);
 $('episodeList').replaceChildren(...eps.map(ep=>{
  const row=document.createElement('article');row.className='episode-row netflix-episode';
  const isWatched=state.watched.has(String(ep.id)),thumbs=episodeThumbSources(ep);
  row.innerHTML='<button class="episode-art" type="button" aria-label="Reproducir episodio"><img loading="lazy" alt=""><span class="episode-art-play">▶</span>'+(isWatched?'<span class="episode-seen">✓ Visto</span>':'')+'</button><div class="episode-info"><div class="episode-heading"><span class="episode-number">'+String(ep.episode_number).padStart(2,'0')+'</span><b>'+esc(ep.title||'Episodio '+ep.episode_number)+'</b>'+(isWatched?'<span class="watched-label">Visto</span>':'')+'</div><p>'+esc(ep.description||'Disfruta este episodio.')+'</p><small>'+(ep.duration_seconds?Math.round(ep.duration_seconds/60)+' min':'Episodio '+ep.episode_number)+'</small></div><button class="secondary episode-play" type="button">Reproducir</button>'+(state.admin?'<button class="danger episode-delete" type="button">Eliminar</button>':'');
  if(ep.vidsrc_url){
   const vidsrc=document.createElement('button');vidsrc.type='button';vidsrc.className='secondary episode-vidsrc';vidsrc.textContent='Probar VidSrc · audio no verificado';
   vidsrc.title='VidSrc no confirma doblaje latino. La fuente principal del episodio sigue siendo AnimeES.';
   vidsrc.onclick=()=>{if(!confirm('VidSrc no confirma audio en español latino. ¿Quieres probar esta fuente alternativa?'))return;playEpisode({...ep,source_url:ep.vidsrc_url,audio_sources:{}});};
   row.append(vidsrc);
  }
  const img=row.querySelector('.episode-art img');let imageIndex=0;
  const fallbacks=[...thumbs,poster(state.selected||{}),'https://placehold.co/640x360/202020/eeeeee?text=EPISODIO+'+ep.episode_number];
  img.onerror=()=>{imageIndex++;if(imageIndex<fallbacks.length)img.src=fallbacks[imageIndex];};
  img.src=fallbacks[0]||fallbacks[1];
  row.querySelector('.episode-art').onclick=()=>playEpisode(ep);row.querySelector('.episode-play').onclick=()=>playEpisode(ep);
  if(ep.vidsrc_url){
   const vidsrc=document.createElement('button');vidsrc.type='button';vidsrc.className='secondary episode-vidsrc';vidsrc.textContent='Probar VidSrc · audio no verificado';
   vidsrc.title='VidSrc no confirma doblaje latino. La fuente principal del episodio sigue siendo AnimeES.';
   vidsrc.onclick=()=>{if(!confirm('VidSrc no confirma audio en español latino. ¿Quieres probar esta fuente alternativa?'))return;playEpisode({...ep,source_url:ep.vidsrc_url,audio_sources:{}});};
   row.append(vidsrc);
  }
  if(state.admin){const edit=document.createElement('button');edit.className='secondary episode-edit';edit.type='button';edit.textContent='Editar';edit.onclick=()=>editEpisode(ep);row.insertBefore(edit,row.querySelector('.episode-delete'));row.querySelector('.episode-delete').onclick=()=>deleteEpisode(ep);}
  return row;
 }));
}
$('seasonSelect').onchange=()=>{state.selectedSeason=$('seasonSelect').value;$('deleteSeason').classList.toggle('hidden',!state.admin||!state.selectedSeason);$('editSeason').classList.toggle('hidden',!state.admin||!state.selectedSeason);renderEpisodes();};
$('addSeason').onclick=()=>{if(!adminOnly())return;const nums=state.seasons.filter(s=>String(s.series_id)===String(state.selected.id)).map(s=>s.season_number);$('seasonForm').reset();$('seasonId').value='';$('seasonNumber').value=Math.max(0,...nums)+1;$('seasonName').value='Temporada '+$('seasonNumber').value;modal('seasonFormModal');};
$('seasonForm').onsubmit=async e=>{e.preventDefault();if(!adminOnly())return;const row={series_id:String(state.selected.id),season_number:Number($('seasonNumber').value),name:$('seasonName').value.trim(),description:$('seasonDescription').value.trim()};const sid=$('seasonId').value;const result=sid?await supabase.from('anime_seasons').update(row).eq('id',sid):await supabase.from('anime_seasons').insert(row);if(result.error){alert(result.error.message);return;}modal('seasonFormModal',false);await loadData();await openDetails(state.selected.id);};
function subtitleFileToVtt(source,filename){
 const ext=String(filename||'').split('.').pop().toLowerCase();
 source=String(source||'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 if(ext==='vtt'||/^WEBVTT(?:\s|$)/i.test(source.trimStart()))return source.trimStart().startsWith('WEBVTT')?source:'WEBVTT\n\n'+source;

 if(!/-->/.test(source))throw new Error('El archivo no parece ser VTT, SRT o ASS.');
 return 'WEBVTT\n\n'+source.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{1,3})/g,(_,time,ms)=>time+'.'+String(ms).padEnd(3,'0').slice(0,3));
}
$('addEpisode').onclick=()=>{if(!adminOnly())return;const seasons=state.seasons.filter(s=>String(s.series_id)===String(state.selected.id));if(!seasons.length){alert('Crea primero una temporada.');return;}$('episodeSeasonSelect').innerHTML=seasons.map(s=>'<option value="'+s.id+'">'+esc(s.name||'Temporada '+s.season_number)+'</option>').join('');$('episodeForm').reset();$('episodeId').value='';$('episodeNumber').value=episodesForSeason(seasons[0].id).length+1;modal('episodeFormModal');};
$('episodeForm').onsubmit=async e=>{
 e.preventDefault();if(!adminOnly())return;const btn=$('saveEpisode');btn.disabled=true;
 try{
  const legacyUrl=$('episodeUrl').value.trim(),spanishUrl=$('episodeUrlEs')?.value.trim()||'',englishUrl=$('episodeUrlEn')?.value.trim()||'',duration=Number($('episodeDuration').value)||0;
  const audioSources={es:spanishUrl,en:englishUrl};
  const url=spanishUrl||legacyUrl||englishUrl;
  if(!url)throw new Error('Pega al menos un enlace de vídeo: español latino o inglés.');
  let subtitleUrl=$('episodeSubtitleUrl').value.trim();
  if(subtitleUrl){let parsed;try{parsed=new URL(subtitleUrl);if(!['http:','https:'].includes(parsed.protocol))throw new Error()}catch{throw new Error('El enlace externo del subtítulo no es válido. Usa una URL HTTP o HTTPS.')}}
  const seriesId=String(state.selected.id),seasonId=$('episodeSeasonSelect').value;
  let episodeId=$('episodeId').value||'';
  const subtitleFile=$('episodeSubtitleFile')?.files?.[0];
  if(subtitleFile){
   if(subtitleFile.size>10*1024*1024)throw new Error('El subtítulo supera el límite de 10 MB.');
   if(!/\.(vtt|srt|ass|ssa)$/i.test(subtitleFile.name))throw new Error('Selecciona un archivo VTT, SRT o ASS.');
   const extension=subtitleFile.name.split('.').pop().toLowerCase(),original=await subtitleFile.text();
   const isAss=extension==='ass'||extension==='ssa',storedText=isAss?original:subtitleFileToVtt(original,subtitleFile.name);
   const blob=new Blob([storedText],{type:isAss?'text/plain;charset=utf-8':'text/vtt;charset=utf-8'});
   if(blob.size>10*1024*1024)throw new Error('El subtítulo supera el límite de 10 MB.');
   if(!episodeId)episodeId=crypto.randomUUID();
   const path='subtitles/'+seriesId+'/'+seasonId+'/'+episodeId+'.'+(isAss?extension:'vtt');
   msg('episodeUploadStatus',isAss?'Guardando ASS original en Supabase…':'Subiendo subtítulo a Supabase…');
   const {error:uploadError}=await supabase.storage.from('anime-subtitles').upload(path,blob,{cacheControl:'3600',upsert:true,contentType:isAss?'text/plain':'text/vtt'});
   if(uploadError)throw new Error('No se pudo guardar el archivo de subtítulos en Supabase: '+uploadError.message);
   subtitleUrl=supabase.storage.from('anime-subtitles').getPublicUrl(path).data.publicUrl;
  }
  const row={series_id:seriesId,season_id:seasonId,episode_number:Number($('episodeNumber').value),title:$('episodeName').value.trim(),description:$('episodeDescription').value.trim(),source_url:url,audio_sources:Object.fromEntries(Object.entries(audioSources).filter(([,value])=>!!value)),source_type:isDrive(url)?'google_drive':muxVideo(url)?'hls':'direct',duration_seconds:duration,subtitle_url:subtitleUrl||null,subtitle_language:$('episodeSubtitleLanguage').value||'es'};
  if(episodeId)row.id=episodeId;
  const result=$('episodeId').value?await supabase.from('anime_episodes').update(row).eq('id',episodeId):await supabase.from('anime_episodes').insert(row);
  if(result.error)throw result.error;
  modal('episodeFormModal',false);await loadData();if(appRouteFromLocation().view==='admin'){renderAdmin();publishStreamHubCatalog();}else await openDetails(state.selected.id);
 }catch(err){msg('episodeUploadStatus',err.message);alert(err.message);}
 finally{btn.disabled=false;}
};
function editEpisode(ep){$('episodeForm').reset();msg('episodeUploadStatus','');$('episodeId').value=ep.id;$('episodeSeasonSelect').innerHTML=state.seasons.filter(s=>String(s.series_id)===String(state.selected.id)).map(s=>'<option value="'+s.id+'">'+esc(s.name||'Temporada '+s.season_number)+'</option>').join('');$('episodeSeasonSelect').value=ep.season_id;$('episodeNumber').value=ep.episode_number;$('episodeName').value=ep.title;$('episodeDescription').value=ep.description||'';$('episodeUrl').value=ep.source_url||'';const audioSources=episodeAudioSources(ep);if($('episodeUrlEs'))$('episodeUrlEs').value=audioSources.es||'';if($('episodeUrlEn'))$('episodeUrlEn').value=audioSources.en||'';$('episodeSubtitleUrl').value=ep.subtitle_url||'';$('episodeSubtitleFile').value='';$('episodeSubtitleLanguage').value=ep.subtitle_language||'es';$('episodeDuration').value=ep.duration_seconds||'';modal('episodeFormModal');}
function editCurrentSeason(){const s=seasonById(state.selectedSeason);if(!s)return;$('seasonId').value=s.id;$('seasonName').value=s.name||'';$('seasonNumber').value=s.season_number;$('seasonDescription').value=s.description||'';modal('seasonFormModal');}
async function deleteCurrentSeason(){if(!adminOnly()||!state.selectedSeason)return;if(!confirm('Eliminar esta temporada y todos sus episodios?'))return;const id=state.selectedSeason;const {error}=await supabase.from('anime_seasons').delete().eq('id',id);if(error){alert(error.message);return;}await loadData();await openDetails(state.selected.id);}
async function deleteEpisode(ep){if(!confirm('¿Eliminar este episodio?'))return;const {error}=await supabase.from('anime_episodes').delete().eq('id',ep.id);if(error)alert(error.message);else{await loadData();await openDetails(state.selected.id);}}
function navigateToWatch(path){
 const alreadyWatching=isWatchRoute();
 if(location.pathname!==path){
  const nextState={...(history.state||{}),miAnimePlayer:true,miAnimeDirectEntry:false};
  if(alreadyWatching)history.replaceState(nextState,'',path);
  else history.pushState(nextState,'',path);
 }else if(!history.state?.miAnimePlayer){
  history.replaceState({...history.state,miAnimePlayer:true,miAnimeDirectEntry:true},'',path);
 }
}
function playTitle(t){
 if(!t?.url){alert('Esta película no tiene un enlace de vídeo. Edítala para añadirlo.');return;}
 state.episodeQueue=[];
 navigateToWatch('/watch/movie/'+encodeURIComponent(String(t.id)));
 void startPlayer({id:t.id,title:t.name||'Película',url:t.url,source_url:t.url,type:'movie',series_id:null},[],0);
}
function playEpisode(ep,resumeAt=0){
 const queue=state.episodes.filter(x=>String(x.series_id)===String(ep.series_id)).sort((a,b)=>{const sa=seasonById(a.season_id)?.season_number||0,sb=seasonById(b.season_id)?.season_number||0;return sa-sb||a.episode_number-b.episode_number;});
 state.episodeQueue=queue;
 navigateToWatch(watchRouteForEpisode(ep.id));
 startPlayer(ep,queue,resumeAt);
}

function refreshPlayerGeometry(){
 const update=()=>requestAnimationFrame(()=>{
  const shell=$('playerShell'),stage=$('playerStage'),video=$('player');
  if(stage&&video){
   const w=Number(video.videoWidth||state.playerEngine?.videoWidth?.()||0);
   const h=Number(video.videoHeight||state.playerEngine?.videoHeight?.()||0);
   const known=w>0&&h>0;
   stage.classList.toggle('video-is-portrait',known&&h>w);
   stage.classList.toggle('video-is-landscape',known&&w>=h);
   stage.classList.toggle('video-aspect-unknown',!known);
  }
  if(state.playerEngine){try{state.playerEngine.trigger('resize');}catch(e){}}
 });
 update();setTimeout(update,120);setTimeout(update,350);
}
document.addEventListener('fullscreenchange',()=>{const shell=$('playerShell'),active=document.fullscreenElement===shell;syncNativeImmersive(active);if(!active){try{screen.orientation?.unlock?.();}catch(e){}}refreshPlayerGeometry();});
document.addEventListener('webkitfullscreenchange',refreshPlayerGeometry);
window.addEventListener('resize',refreshPlayerGeometry);
window.addEventListener('orientationchange',refreshPlayerGeometry);
if(window.visualViewport){window.visualViewport.addEventListener('resize',refreshPlayerGeometry);window.visualViewport.addEventListener('scroll',refreshPlayerGeometry);}
if(screen.orientation?.addEventListener)screen.orientation.addEventListener('change',refreshPlayerGeometry);

function enterLandscapePlayback(){
 const shell=$('playerShell');
 const mobile=window.matchMedia?.('(max-width: 900px)').matches||/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
 if(!mobile||!shell)return;
 // Debe ejecutarse en el mismo gesto que abre el episodio para que el navegador permita fullscreen.
 if(document.fullscreenElement)return;
 if(typeof shell.requestFullscreen==='function'){
  try{
   const request=shell.requestFullscreen({navigationUI:'hide'});
   if(request&&typeof request.then==='function'){
    request.then(()=>{
     if(screen.orientation?.lock) return screen.orientation.lock('landscape');
    }).catch(error=>console.info('El navegador no permitió bloquear orientación; gira el dispositivo para continuar.',error));
   }
  }catch(error){console.info('Fullscreen/orientación no disponible en este navegador.',error);}
 }
}

async function resolveProviderEpisodeSource(marker){
 const parsed=new URL(marker);
 if(parsed.protocol!=='mi-anime-sdk:')return marker;
 const provider=parsed.hostname.toLowerCase();
 const unitId=decodeURIComponent(parsed.pathname.replace(/^\/+/,'')); 
 const language=parsed.searchParams.get('lang')||'sub';
 const fallbackProvider=parsed.searchParams.get('fallbackProvider')||'';
 const fallbackUnitId=parsed.searchParams.get('fallbackUnitId')||'';
 const preferFallback=parsed.searchParams.get('preferFallback')==='1';
 const supportedHosts=['allanime.day','allmanga.to','wixstatic.com','wixmp.com','mp4upload.com','fast4speed.rsvp','googlevideo.com','sharepoint.com','1drv.ms','1drv.com','anineko.to','megaplay.buzz','anikototv.to','anikotoapi.site','animeparadise.moe','stream.animeparadise.moe','mangadex.org','uploads.mangadex.org','weebcentral.com','mangapill.com','animeav1.com','cdn.animeav1.com','henaojara.net','latanime.org','tioanime.com','yourupload.com','uqload.com','streamtape.com','mixdrop.co','mixdrop.to','filemoon.sx','vidhide.com','vidguard.to','streamwish.to','voe.sx','hqq.tv','pdrain.com','doodstream.com','dood.pm','vidmoly.to','ok.ru','vidsrc.sh','cdn.vidsrc.sh','animeav1.net','henaojara.com','latanime.com','tioanime.net'];
 const resolve=async attempt=>{
  if(!attempt.provider||!attempt.unitId)return null;
  const params=new URLSearchParams({provider:attempt.provider,unitId:attempt.unitId,language:attempt.language||'sub'});
  const response=await fetch('/api/anime/stream?'+params.toString(),{headers:{accept:'application/json'}});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(payload.error||'HTTP '+response.status);
  const stream=payload.data;
  if(stream?.type!=='video'||!Array.isArray(stream.streams))return null;
  for(const candidate of stream.streams){
   let target;try{target=new URL(candidate.sourceUrl||candidate.url||'',location.origin);}catch{continue;}
   const host=target.hostname.toLowerCase();
   if(target.protocol!=='https:'||!supportedHosts.some(domain=>host===domain||host.endsWith('.'+domain)))continue;
   const supplied={...(candidate.headers||{}),...(candidate.behaviorHints?.proxyHeaders?.request||{})},headers={};
   for(const [key,value] of Object.entries(supplied)){
    if(['referer','origin','user-agent','accept'].includes(key.toLowerCase())&&typeof value==='string'&&value.length<=1000&&!/[\r\n]/.test(value))headers[key]=value;
   }
   const params=new URLSearchParams({url:target.href});
   if(Object.keys(headers).length)params.set('h',btoa(unescape(encodeURIComponent(JSON.stringify(headers)))));
   const mime=String(candidate.mimeType||candidate.type||candidate.contentType||'').toLowerCase();
   const isHLS=!!(candidate.isHLS||candidate.isHls||/mpegurl|m3u8|hls/.test(mime)||/\.m3u8(?:$|[?#])/i.test(target.href));
   if(isHLS)params.set('format','hls');
   if(/\.mpd(?:$|[?#])/i.test(target.href)||/dash|application\/dash\+xml/.test(mime))return target.href;
   return '/api/media-proxy?'+params.toString();
  }
  return null;
 };
 const primary={provider,unitId,language};
 const fallback={provider:fallbackProvider,unitId:fallbackUnitId,language:'sub'};
 const attempts=preferFallback?[fallback,primary]:[primary,fallback];
 for(const attempt of attempts){
  if(!attempt.provider||!attempt.unitId)continue;
  try{const source=await resolve(attempt);if(source)return source;}
  catch(error){console.info('No se pudo resolver la fuente '+attempt.provider+':',error.message);}
 }
 throw new Error('No se encontró un vídeo disponible en la fuente seleccionada ni en su respaldo.');
}

async function resolveInternalAnimeStreamUrl(value){
 const target=new URL(value,location.href);
 if(target.origin!==location.origin||target.pathname!=='/api/anime/stream')return value;
 const response=await fetch(target.href,{headers:{accept:'application/json'}});
 const payload=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(payload.error||'La API del proveedor no pudo resolver el stream (HTTP '+response.status+').');
 const streams=payload?.data?.streams;
 if(payload?.data?.type!=='video'||!Array.isArray(streams))throw new Error('La API no devolvió una lista de vídeos reproducibles.');
 const allowedHosts=['allanime.day','allmanga.to','wixstatic.com','wixmp.com','mp4upload.com','fast4speed.rsvp','googlevideo.com','sharepoint.com','1drv.ms','1drv.com','anineko.to','megaplay.buzz','anikototv.to','anikotoapi.site','animeparadise.moe','stream.animeparadise.moe','mangadex.org','uploads.mangadex.org','weebcentral.com','mangapill.com','animeav1.com','cdn.animeav1.com','henaojara.net','latanime.org','tioanime.com','yourupload.com','uqload.com','streamtape.com','mixdrop.co','mixdrop.to','filemoon.sx','vidhide.com','vidguard.to','streamwish.to','voe.sx','hqq.tv','pdrain.com','doodstream.com','dood.pm','vidmoly.to','ok.ru','vidsrc.sh','cdn.vidsrc.sh','animeav1.net','henaojara.com','latanime.com','tioanime.net'];
 for(const candidate of streams){
  let media;try{media=new URL(candidate?.sourceUrl||candidate?.url||'');}catch{continue;}
  if(media.protocol!=='https:'||!allowedHosts.some(domain=>media.hostname===domain||media.hostname.endsWith('.'+domain)))continue;
  const supplied={...(candidate.headers||{}),...(candidate.behaviorHints?.proxyHeaders?.request||{})},headers={};
  for(const [key,val] of Object.entries(supplied)){
   if(['referer','origin','user-agent','accept'].includes(key.toLowerCase())&&typeof val==='string'&&val.length<=1000&&!/[\r\n]/.test(val))headers[key]=val;
  }
  const proxy=new URL('/api/media-proxy',location.origin);
  proxy.searchParams.set('url',media.href);
  if(Object.keys(headers).length)proxy.searchParams.set('h',btoa(unescape(encodeURIComponent(JSON.stringify(headers)))));
  const mime=String(candidate.mimeType||candidate.type||candidate.contentType||'').toLowerCase();
  const isHLS=!!(candidate.isHLS||candidate.isHls||/mpegurl|m3u8|hls/.test(mime)||/\.m3u8(?:$|[?#])/i.test(media.href));
  if(isHLS)proxy.searchParams.set('format','hls');
  if(/\.mpd(?:$|[?#])/i.test(media.href)||/dash|application\/dash\+xml/.test(mime))return media.href;
  return proxy.href;
 }
 throw new Error('La API encontró el episodio, pero no entregó un enlace multimedia permitido.');
}
async function resolveInternalAnimePlayUrl(value){
 const target=new URL(value,location.href);
 if(target.origin!==location.origin||target.pathname!=='/api/anime/play')return value;
 target.searchParams.set('resolve','json');
 // AnimES puede responder 429/5xx de forma transitoria: reintentar antes de rendirse.
 let response=null,payload={},attempts=0;
 for(let attempt=0;attempt<3;attempt++){
  attempts=attempt+1;
  response=await fetch(target.href,{headers:{accept:'application/json'},cache:'no-store'});
  payload=await response.json().catch(()=>({}));
  const transient=response.status===429||response.status>=500;
  if(response.ok||!transient||attempt===2)break;
  await new Promise(resolve=>setTimeout(resolve,700*(attempt+1)));
 }
 if(!response.ok){
  diagnostics.record('player.provider-play-http',{status:response.status,attempts,error:String(payload.error||'').slice(0,180),upstreamStatus:payload.upstream_status||null,streamsFound:payload.streamsFound??null,allowedCandidates:payload.allowedCandidates??null},'error');
  throw new Error(payload.error||'El proveedor no pudo resolver un stream reproducible (HTTP '+response.status+').');
 }
 const resolved=new URL(payload?.data?.playbackUrl||payload?.data?.url||'',target.href);
 if(resolved.origin===location.origin&&resolved.pathname==='/api/media-proxy')return resolved.href;
 // AnimeES también puede devolver páginas de reproductor externo (no archivos de vídeo).
 // Se abren en iframe; nunca se envían como si fueran MP4 al elemento <video>.
 if(payload?.data?.provider==='animes'&&payload?.data?.mode==='iframe'&&resolved.protocol==='https:')return resolved.href;
 // DASH se entrega directamente para no romper las rutas relativas de sus segmentos.
 if(payload?.data?.isDASH===true&&resolved.protocol==='https:')return resolved.href;
 throw new Error(payload?.error||'El proveedor no devolvió una ruta de vídeo o reproductor externo válida.');
}
function episodeAudioSources(ep){
 const raw=ep?.audio_sources;
 let sources={};
 if(raw&&typeof raw==='object'&&!Array.isArray(raw))sources=raw;
 else if(typeof raw==='string'){try{const parsed=JSON.parse(raw);if(parsed&&typeof parsed==='object')sources=parsed;}catch{}}
 const configured=Object.keys(sources).length>0;
 return {es:String(sources.es||sources.latino||(!configured?(ep?.source_url||ep?.url||''):'')).trim(),en:String(sources.en||sources.english||'').trim()};
}
function selectedEpisodeAudioUrl(ep,language=state.currentAudioLanguage){
 const sources=episodeAudioSources(ep);
 return sources[language]||sources.es||sources.en||ep?.source_url||ep?.url||'';
}
function updateAudioLanguageControl(ep){
 const select=$('audioLanguageSelect');if(!select)return;
 const sources=episodeAudioSources(ep);
 const hasEs=!!sources.es,hasEn=!!sources.en;
 select.replaceChildren();
 if(hasEs){const option=document.createElement('option');option.value='es';option.textContent='Español latino';select.append(option);}
 if(hasEn){const option=document.createElement('option');option.value='en';option.textContent='English';select.append(option);}
 const chosen=select.querySelector('option[value="'+state.currentAudioLanguage+'"]')?state.currentAudioLanguage:(hasEs?'es':'en');
 state.currentAudioLanguage=chosen;select.value=chosen;
 select.closest('label')?.classList.toggle('hidden',!(hasEs&&hasEn));
}
async function changeEpisodeAudioLanguage(language){
 const ep=state.activeEpisode;if(!ep)return;
 const sources=episodeAudioSources(ep);if(!sources[language])return;
 if(language===state.currentAudioLanguage)return;
 const position=Math.max(0,Number(state.playerEngine?.currentTime?.())||0);
 state.currentAudioLanguage=language;
 try{localStorage.setItem('miAnimeAudioLanguageV1',language);}catch{}
 updateAudioLanguageControl(ep);
 $('playerNotice').textContent='Cambiando a '+(language==='es'?'español latino':'inglés')+'…';
 await startPlayer(ep,state.episodeQueue,position);
}
$('audioLanguageSelect')?.addEventListener('change',event=>{void changeEpisodeAudioLanguage(event.target.value);});
async function startPlayer(ep,queue,resumeAt=0){
 // Al reproducir, salir de la ficha y mostrar el reproductor como pantalla activa.
 closeAllPlayer();
 state.playerRetryCount=0;
 $('playerRetryButton')?.classList.add('hidden');
 state.resumeAt=Math.max(0,Number(resumeAt)||0);
 modal('detailModal',false);
 openPlayerModal();
 
 state.activeEpisode=ep;const seasonNo=ep.season_number??ep.season??'';const episodeNo=ep.episode_number??ep.number??'';const episodeLabel=(seasonNo!==''&&episodeNo!=='')?`S${String(seasonNo).padStart(2,'0')} E${String(episodeNo).padStart(2,'0')} · `:'';$('playerTitle').textContent=episodeLabel+(ep.title||ep.name||'Reproduciendo');
 let originalUrl=ep.source_url||ep.url;
 if(String(originalUrl||'').startsWith('/api/anime/play')||(()=>{try{return new URL(originalUrl,location.href).pathname==='/api/anime/play';}catch{return false;}})()){
  $('playerNotice').textContent='Preparando vídeo del proveedor…';
  try{originalUrl=await resolveInternalAnimePlayUrl(originalUrl);}
  catch(error){diagnostics.record('player.provider-play-resolve-error',{message:error?.message||'error'},'error');$('playerNotice').textContent='No se pudo preparar el vídeo del proveedor: '+(error?.message||'fuente no disponible');openPlayerModal();return;}
 }
 if(String(originalUrl||'').startsWith('/api/anime/stream')||(()=>{try{const target=new URL(originalUrl,location.href);return target.origin===location.origin&&target.pathname==='/api/anime/stream';}catch{return false;}})()){
  $('playerNotice').textContent='Resolviendo enlace de API a vídeo…';
  try{originalUrl=await resolveInternalAnimeStreamUrl(originalUrl);}
  catch(error){diagnostics.record('player.api-stream-resolve-error',{message:error?.message||'error'},'error');$('playerNotice').textContent='La API no entregó un vídeo reproducible: '+(error?.message||'fuente no disponible');openPlayerModal();return;}
 }
 if(String(originalUrl||'').startsWith('mi-anime-sdk://')){
  $('playerNotice').textContent='Resolviendo enlace de reproducción…';
  try{originalUrl=await resolveProviderEpisodeSource(originalUrl);}
  catch(error){diagnostics.record('player.provider-resolve-error',{message:error?.message||'error'},'error');$('playerNotice').textContent='No se pudo resolver este episodio: '+(error?.message||'fuente no disponible');openPlayerModal();return;}
 }
 let source=resolveSource(originalUrl),url=source.url;
 diagnostics.record('player.start',{source:source.kind,mode:source.mode});
 $('playerNotice').textContent='';
 const directControls=source.mode==='video';$('skipBack').classList.toggle('hidden',!directControls);$('skipForward').classList.toggle('hidden',!directControls);$('playbackRate').closest('label').classList.toggle('hidden',!directControls);$('qualitySelect').closest('label').classList.toggle('hidden',!directControls);
 if(source.mode==='iframe'){
  state.playerEngine?.reset();$('player').classList.add('hidden');$('drivePlayer').classList.remove('hidden');$('drivePlayer').src=url;const externalLink=$('externalSourceLink');if(externalLink){externalLink.href=url;externalLink.classList.toggle('hidden',source.kind==='google-drive');}updateSubtitleLinkButton();$('playerNotice').textContent=source.kind==='google-drive'?'Reproduciendo desde Google Drive dentro de Mi Anime.':(/youtube\.com\/embed\//i.test(url)?'Reproductor oficial de YouTube.':'Contenido abierto mediante el reproductor integrado.');
 }else{
  $('drivePlayer').classList.add('hidden');$('externalSourceLink')?.classList.add('hidden');$('player').classList.remove('hidden');
  if(!state.playerEngine){
   state.playerEngine=createNativePlayer($('player'));
   state.playerEngine.on('error',()=>{
    const err=state.playerEngine.error();diagnostics.record('player.error',{code:err?.code||null,message:err?.message||'Error de reproducción'},'error');
    const isPcloudSource=/\/api\/pcloud-stream\?/.test(state.currentSourceUrl);
    if((err?.code===2||(isPcloudSource&&err?.code===3))&&state.playerRetryCount<(isPcloudSource?3:1)&&state.currentSourceUrl){
     state.playerRetryCount++;diagnostics.record('player.retry',{attempt:state.playerRetryCount,reason:'network'},'warning');
     msg('playerNotice',isPcloudSource?'Se interrumpió la conexión con pCloud. Recuperando la reproducción ('+state.playerRetryCount+'/3)…':'Se interrumpió la conexión. Reintentando la reproducción una vez…');
     if(state.playerRetryTimer)clearTimeout(state.playerRetryTimer);
     state.playerRetryTimer=setTimeout(()=>{state.playerRetryTimer=null;const player=state.playerEngine;if(!player||!state.activeEpisode)return;const resumeAt=Math.max(0,Number(player.currentTime())||0);if(resumeAt>0)player.one('loadedmetadata',()=>{const duration=Number(player.duration())||resumeAt;const target=Math.min(resumeAt,Math.max(0,duration-3));if(target>0)player.currentTime(target);diagnostics.record('player.retry-resume',{seconds:Math.floor(target)});});player.src({src:state.currentSourceUrl,type:state.currentSourceType});player.play().catch(()=>msg('playerNotice','No se pudo reanudar automáticamente. Pulsa reproducir para intentarlo.'));},isPcloudSource?Math.min(5000,700*Math.pow(2,state.playerRetryCount-1)):900);return;
    }
    if(err){const text='No se pudo reproducir este vídeo: '+(err.message||'fuente no compatible o acceso denegado')+'.';$('playerNotice').textContent=text;$('playerRetryButton')?.classList.remove('hidden');}
   });
   state.playerEngine.on('loadedmetadata',updateQualityOptions);
   state.playerEngine.on('playing',()=>{$('playerRetryButton')?.classList.add('hidden');if(/\/api\/pcloud-stream\?/.test(state.currentSourceUrl)){state.playerRetryCount=0;msg('playerNotice','');}});
   ['waiting','stalled','playing','loadedmetadata','ended'].forEach(name=>state.playerEngine.on(name,()=>diagnostics.record('player.'+name,{source:state.activeEpisode?.id?'episode':'movie'})));
  }
  const p=state.playerEngine;p.el().classList.remove('hidden');p.reset();bindMediaEvents(mediaEl());keepOnlyExternalSubtitle();updateSubtitleLinkButton();
  if(source.mode==='video'&&/(?:\.m3u8)(?:$|[?#])/i.test(url))void inspectHlsWithRust(url);
  if(source.mode==='video'&&url.toLowerCase().split(/[?#]/,1)[0].endsWith('.mpd'))void inspectDashWithRust(url);
  const kind=classifyMediaUrlJS(url);const type=kind==='hls'||kind==='mux-hls'?'application/x-mpegURL':kind==='dash'?'application/dash+xml':kind==='webm'?'video/webm':kind==='ogg'?'video/ogg':'video/mp4';
  state.currentSourceUrl=url;state.currentSourceType=type;
  if(state.resumeAt>0){const resumeAt=state.resumeAt;p.one('loadedmetadata',()=>{const duration=Number(p.duration())||resumeAt;const target=Math.min(resumeAt,Math.max(0,duration-3));if(target>0)p.currentTime(target);state.resumeAt=0;diagnostics.record('player.resume',{seconds:Math.floor(target)});});}
  // HLS/DASH pueden necesitar tiempo para adjuntar MediaSource y anunciar que
  // hay datos reproducibles. No llamar play() inmediatamente después de src():
  // algunos WebView responden NotSupportedError antes de que llegue canplay.
  p.src({src:url,type});p.playbackRate(Number($('playbackRate').value)||1);
  if(ep?.subtitle_url)void loadEpisodeSubtitle(ep).catch(error=>{diagnostics.record('player.subtitle-load-unhandled',{message:error?.message||'error'},'warning');msg('playerNotice','No se pudieron cargar los subtítulos de este episodio.');});else clearExternalSubtitle();
  $('playerNotice').textContent='Cargando vídeo…';
  p.one('canplay',()=>{
   p.play().catch(error=>{
    const mediaError=p.error?.(),details={name:error?.name||'Error',message:error?.message||'error',mediaCode:mediaError?.code||null,mediaMessage:mediaError?.message||null,sourceKind:kind};
    if(error?.name==='NotAllowedError'){
     diagnostics.record('player.autoplay-blocked',{reason:'user-gesture-required',...details},'warning');
     msg('playerNotice','El navegador bloqueó el inicio automático. Toca ▶ para reproducir.');
     window.dispatchEvent(new CustomEvent('mianime:player-autoplay-blocked',{detail:{reason:'user-gesture-required'}}));
    }else{
     diagnostics.record('player.autoplay-error',details,'error');
     msg('playerNotice','El vídeo está listo, pero el navegador no pudo iniciarlo. Toca ▶ para reproducir.');
    }
   });
  });
 }

}
function updateQualityOptions(){const s=$('qualitySelect');if(!s)return;s.innerHTML='<option value="auto">Automática</option>';const levels=state.playerEngine?.qualityLevels?.();if(levels?.length){for(let i=0;i<levels.length;i++){const l=levels[i],o=document.createElement('option');o.value=String(i);o.textContent=(l.height||'')+'p';s.append(o);}}s.onchange=()=>state.playerEngine?.setQuality?.(s.value);}
const playbackRateControl=$('playbackRate');
function applyPlaybackRate(){
 const control=$('playbackRate'),rate=Math.max(.25,Math.min(4,Number(control?.value)||1)),video=mediaEl();
 try{if(state.playerEngine)state.playerEngine.playbackRate(rate);}catch(error){console.warn('No se pudo aplicar la velocidad al motor:',error);}
 if(video){try{video.playbackRate=rate;}catch(error){console.warn('No se pudo aplicar la velocidad HTML5:',error);}}
}
if(playbackRateControl){
 playbackRateControl.addEventListener('change',applyPlaybackRate);
 playbackRateControl.addEventListener('input',applyPlaybackRate);
 const video=$('player');
 video?.addEventListener('loadedmetadata',applyPlaybackRate);
 video?.addEventListener('canplay',applyPlaybackRate);
}
function retryCurrentSource(){const player=state.playerEngine,url=state.currentSourceUrl;if(!player||!url)return;const resume=Math.max(0,Number(player.currentTime())||0);state.playerRetryCount=0;$('playerRetryButton')?.classList.add('hidden');msg('playerNotice','Reconectando con la fuente…');player.reset();player.src({src:url,type:state.currentSourceType});player.one('loadedmetadata',()=>{const duration=Number(player.duration())||resume;const target=resume>0?Math.min(resume,Math.max(0,duration-2)):0;if(target>0)player.currentTime(target);});player.play().catch(()=>msg('playerNotice','La fuente está lista. Pulsa reproducir para continuar.'));}
function seekPlayer(delta){const video=mediaEl();if(!video||$('drivePlayer').classList.contains('hidden')===false)return;const useNative=!!state.playerEngine;const current=useNative?state.playerEngine.currentTime():video.currentTime;const duration=useNative?state.playerEngine.duration():video.duration;if(!Number.isFinite(current))return;const next=Math.max(0,Math.min(Number.isFinite(duration)?duration:Infinity,current+delta));if(useNative)state.playerEngine.currentTime(next);else video.currentTime=next;diagnostics.record('player.seek',{deltaSeconds:delta,targetSeconds:Math.round(next),engine:'native-html5'});}
if($('playerRetryButton'))$('playerRetryButton').onclick=retryCurrentSource;
 if($('skipBack'))$('skipBack').onclick=()=>seekPlayer(-10);if($('skipForward'))$('skipForward').onclick=()=>seekPlayer(10);
function clearExternalSubtitle(){
 if(assSubtitleRenderer){try{assSubtitleRenderer.destroy?.();assSubtitleRenderer.dispose?.();}catch{}assSubtitleRenderer=null;}
 const button=$('subtitleLinkButton');if(!button)return;
 const hadNativeTrack=!!button._subtitleTrackElement;
 if(hadNativeTrack){button._subtitleTrackElement.remove();button._subtitleTrackElement=null;}
 if(button._subtitleTextTrack&&state.playerEngine&&!hadNativeTrack){try{state.playerEngine.removeRemoteTextTrack(button._subtitleTextTrack);}catch(error){console.info('No se pudo retirar la pista externa:',error);}}
 if(button._subtitleBlobUrl)URL.revokeObjectURL(button._subtitleBlobUrl);
 button._subtitleTextTrack=null;button._subtitleBlobUrl='';button._subtitleOriginalText='';button._subtitleLanguage='es';button._subtitleUrl='';button.dataset.subtitleUrl='';button.dataset.subtitleEnabled='false';button.setAttribute('aria-pressed','false');button.textContent='CC';button.title='Activar subtítulos';
}
function convertAssSubtitleToVtt(source){
 const lines=source.replace(/^\uFEFF/,'').split(/\r?\n/);
 let format=[],cues=[];
 const timeToVtt=value=>{
  const m=String(value||'').trim().match(/^(\d+):(\d{2}):(\d{2})[.](\d{2,3})$/);
  if(!m)return '';
  const ms=m[4].length===2?Number(m[4])*10:Number(m[4]);
  return String(m[1]).padStart(2,'0')+':'+m[2]+':'+m[3]+'.'+String(ms).padStart(3,'0');
 };
 for(const line of lines){
  if(/^\s*Format\s*:/i.test(line)){format=line.slice(line.indexOf(':')+1).split(',').map(x=>x.trim().toLowerCase());continue;}
  if(!/^\s*Dialogue\s*:/i.test(line)||!format.length)continue;
  let rest=line.slice(line.indexOf(':')+1);const fields=[];
  for(let i=0;i<format.length-1;i++){const comma=rest.indexOf(',');if(comma<0)break;fields.push(rest.slice(0,comma));rest=rest.slice(comma+1);}
  fields.push(rest);if(fields.length!==format.length)continue;
  const row=Object.fromEntries(format.map((key,i)=>[key,fields[i]]));
  const start=timeToVtt(row.start),end=timeToVtt(row.end);if(!start||!end)continue;
  let text=String(row.text||'').replace(/\{[^}]*\}/g,'').replace(/\\[Nn]/g,'\n').replace(/\\h/g,' ');
  text=text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').trim();
  if(text)cues.push(start+' --> '+end+'\n'+text);
 }
 if(!cues.length)throw new Error('El archivo ASS no contiene diálogos compatibles.');
 return 'WEBVTT\n\n'+cues.join('\n\n')+'\n';
}
function shiftSubtitleTiming(source,offsetMs=500){
 const toMs=(hours,minutes,seconds,millis)=>((Number(hours)||0)*3600+(Number(minutes)||0)*60+(Number(seconds)||0))*1000+(Number(millis)||0);
 const stamp=ms=>{
  const safe=Math.max(0,ms),h=Math.floor(safe/3600000),m=Math.floor(safe%3600000/60000),s=Math.floor(safe%60000/1000),v=Math.floor(safe%1000);
  return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+String(v).padStart(3,'0');
 };
 return source.replace(/(^|\n)((?:\d{2,}:)?\d{2}:\d{2}[.,]\d{3})([ \t]+-->[ \t]+)((?:\d{2,}:)?\d{2}:\d{2}[.,]\d{3})/g,(match,prefix,start,arrow,end)=>{
  const parse=value=>{const parts=value.replace(',','.').split(/[:.]/);return parts.length===4?toMs(parts[0],parts[1],parts[2],parts[3]):toMs(0,parts[0],parts[1],parts[2]);};
  return prefix+stamp(parse(start)-offsetMs)+arrow+stamp(parse(end)-offsetMs);
 });
}
function keepOnlyExternalSubtitle(){
 const button=$('subtitleLinkButton'),video=mediaEl();
 if(!video?.textTracks)return;
 const selected=button?._subtitleTextTrack||button?._subtitleTrackElement?.track||null;
 for(let i=0;i<video.textTracks.length;i++){
  const track=video.textTracks[i];
  track.mode=selected&&track===selected?'showing':'disabled';
 }
 if(selected)selected.mode='showing';
}
function installExternalSubtitle(text,language='es',originalUrl='',provider='external'){
 const button=$('subtitleLinkButton');
 clearExternalSubtitle();
 const adjusted=shiftSubtitleTiming(text,500+subtitleTimingAdjustmentMs);
 const blobUrl=URL.createObjectURL(new Blob([adjusted],{type:'text/vtt;charset=utf-8'}));
 let track=null;
 const native=mediaEl();
 if(native){
  const trackElement=document.createElement('track');
  trackElement.kind='subtitles';trackElement.label='Subtítulos pequeños';trackElement.srclang=language||'es';trackElement.src=blobUrl;trackElement.default=false;
  native.appendChild(trackElement);button._subtitleTrackElement=trackElement;track=trackElement.track;
  button._subtitleTextTrack=track;
  trackElement.addEventListener('load',()=>{const loadedTrack=trackElement.track;if(loadedTrack){button._subtitleTextTrack=loadedTrack;keepOnlyExternalSubtitle();}},{once:true});
  keepOnlyExternalSubtitle();
  native.textTracks?.addEventListener?.('addtrack',keepOnlyExternalSubtitle);
  native.textTracks?.addEventListener?.('change',keepOnlyExternalSubtitle);
  native.addEventListener('loadedmetadata',keepOnlyExternalSubtitle);
 }else{
  const p=state.playerEngine;if(!p)throw new Error('El reproductor no está listo para recibir subtítulos.');
  const remote=p.addRemoteTextTrack({kind:'subtitles',src:blobUrl,srclang:language||'es',label:'Subtítulos',default:true},false);
  track=remote?.track||remote;
  if(remote?.addEventListener)remote.addEventListener('load',()=>{if(track)track.mode='showing';},{once:true});
 }
 button._subtitleTextTrack=track;button._subtitleBlobUrl=blobUrl;button._subtitleOriginalText=text;button._subtitleLanguage=language||'es';button._subtitleUrl=originalUrl;
 button.dataset.subtitleUrl=originalUrl;button.dataset.subtitleEnabled='true';button.setAttribute('aria-pressed','true');
 if(track)track.mode='showing';
 button.textContent='CC ✓';button.title='Desactivar subtítulos';
 const totalOffset=500+subtitleTimingAdjustmentMs;
 $('subtitleSyncValue').textContent=(totalOffset>0?'−':'+')+Math.abs(totalOffset/1000).toFixed(1)+' s';
 diagnostics.record('player.subtitle-link-added',{provider,offsetMs:totalOffset,format:'vtt'});
}
async function addSubtitleFromLink(linkValue,language='es'){
 if(!state.playerEngine||$('drivePlayer')?.classList.contains('hidden')===false){alert('Los subtítulos están disponibles para vídeos directos.');return;}
 const link=linkValue||prompt('Pega el enlace público de pCloud del subtítulo (.srt, .vtt o .ass):');if(!link)return;
 let url;try{url=new URL(String(link).trim());if(!['http:','https:'].includes(url.protocol))throw new Error('Protocolo no permitido');}catch(error){alert('El enlace no es válido. Usa un enlace público de pCloud.');return;}
 const button=$('subtitleLinkButton');button.disabled=true;button.textContent='…';
 try{
  const share=parsePcloudShare(url.href);let requestUrl;
  if(share.code){requestUrl=new URL('/api/pcloud-subtitle',location.origin);requestUrl.searchParams.set('code',share.code);if(share.fileid)requestUrl.searchParams.set('fileid',share.fileid);}else requestUrl=url;
  const response=await fetch(requestUrl.href,{mode:'cors',credentials:'omit'});if(!response.ok){const detail=await response.text().catch(()=> '');throw new Error(detail||'El servidor respondió '+response.status);}
  let text=await response.text();if(!text.trim()||text.length>8*1024*1024)throw new Error('El archivo está vacío o supera 8 MB.');
  text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  if(/^\s*(?:\[Script Info\]|\[Events\])/im.test(text)||/\.(?:ass|ssa)(?:$|[?#])/i.test(url.href)){await renderAssSubtitle(text,language,url.href);return;}
  else if(!/^WEBVTT(?:\s|$)/i.test(text.trimStart())){if(!/-->/.test(text))throw new Error('El archivo no parece ser VTT, SRT o ASS.');text='WEBVTT\n\n'+text.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g,'$1.$2');}
  installExternalSubtitle(text,language,url.href,share.code?'pcloud':'external');
 }catch(error){button.textContent='CC';alert('No se pudo cargar el subtítulo. Verifica que el archivo de pCloud sea público y que corresponda a .srt, .vtt o .ass. Detalle: '+error.message);}
 finally{button.disabled=false;updateSubtitleLinkButton();}
}
function adjustSubtitleTiming(deltaMs){
 const button=$('subtitleLinkButton');
 if(!button?._subtitleOriginalText){msg('playerNotice','Primero carga un subtítulo para ajustar la sincronización.');return;}
 const text=button._subtitleOriginalText,language=button._subtitleLanguage||'es',url=button._subtitleUrl||'';
 const provider=parsePcloudShare(url).code?'pcloud':'external';
 subtitleTimingAdjustmentMs=Math.max(-30000,Math.min(30000,subtitleTimingAdjustmentMs+deltaMs));
 installExternalSubtitle(text,language,url,provider);
 const total=500+subtitleTimingAdjustmentMs;
 $('subtitleSyncValue').textContent=(total>0?'−':'+')+Math.abs(total/1000).toFixed(1)+' s';
 msg('playerNotice','Sincronización de subtítulos: '+(total>0?'adelantados ':'retrasados ')+Math.abs(total/1000).toFixed(1)+' segundos.');
 if($('subtitleLinkButton')._subtitleTextTrack)$('subtitleLinkButton')._subtitleTextTrack.mode='showing';
}
async function loadEpisodeSubtitle(ep){if(ep?.subtitle_url)await addSubtitleFromLink(ep.subtitle_url,ep.subtitle_language||'es');}
const localSubtitleFileLoaded=true;
$('localSubtitleInput')?.addEventListener('change',async event=>{
 const input=event.currentTarget, file=input?.files?.[0];
 if(!file)return;
 const button=$('subtitleLinkButton');
 try{
  if(!state.playerEngine||$('drivePlayer')?.classList.contains('hidden')===false)throw new Error('Los subtítulos locales están disponibles para vídeos directos.');
  if(file.size>10*1024*1024)throw new Error('El subtítulo supera el límite de 10 MB.');
  const name=String(file.name||'subtitulo.ass'),ext=name.split('.').pop().toLowerCase();
  if(!/^(vtt|srt|ass|ssa)$/.test(ext))throw new Error('Selecciona un archivo VTT, SRT o ASS/SSA.');
  let text=await file.text();
  text=String(text||'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  if(!text.trim())throw new Error('El archivo de subtítulos está vacío.');
  if(ext==='ass'||ext==='ssa'||/^\s*(?:\\[Script Info\\]|\\[Events\\])/im.test(text)){
   await renderAssSubtitle(text,$('episodeSubtitleLanguage')?.value||'es',name);
  }else{
   if(ext==='vtt'&&!/^WEBVTT(?:\\s|$)/i.test(text.trimStart()))text='WEBVTT\n\n'+text;
   else if(ext==='srt')text=subtitleFileToVtt(text,name);
   else if(!/^WEBVTT(?:\\s|$)/i.test(text.trimStart())){
    if(!/-->/.test(text))throw new Error('El archivo no parece ser VTT o SRT.');
    text='WEBVTT\n\n'+text.replace(/(\\d{1,2}:\\d{2}:\\d{2}),(\\d{1,3})/g,(_,t,ms)=>t+'.'+String(ms).padEnd(3,'0').slice(0,3));
   }
   installExternalSubtitle(text,$('episodeSubtitleLanguage')?.value||'es',name,'local');
  }
  msg('playerNotice','Subtítulo local cargado correctamente.');
  diagnostics.record('player.local-subtitle-loaded',{name,format:ext},'info');
 }catch(error){
  if(button)button.textContent='CC';
  diagnostics.record('player.local-subtitle-error',{name:file.name,message:error?.message||'error'},'warning');
  msg('playerNotice','No se pudo cargar el subtítulo: '+(error?.message||'archivo no compatible'));
 }finally{
  input.value='';
  updateSubtitleLinkButton();
 }
});
function toggleSubtitleTrack(){
 const button=$('subtitleLinkButton');if(assSubtitleRenderer){const enabled=button.dataset.subtitleEnabled!=='true';button.dataset.subtitleEnabled=String(enabled);button.setAttribute('aria-pressed',String(enabled));button.textContent=enabled?'CC ✓':'CC';button.title=enabled?'Desactivar subtítulos ASS':'Activar subtítulos ASS';const canvas=assSubtitleRenderer.canvas;if(canvas)canvas.style.display=enabled?'':'none';return;}
 const video=mediaEl(),external=button?._subtitleTextTrack||button?._subtitleTrackElement?.track;
 const tracks=video?.textTracks;
 const track=external||Array.from({length:tracks?.length||0},(_,i)=>tracks[i]).find(item=>item.kind==='subtitles'||item.kind==='captions');
 if(track){const enabled=track.mode!=='showing';for(let i=0;i<(tracks?.length||0);i++)tracks[i].mode=tracks[i]===track&&enabled?'showing':'disabled';if(button){button.dataset.subtitleEnabled=String(enabled);button.setAttribute('aria-pressed',String(enabled));button.textContent=enabled?'CC ✓':'CC';button.title=enabled?'Desactivar subtítulos':'Activar subtítulos';}return;}
 void addSubtitleFromLink();
}
function updateSubtitleLinkButton(){
 const button=$('subtitleLinkButton');if(!button)return;
 const direct=!!state.playerEngine&&$('drivePlayer')?.classList.contains('hidden')!==false;
 button.classList.toggle('visible',direct);button.setAttribute('aria-hidden',String(!direct));
}
function setFakeFullscreen(enabled){
 const modalEl=$('playerModal');
 modalEl.classList.toggle('fake-player-fullscreen',enabled);
 document.body.classList.toggle('fake-player-open',enabled);
 $('fullscreenButton').textContent=enabled?'⛶ Salir de pantalla completa':'⛶ Pantalla completa';
 syncNativeOrientation(enabled?'landscape':'auto');
  syncNativeImmersive(enabled);
 state.playerEngine?.userActive(true);updateSubtitleLinkButton(enabled);
 msg('playerNotice',enabled?'Modo de pantalla completa adaptado para esta APK.':'');
}
function fullscreenError(error){
 console.warn('No se pudo activar pantalla completa nativa; usando modo ampliado:',error);
 setFakeFullscreen(true);
}
function togglePlayerFullscreen(){
 // Usar el mismo modo de pantalla completa para TODOS los episodios y fuentes.
 // Así los controles adicionales permanecen visibles sin depender del reproductor nativo.
 const modalEl=$('playerModal');
 setFakeFullscreen(!modalEl.classList.contains('fake-player-fullscreen'));
}




if($('fullscreenButton'))$('fullscreenButton').onclick=togglePlayerFullscreen;
if($('subtitleMenuButton'))$('subtitleMenuButton').onclick=()=>toggleSubtitleTrack();if($('subtitleSyncMinus'))$('subtitleSyncMinus').onclick=()=>adjustSubtitleTiming(-500);if($('subtitleSyncPlus'))$('subtitleSyncPlus').onclick=()=>adjustSubtitleTiming(500);
function syncFullscreenButton(){
 const active=!!(document.fullscreenElement||document.webkitFullscreenElement);
 if(!$('playerModal').classList.contains('fake-player-fullscreen'))$('fullscreenButton').textContent=active?'⛶ Salir de pantalla completa':'⛶ Pantalla completa';
}
document.addEventListener('fullscreenchange',()=>{syncFullscreenButton();if(document.fullscreenElement)state.playerEngine?.userActive(true);updateSubtitleLinkButton();});
document.addEventListener('webkitfullscreenchange',()=>{syncFullscreenButton();if(document.webkitFullscreenElement)state.playerEngine?.userActive(true);updateSubtitleLinkButton();});
function onWebkitBeginFullscreen(){$('fullscreenButton').textContent='⛶ Salir de pantalla completa';state.playerEngine?.userActive(true);updateSubtitleLinkButton();}
function onWebkitEndFullscreen(){$('fullscreenButton').textContent='⛶ Pantalla completa';updateSubtitleLinkButton(false);}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('playerModal').classList.contains('fake-player-fullscreen'))setFakeFullscreen(false);});
function onMediaTimeUpdate(){const ep=state.activeEpisode,video=mediaEl();if(ep?.id&&video&&mediaDuration())saveProgress(ep,video.currentTime);}
const progressWriteAt=new Map();
async function saveProgress(ep,seconds,{force=false}={}){
 if(!ep?.id||!ep.series_id||!Number.isFinite(Number(seconds)))return;
 const key=String(ep.id),now=Date.now(),last=progressWriteAt.get(key)||0;
 if(!force&&Number(seconds)>2&&now-last<12000)return;
 if(Number(seconds)<=2&&!force)return;
 progressWriteAt.set(key,now);
 if(progressWriteAt.size>100)progressWriteAt.delete(progressWriteAt.keys().next().value);
 const duration=mediaDuration()||ep.duration_seconds||0;
 if(state.guest){saveGuestProgress(ep,seconds,duration);return;}
 if(!state.user?.id)return;
 const row={user_id:state.user.id,episode_id:ep.id,series_id:String(ep.series_id),progress_seconds:Math.floor(seconds),duration_seconds:Math.floor(duration),updated_at:new Date().toISOString()};
 const {error}=await supabase.from('anime_watch_history').upsert(row,{onConflict:'user_id,episode_id'});
 if(error){diagnostics.record('history.remote-write-error',{message:error.message},'warning');console.warn('No se pudo guardar progreso',error.message);}
 else{
  state.history=[row,...state.history.filter(item=>String(item.episode_id)!==String(ep.id))].slice(0,30);
  saveCachedUserHistory();renderContinue();
 }
}
function flushActiveProgress(){
 const ep=state.activeEpisode,seconds=Number(mediaEl()?.currentTime||0);
 if(ep?.id&&seconds>2)void saveProgress(ep,seconds,{force:true});
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushActiveProgress();});
window.addEventListener('pagehide',flushActiveProgress);
async function markEpisodeWatched(ep){
 if(!ep?.id||!ep.series_id)return;
 state.watched.add(String(ep.id));
 const duration=Math.floor(mediaDuration()||ep.duration_seconds||0);
 if(state.guest){saveGuestProgress(ep,duration||Math.floor(mediaEl()?.currentTime||0),duration);}
 else if(state.user?.id){
  const row={user_id:state.user.id,episode_id:ep.id,series_id:String(ep.series_id),progress_seconds:duration||Math.floor(mediaEl()?.currentTime||0),duration_seconds:duration,updated_at:new Date().toISOString()};
  const {error}=await supabase.from('anime_watch_history').upsert(row,{onConflict:'user_id,episode_id'});
  if(error){diagnostics.record('history.complete-write-error',{message:error.message},'warning');console.warn('No se pudo marcar como visto',error.message);}
  else{state.history=[row,...state.history.filter(h=>String(h.episode_id)!==String(ep.id))].slice(0,30);saveCachedUserHistory();renderContinue();}
 }
 if(state.selected)renderEpisodes();
}
function syncEpisodeButtons(){const i=state.episodeQueue.findIndex(x=>String(x.id)===String(state.activeEpisode?.id));$('prevEpisode').disabled=i<=0;$('nextEpisode').disabled=i<0||i>=state.episodeQueue.length-1;$('nextEpisode').textContent='Siguiente episodio ⏭';$('episodesButton').classList.toggle('hidden',!state.activeEpisode?.series_id);}
async function onMediaEnded(){const finished=state.activeEpisode;await markEpisodeWatched(finished);const i=state.episodeQueue.findIndex(x=>String(x.id)===String(finished?.id));if(i>=0&&state.episodeQueue[i+1])playEpisode(state.episodeQueue[i+1]);else $('playerNotice').textContent='¡Has terminado esta serie por ahora!';}
// Registra los eventos en el <video> real. Con las mismas funciones, repetir la llamada no duplica listeners;
// se vuelve a llamar tras restablecer la reproducción para mantener los eventos en el <video> real.
function bindMediaEvents(video){
 if(!video||typeof video.addEventListener!=='function')return;
 video.addEventListener('playing',onMediaPlaying);video.addEventListener('pause',onMediaStopped);video.addEventListener('ended',onMediaStopped);video.addEventListener('emptied',onMediaStopped);
 video.addEventListener('loadeddata',refreshPlayerGeometry);video.addEventListener('playing',refreshPlayerGeometry);
 video.addEventListener('pause',flushActiveProgress);
 video.addEventListener('webkitbeginfullscreen',onWebkitBeginFullscreen);video.addEventListener('webkitendfullscreen',onWebkitEndFullscreen);
 video.ontimeupdate=onMediaTimeUpdate;video.onended=onMediaEnded;
}
bindMediaEvents($('player'));
const playerVideo=$('player');
const playerClock=value=>{const n=Math.max(0,Math.floor(Number(value)||0)),h=Math.floor(n/3600),m=Math.floor(n%3600/60),sec=n%60;return h?String(h)+':'+String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0'):String(m)+':'+String(sec).padStart(2,'0');};
function syncCinemaControls(){
 if(!playerVideo)return;
 const duration=Number(playerVideo.duration)||0,current=Number(playerVideo.currentTime)||0;
 const progress=$('playerProgress');if(progress&&duration>0)progress.value=String(Math.round(current/duration*1000));
 const currentLabel=$('playerCurrentTime'),durationLabel=$('playerDuration');
 if(currentLabel)currentLabel.textContent=playerClock(current);
 if(durationLabel)durationLabel.textContent=playerClock(duration);
 const toggle=$('playerPlayToggle');if(toggle){toggle.textContent=playerVideo.paused?'▶':'Ⅱ';toggle.setAttribute('aria-label',playerVideo.paused?'Reproducir':'Pausar');}
}
['timeupdate','loadedmetadata','durationchange','play','pause','ended','seeking'].forEach(name=>playerVideo?.addEventListener(name,syncCinemaControls));
$('playerPlayToggle')?.addEventListener('click',()=>{if(!playerVideo)return;if(playerVideo.paused){const result=state.playerEngine?.play?.()??playerVideo.play();result?.catch?.(()=>msg('playerNotice','Pulsa reproducir para iniciar el vídeo.'));}else{state.playerEngine?.pause?.();playerVideo.pause();}syncCinemaControls();});
$('playerProgress')?.addEventListener('input',event=>{const duration=Number(playerVideo?.duration)||0;if(duration>0){const target=duration*(Number(event.target.value)||0)/1000;if(state.playerEngine)state.playerEngine.currentTime(target);else playerVideo.currentTime=target;syncCinemaControls();}});
if($('nextEpisode'))$('nextEpisode').onclick=()=>{const i=state.episodeQueue.findIndex(x=>String(x.id)===String(state.activeEpisode?.id));if(i>=0&&state.episodeQueue[i+1])playEpisode(state.episodeQueue[i+1]);};
if($('prevEpisode'))$('prevEpisode').onclick=()=>{const i=state.episodeQueue.findIndex(x=>String(x.id)===String(state.activeEpisode?.id));if(i>0)playEpisode(state.episodeQueue[i-1]);};
if($('episodesButton'))$('episodesButton').onclick=()=>{const seriesId=state.activeEpisode?.series_id;if(!seriesId)return;if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});dismissPlayerModal();openDetails(seriesId);};
async function toggleWatchlist(id){const key=String(id);if(state.guest){if(state.watchlist.has(key))state.watchlist.delete(key);else state.watchlist.add(key);localStorage.setItem('miAnimeWatchlistV1',JSON.stringify([...state.watchlist]));if(state.selected)$('toggleWatchlist').textContent=state.watchlist.has(key)?'✓ En mi lista':'＋ Mi lista';render();return;}if(state.watchlist.has(key)){const {error}=await supabase.from('anime_watchlist').delete().eq('user_id',state.user.id).eq('series_id',key);if(error)alert(error.message);else state.watchlist.delete(key);}else{const {error}=await supabase.from('anime_watchlist').insert({user_id:state.user.id,series_id:key});if(error)alert(error.message);else state.watchlist.add(key);}if(state.selected) $('toggleWatchlist').textContent=state.watchlist.has(key)?'✓ En mi lista':'＋ Mi lista';render();}
$('adminOpen').onclick=()=>{if(!adminOnly())return;renderAdmin();history.pushState({miAnimeRoute:'admin',returnView:state.view},'',appRouteUrl('admin'));setPageRouteClass('admin');modal('adminModal');};
$('profileOpen')?.addEventListener('click',()=>{
 if(!state.user){
  $('loginEmail').value='';$('loginPassword').value='';msg('loginStatus','');
  modal('loginModal',true);
  setTimeout(()=>$('loginEmail')?.focus(),80);
  return;
 }
 $('profileCurrentEmail').textContent=state.user.email||'Cuenta conectada';
 $('profileNewEmail').value='';$('profileNewPassword').value='';msg('profileStatus','');
 modal('profileModal',true);
});
$('loginForm')?.addEventListener('submit',async event=>{
 event.preventDefault();
 const email=$('loginEmail').value.trim(),password=$('loginPassword').value;
 if(!email||!password){msg('loginStatus','Escribe tu correo y contraseña.');return;}
 const submit=$('loginSubmit');submit.disabled=true;submit.textContent='Entrando…';msg('loginStatus','');
 try{
  const {data,error}=await supabase.auth.signInWithPassword({email,password});
  if(error)throw error;
  if(!data?.user)throw new Error('No se pudo confirmar la sesión. Inténtalo de nuevo.');
  modal('loginModal',false);
  await boot(data.user);
 }catch(error){
  msg('loginStatus','No se pudo iniciar sesión: '+(error?.message||'Comprueba tus datos e inténtalo de nuevo.'));
 }finally{submit.disabled=false;submit.textContent='Iniciar sesión';}
});
$('profileForm')?.addEventListener('submit',async event=>{
 event.preventDefault();
 if(!state.user){msg('profileStatus','No hay una sesión activa.');return;}
 const email=$('profileNewEmail').value.trim();
 const password=$('profileNewPassword').value;
 if(!email&&!password){msg('profileStatus','Escribe el nuevo correo o la nueva contraseña.');return;}
 if(password&&password.length<8){msg('profileStatus','La contraseña debe tener al menos 8 caracteres.');return;}
 const updates={};if(email)updates.email=email;if(password)updates.password=password;
 const save=$('profileSave');save.disabled=true;save.textContent='Guardando…';msg('profileStatus','');
 try{
  const {data,error}=await supabase.auth.updateUser(updates);
  if(error)throw error;
  if(data?.user){state.user=data.user;applyUser(data.user);$('profileCurrentEmail').textContent=data.user.email||email||'Cuenta conectada';}
  $('profileNewEmail').value='';$('profileNewPassword').value='';
  msg('profileStatus',email?'Solicitud enviada. Revisa tu correo para confirmar el cambio de dirección.':'Contraseña actualizada correctamente.');
 }catch(error){msg('profileStatus','No se pudo actualizar la cuenta: '+(error?.message||'Error desconocido'));}
 finally{save.disabled=false;save.textContent='Guardar cambios';}
});
$('profileSignOut')?.addEventListener('click',async()=>{
 const button=$('profileSignOut');button.disabled=true;button.textContent='Cerrando sesión…';
 try{const {error}=await supabase.auth.signOut();if(error)throw error;state.user=null;state.admin=false;state.guest=true;modal('profileModal',false);window.location.replace('/');}
 catch(error){msg('profileStatus','No se pudo cerrar sesión: '+(error?.message||'Error desconocido'));button.disabled=false;button.textContent='Cerrar sesión';}
});
document.querySelectorAll('[data-admin-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-admin-tab]').forEach(x=>x.classList.toggle('active',x===b));['dashboard','content','providers','diagnostics','siteUrl'].forEach(x=>$('admin'+x[0].toUpperCase()+x.slice(1))?.classList.toggle('hidden',x!==b.dataset.adminTab));if(b.dataset.adminTab==='providers')renderProviderAudit();if(b.dataset.adminTab==='diagnostics')renderDiagnosticsPanel();if(b.dataset.adminTab==='siteUrl')renderPublicSiteUrlPanel();});
const PROVIDER_TAB_BLOCKS={discovery:'adminDiscovery',animeLatam:'adminAnimeLatam',streamx:'adminStreamx',cloud:'adminProviderAudit',providers:null};
const SOURCE_KIND_LABELS={direct:'Reproducible directo',external:'Fuente externa',unverified:'Sin verificar',invalid:'Enlace no válido',empty:'Sin enlace'};
// Clasifica el formato del enlace guardado. No comprueba la disponibilidad remota: eso requiere reproducirlo.
function sourceKindForAudit(url){
 const value=String(url||'').trim();
 if(!value)return 'empty';
 let parsed;try{parsed=new URL(value);}catch{return 'invalid';}
 if(parsed.protocol!=='https:'&&parsed.protocol!=='http:')return 'invalid';
 if(isDrive(value)||/(^|\.)(vidsrc\.|blogger\.com$|mp4upload\.com$)/i.test(parsed.hostname)||/\/embed(\/|$)/i.test(parsed.pathname))return 'external';
 if(/\.(mp4|webm|m3u8|mpd|ogv|ogg)$/i.test(parsed.pathname))return 'direct';
 return 'unverified';
}
function renderProviderAudit(){
 const host=$('providerAuditPanel');if(!host)return;
 const kinds={direct:0,external:0,unverified:0,invalid:0,empty:0};
 const rows=new Map(state.titles.map(t=>[String(t.id),{name:t.name||'Sin título',episodes:0,direct:0,external:0,unverified:0,problems:0}]));
 for(const ep of state.episodes){
  const row=rows.get(String(ep.series_id));if(row)row.episodes++;
  const audio=ep.audio_sources&&typeof ep.audio_sources==='object'?Object.values(ep.audio_sources):[];
  const urls=[...new Set([ep.source_url,ep.url,ep.vidsrc_url,...audio].map(v=>String(v||'').trim()).filter(Boolean))];
  if(!urls.length){kinds.empty++;if(row)row.problems++;continue;}
  for(const url of urls){
   const kind=sourceKindForAudit(url);kinds[kind]++;
   if(!row)continue;
   if(kind==='direct')row.direct++;else if(kind==='external')row.external++;else if(kind==='unverified')row.unverified++;else row.problems++;
  }
 }
 host.replaceChildren();
 const summary=document.createElement('div');summary.className='provider-audit-summary';
 for(const [key,label] of Object.entries(SOURCE_KIND_LABELS)){const chip=document.createElement('span');chip.className='provider-audit-chip '+key;chip.textContent=label+': '+kinds[key];summary.append(chip);}
 host.append(summary);
 const list=document.createElement('div');list.className='provider-audit-list';
 const sorted=[...rows.entries()].map(([id,row])=>({id,...row})).sort((a,b)=>a.name.localeCompare(b.name,'es'));
 if(!sorted.length){const empty=document.createElement('p');empty.className='muted';empty.textContent='Todavía no hay títulos en el catálogo.';list.append(empty);}
 for(const row of sorted){
  const line=document.createElement('div');line.className='provider-audit-row';
  const name=document.createElement('b');name.textContent=row.name;
  const detail=document.createElement('span');detail.className='muted';
  detail.textContent=!row.episodes?'Sin resultados: este título no tiene episodios importados.':row.episodes+' episodio(s) · directos '+row.direct+' · externos '+row.external+' · sin verificar '+row.unverified+' · con problemas '+row.problems;
  line.append(name,detail);list.append(line);
 }
 host.append(list);
}
async function renderPublicSiteUrlPanel(){
 const input=$('publicSiteUrlInput'),current=$('publicSiteUrlCurrent'),status=$('publicSiteUrlStatus');
 if(!input||!current||!status)return;
 status.textContent='Consultando la configuración global…';
 input.value=state.publicSiteUrl||'';
 try{
  const {data,error}=await supabase.from('app_settings').select('setting_value').eq('setting_key','public_site_url').maybeSingle();
  if(error)throw error;
  state.publicSiteUrl=String(data?.setting_value||'').trim();
  input.value=state.publicSiteUrl;
  current.textContent='URL pública actual: '+(state.publicSiteUrl||location.origin+' (dirección predeterminada)');
  status.textContent='';
 }catch(error){
  status.textContent='No se pudo cargar la URL: '+(error?.message||'Error de conexión');
 }
}
$('savePublicSiteUrl')?.addEventListener('click',async()=>{
 if(!adminOnly())return;
 const button=$('savePublicSiteUrl'),status=$('publicSiteUrlStatus');
 let raw=$('publicSiteUrlInput').value.trim();
 if(raw&&!/^https?:\/\//i.test(raw))raw='https://'+raw;
 if(raw){
  let parsed;
  try{parsed=new URL(raw);}catch{status.textContent='Escribe una URL válida, por ejemplo https://mi-anime.com';return;}
  if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password){status.textContent='La URL debe comenzar con http:// o https:// y no incluir credenciales.';return;}
  raw=parsed.toString().replace(/\/$/,'');
 }
 button.disabled=true;status.textContent='Guardando URL para todos los usuarios…';
 try{
  const {error}=await supabase.from('app_settings').upsert({setting_key:'public_site_url',setting_value:raw,updated_at:new Date().toISOString()},{onConflict:'setting_key'});
  if(error)throw error;
  state.publicSiteUrl=raw;
  $('publicSiteUrlCurrent').textContent='URL pública actual: '+(raw||location.origin+' (dirección predeterminada)');
  status.textContent=raw?'URL pública guardada correctamente.':'Se restauró la dirección predeterminada.';
 }catch(error){status.textContent='No se pudo guardar la URL: '+(error?.message||'Error de permisos o conexión');}
 finally{button.disabled=false;}
});
$('copyPublicSiteUrl')?.addEventListener('click',async()=>{
 const value=publicAppUrl('home');
 try{await navigator.clipboard.writeText(value);$('publicSiteUrlStatus').textContent='Enlace público copiado: '+value;}
 catch{$('publicSiteUrlStatus').textContent='No se pudo copiar automáticamente. Enlace: '+value;}
});
function renderAdmin(){
 $('statTitles').textContent=state.titles.length;$('statSeasons').textContent=state.seasons.length;$('statEpisodes').textContent=state.episodes.length
 $('adminCatalog').replaceChildren(...state.titles.map(t=>{const r=document.createElement('div');r.className='admin-row';r.innerHTML='<span><b>'+esc(t.name)+'</b><small>'+(t.type==='movie'?'Película':'Serie')+'</small></span><button class="secondary">Editar</button><button class="danger">Eliminar</button>';r.querySelector('.secondary').onclick=()=>editTitle(t);r.querySelector('.danger').onclick=()=>deleteTitle(t);return r;}));
 syncAdminQuickSelectors();
}
function syncAdminQuickSelectors(){
 const titleSelect=$('adminQuickTitle'),seasonSelect=$('adminQuickSeason'),episodeSelect=$('adminQuickEpisode');
 if(!titleSelect||!seasonSelect||!episodeSelect)return;
 const oldTitle=titleSelect.value,oldSeason=seasonSelect.value,oldEpisode=episodeSelect.value;
 titleSelect.innerHTML='<option value="">Selecciona un título</option>'+state.titles.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+'</option>').join('');
 titleSelect.value=state.titles.some(t=>String(t.id)===String(oldTitle))?oldTitle:'';
 const titleId=titleSelect.value;
 const seasons=state.seasons.filter(s=>String(s.series_id)===String(titleId));
 seasonSelect.innerHTML='<option value="">Selecciona temporada</option>'+seasons.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name||'Temporada '+s.season_number)+'</option>').join('');
 seasonSelect.value=seasons.some(s=>String(s.id)===String(oldSeason))?oldSeason:(seasons[0]?String(seasons[0].id):'');
 const seasonId=seasonSelect.value;
 const episodes=state.episodes.filter(ep=>String(ep.series_id)===String(titleId)&&(!seasonId||String(ep.season_id)===String(seasonId)));
 episodeSelect.innerHTML='<option value="">Selecciona episodio</option>'+episodes.map(ep=>'<option value="'+esc(ep.id)+'">E'+ep.episode_number+' · '+esc(ep.title||'Episodio '+ep.episode_number)+'</option>').join('');
 episodeSelect.value=episodes.some(ep=>String(ep.id)===String(oldEpisode))?oldEpisode:(episodes[0]?String(episodes[0].id):'');
}
$('adminQuickTitle')?.addEventListener('change',()=>{if($('adminQuickSeason'))$('adminQuickSeason').value='';if($('adminQuickEpisode'))$('adminQuickEpisode').value='';syncAdminQuickSelectors();});
$('adminQuickSeason')?.addEventListener('change',()=>{if($('adminQuickEpisode'))$('adminQuickEpisode').value='';syncAdminQuickSelectors();});
function quickSelectedTitle(){const id=$('adminQuickTitle')?.value;return state.titles.find(t=>String(t.id)===String(id));}
function quickSelectedSeason(){const id=$('adminQuickSeason')?.value;return state.seasons.find(s=>String(s.id)===String(id));}
function quickSelectedEpisode(){const id=$('adminQuickEpisode')?.value;return state.episodes.find(ep=>String(ep.id)===String(id));}
function requireQuickTitle(){const t=quickSelectedTitle();if(!t)alert('Selecciona primero un título en el panel.');return t;}
function requireQuickEpisode(){const ep=quickSelectedEpisode();if(!ep)alert('Selecciona primero un episodio en el panel.');return ep;}
function setAdminTab(tab){
 const isProvider=Object.prototype.hasOwnProperty.call(PROVIDER_TAB_BLOCKS,tab);
 document.querySelector('[data-admin-tab="'+(isProvider?'providers':tab)+'"]')?.click();
 if(isProvider&&PROVIDER_TAB_BLOCKS[tab])document.getElementById(PROVIDER_TAB_BLOCKS[tab])?.scrollIntoView({behavior:'smooth',block:'start'});
}
async function openQuickTitle(t){await openDetails(t.id);}
async function editQuickEpisode(field){
 const ep=requireQuickEpisode();if(!ep)return;
 const t=state.titles.find(x=>String(x.id)===String(ep.series_id));if(!t)return;
 await openQuickTitle(t);state.selectedSeason=ep.season_id;modal('detailModal',false);editEpisode(ep);
 if(field)$(field)?.focus();
}
async function runAdminAction(action){
 if(!adminOnly())return;
 const t=quickSelectedTitle(),season=quickSelectedSeason(),ep=quickSelectedEpisode();
 try{
  switch(action){
   case 'create-anime':newTitle('series');$('contentCategory').value='anime';break;
   case 'create-series':newTitle('series');$('contentCategory').value='series';break;
   case 'add-movie':newTitle('movie');break;
   case 'edit-title':if(t)editTitle(t);else requireQuickTitle();break;
   case 'delete-title':if(t)await deleteTitle(t);else requireQuickTitle();break;
   case 'create-season':if(t){await openQuickTitle(t);modal('detailModal',false);$('addSeason').click();}else requireQuickTitle();break;
   case 'edit-season':if(t&&season){await openQuickTitle(t);state.selectedSeason=season.id;modal('detailModal',false);editCurrentSeason();}else alert('Selecciona un título y una temporada.');break;
   case 'delete-season':if(t&&season){await openQuickTitle(t);state.selectedSeason=season.id;modal('detailModal',false);await deleteCurrentSeason();}else alert('Selecciona un título y una temporada.');break;
   case 'create-episode':if(t){await openQuickTitle(t);modal('detailModal',false);$('addEpisode').click();if(season){$('episodeSeasonSelect').value=season.id;$('episodeNumber').value=episodesForSeason(season.id).length+1;}}else requireQuickTitle();break;
   case 'edit-episode':await editQuickEpisode();break;
   case 'delete-episode':if(ep){const owner=state.titles.find(x=>String(x.id)===String(ep.series_id));if(owner){await openQuickTitle(owner);modal('detailModal',false);}await deleteEpisode(ep);}else requireQuickEpisode();break;
   case 'source-episode':await editQuickEpisode('episodeUrl');break;
   case 'subtitle-episode':await editQuickEpisode('episodeSubtitleFile');break;
   case 'subtitle-language':await editQuickEpisode('episodeSubtitleLanguage');break;
   case 'duration-episode':await editQuickEpisode('episodeDuration');break;
   case 'edit-poster':if(t){editTitle(t);$('contentPoster').focus();}else requireQuickTitle();break;
   case 'edit-description':if(t){editTitle(t);$('contentDescription').focus();}else requireQuickTitle();break;
   case 'edit-genres':if(t){editTitle(t);$('contentGenres').focus();}else requireQuickTitle();break;
   case 'edit-rating':if(t){editTitle(t);$('contentRating').focus();}else requireQuickTitle();break;
   case 'preview-episode':if(ep)playEpisode(ep);else requireQuickEpisode();break;
   case 'discover-anime':setAdminTab('discovery');$('metadataSearch')?.focus();break;
   case 'search-manga':{setAdminTab('discovery');$('metadataSearch')?.focus();msg('metadataStatus','Escribe el título del manga y pulsa «Buscar manga».');break;}
   case 'trending':setAdminTab('discovery');document.querySelector('[data-metadata-browse="trending"]')?.click();break;
   case 'seasonal':setAdminTab('discovery');document.querySelector('[data-metadata-browse="seasonal"]')?.click();break;
   case 'top-rated':setAdminTab('discovery');document.querySelector('[data-metadata-browse="top"]')?.click();break;
   case 'manage-sources':setAdminTab('cloud');break;
      case 'refresh-library':await loadData();render();renderAdmin();alert('Biblioteca actualizada.');break;
   case 'export-backup':{
    const data={exportedAt:new Date().toISOString(),titles:state.titles,seasons:state.seasons,episodes:state.episodes};
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='mi-anime-backup-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);break;
   }
   case 'export-diagnostics':$('exportDiagnostics').click();break;
   case 'clear-diagnostics':$('clearDiagnostics').click();break;
   case 'check-connection':{
    const {count,error}=await supabase.from('series').select('id',{count:'exact',head:true});
    alert(error?'No se pudo conectar con Supabase: '+error.message:'Conexión correcta. Títulos registrados: '+count);break;
   }
   
   case 'clear-offline':if(confirm('¿Borrar la copia local del catálogo guardada en este dispositivo?')){localStorage.removeItem(OFFLINE_KEY);alert('Caché local eliminada.');}break;
   case 'reload-app':if(confirm('¿Recargar Mi Anime ahora?'))location.reload();break;
  }
 }catch(error){alert('No se pudo completar la acción: '+(error?.message||error));}
}
document.querySelectorAll('[data-admin-action]').forEach(button=>button.addEventListener('click',()=>runAdminAction(button.dataset.adminAction)));
function renderDiagnosticsPanel(){
 const snapshot=window.MiAnimeDiagnostics();
 $('diagnosticsSummary').textContent=JSON.stringify({context:snapshot.context,eventCount:snapshot.eventCount,retainedEvents:120},null,2);
 const rows=snapshot.events.slice().reverse().map(event=>{
  const row=document.createElement('div');row.className='admin-row';
  const details=document.createElement('span');
  const heading=document.createElement('b');heading.textContent=event.type+' · '+event.level.toUpperCase();
  const meta=document.createElement('small');meta.textContent=event.at+' · '+JSON.stringify(event.detail);
  details.append(heading,meta);row.append(details);return row;
 });
 $('diagnosticsEvents').replaceChildren(...rows);
}
$('refreshDiagnostics').onclick=renderDiagnosticsPanel;
$('exportDiagnostics').onclick=()=>{const report=window.MiAnimeDiagnostics();const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='mi-anime-diagnostico-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);diagnostics.record('diagnostics.exported');};
$('clearDiagnostics').onclick=()=>{if(!confirm('¿Limpiar el registro técnico de este dispositivo?'))return;diagnostics.clear();renderDiagnosticsPanel();};

function editTitle(t){$('contentId').value=t.id;$('contentType').value=t.type;$('contentCategory').value=t.media_category||(t.type==='movie'?'movie':'anime');$('contentCategory').disabled=t.type==='movie';$('contentName').value=t.name;$('contentDescription').value=t.description;$('contentPoster').value=t.posterStoragePath?'':t.poster;$('contentPosterPath').value=t.posterStoragePath||'';$('contentPosterFile').value='';$('contentGenres').value=t.genres||'';$('contentRating').value=t.rating||'';$('contentVideo').value=t.url||'';$('contentFormTitle').textContent='Editar contenido';modal('adminModal',false);modal('detailModal',false);modal('contentFormModal');}
$('adminAddSeries').onclick=()=>newTitle('series');$('adminAddMovie').onclick=()=>newTitle('movie');
$('contentType').addEventListener('change',()=>{const movie=$('contentType').value==='movie';$('contentCategory').disabled=movie;if(movie)$('contentCategory').value='movie';else if($('contentCategory').value==='movie')$('contentCategory').value='anime';});
function newTitle(type){$('contentForm').reset();$('contentId').value='';$('contentPosterPath').value='';$('contentType').value=type;$('contentCategory').value=type==='movie'?'movie':'anime';$('contentCategory').disabled=type==='movie';$('contentFormTitle').textContent=type==='movie'?'Añadir película':'Crear serie';modal('adminModal',false);modal('contentFormModal');}
$('contentForm').onsubmit=async e=>{e.preventDefault();if(!adminOnly())return;const btn=$('saveContent');btn.disabled=true;try{const url=$('contentVideo').value.trim();let posterValue=$('contentPoster').value.trim()||$('contentPosterPath').value.trim();const imageFile=$('contentPosterFile').files[0];if(imageFile){if(!imageFile.type.startsWith('image/'))throw new Error('Selecciona un archivo de imagen.');if(imageFile.size>8*1024*1024)throw new Error('La portada no puede superar 8 MB.');msg('contentUploadStatus','Subiendo portada…');const ext=(imageFile.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';const path='posters/'+crypto.randomUUID()+'.'+ext;const {error:posterError}=await supabase.storage.from('mi-anime').upload(path,imageFile,{cacheControl:'3600',upsert:false,contentType:imageFile.type});if(posterError)throw posterError;posterValue=path;}const row={type:$('contentType').value,media_category:$('contentCategory').value,name:$('contentName').value.trim(),titulo:$('contentName').value.trim(),description:$('contentDescription').value.trim(),poster:posterValue,genres:$('contentGenres').value.trim(),rating:Number($('contentRating').value)||0,url};let res;if($('contentId').value)res=await supabase.from('series').update(row).eq('id',$('contentId').value);else res=await supabase.from('series').insert(row);if(res.error)throw res.error;modal('contentFormModal',false);await loadData();}catch(err){alert('No se pudo guardar: '+err.message);msg('contentUploadStatus',err.message);}finally{btn.disabled=false;}};
async function deleteTitle(t){if(!confirm('Se eliminará el título y sus temporadas/episodios. ¿Continuar?'))return;for(const table of ['anime_episodes','anime_seasons']){const {error}=await supabase.from(table).delete().eq('series_id',String(t.id));if(error){alert(error.message);return;}}const {error}=await supabase.from('series').delete().eq('id',t.id);if(error)alert(error.message);else await loadData();}
function restorePlayerRoute(){
 if(!isWatchRoute())return;
 if(!history.state?.miAnimePlayer)history.replaceState({...history.state,miAnimePlayer:true,miAnimeDirectEntry:true},'',location.href);
 else if(history.state.miAnimeDirectEntry!==true&&history.state.miAnimeDirectEntry!==false)history.replaceState({...history.state,miAnimeDirectEntry:true},'',location.href);
 const parts=location.pathname.split('/').filter(Boolean);
 if(parts[1]==='movie'){
  const title=titleById(decodeURIComponent(parts[2]||''));
  if(title?.url&&String(state.activeEpisode?.id)!==String(title.id))playTitle(title);
  else if(!title)msg('playerNotice','No se encontró esta película en el catálogo.');
  return;
 }
 const ep=state.episodes.find(item=>String(item.id)===decodeURIComponent(parts[1]||''));
 if(ep&&String(state.activeEpisode?.id)!==String(ep.id))playEpisode(ep);
 else if(!ep)msg('playerNotice','No se encontró este episodio. Vuelve al catálogo e inténtalo de nuevo.');
}
let bootPromise=null,bootPromiseUserId=null;
async function boot(user){
 const requestedUserId=user?.id||'guest';
 if(bootPromise&&bootPromiseUserId===requestedUserId)return bootPromise;
 if(bootPromise)await bootPromise.catch(()=>{});
 const task=(async()=>{
  const appVisible=!$('appView').classList.contains('hidden');
  const sameActiveUser=!!user&&state.user?.id===user.id&&appVisible&&state.dataLoaded===true;
  const sameActiveGuest=!user&&state.guest&&appVisible&&state.dataLoaded===true;
  applyUser(user);
  if(sameActiveUser||sameActiveGuest)return;
  if(!user&&!state.guest)state.guest=true;
  $('appView').classList.remove('hidden');
  try{
   await loadData();
   state.dataLoaded=true;
   msg('offlineStatus','');
   restoreAppRoute();
   restorePlayerRoute();
  }catch(err){
   diagnostics.record('data.load-error',{message:err.message,userId:user?.id||null},'error');
   console.error('No se pudo sincronizar el catálogo:',err);
   const recovered=restoreOfflineCatalog();
   $('appView').classList.remove('hidden');
   msg('offlineStatus',recovered
    ?'No se pudo actualizar el catálogo. Se muestra la última copia guardada en este dispositivo. Comprueba tu conexión e inténtalo de nuevo.'
    :'No se pudo cargar el catálogo: '+(err?.message||'Error desconocido')+'. Vuelve a intentarlo en unos momentos.');
  }
 })();
 bootPromise=task;
 bootPromiseUserId=requestedUserId;
 try{return await task;}
 finally{if(bootPromise===task){bootPromise=null;bootPromiseUserId=null;}}
}
supabase.auth.onAuthStateChange((event,session)=>{setTimeout(()=>{
 // Supabase puede emitir INITIAL_SESSION sin sesión mientras termina de restaurar
 // el almacenamiento. Si el usuario ya inició sesión, ese evento antiguo no
 // debe sobrescribir una sesión válida.
 if(!session&&event!=='SIGNED_OUT'&&state.user){diagnostics.record('auth.ignored-empty-session',{event,userId:state.user.id},'warning');return;}
 if(!session&&event!=='SIGNED_OUT'&&event!=='INITIAL_SESSION'){diagnostics.record('auth.ignored-null-session',{event},'warning');return;}
 void boot(session?.user||null).catch(error=>{diagnostics.record('auth.session-boot-error',{message:error?.message||'error',event},'error');msg('offlineStatus','No se pudo restaurar el acceso administrativo. El catálogo seguirá disponible.');});
 },0);});
// La interfaz se declara lista antes de esperar a Supabase o al catálogo remoto.
state.guest=true;
applyUser(null);
$('appView').classList.remove('hidden');
const hasOfflineCatalog=restoreOfflineCatalog();
if(!hasOfflineCatalog)render();
window.__MIANIME_APP_READY__=true;
window.dispatchEvent(new Event('mianime:app-ready'));
initCatalogDiscovery({supabase,canImport:()=>!!state.admin&&!state.guest,onImported:loadData});
void (async()=>{
 try{
  const sessionResult=await Promise.race([
   supabase.auth.getSession(),
   new Promise((_,reject)=>setTimeout(()=>reject(new Error('Supabase tardó demasiado en restaurar la sesión.')),6500))
  ]);
  const session=sessionResult?.data?.session||null;
  if(session)await boot(session.user);else await boot(null);
 }catch(error){
  state.guest=true;applyUser(null);
  diagnostics.record('auth.session-read-error',{message:error?.message||'error'},'warning');
  try{await boot(null);}catch(bootError){diagnostics.record('auth.guest-boot-error',{message:bootError?.message||'error'},'error');}
 }
})();
window.addEventListener('mi-anime:open-imported-title',event=>{
 const id=event.detail?.id;
 if(id&&state.titles.some(title=>String(title.id)===String(id)))openDetails(id);
});
window.addEventListener('mi-anime:imported-episode',async event=>{
 const id=event.detail?.id;
 if(!id||!state.titles.some(title=>String(title.id)===String(id)))return;
 try{
  const [seasonsRes,episodesRes]=await Promise.all([
   supabase.from('anime_seasons').select('*').eq('series_id',id).order('season_number'),
   supabase.from('anime_episodes').select('*').eq('series_id',id).order('episode_number')
  ]);
  if(seasonsRes.error||episodesRes.error)throw seasonsRes.error||episodesRes.error;
  state.seasons=state.seasons.filter(s=>String(s.series_id)!==String(id)).concat(seasonsRes.data||[]);
  state.episodes=state.episodes.filter(e=>String(e.series_id)!==String(id)).concat(episodesRes.data||[]);
  renderEpisodes();
  render();
 }catch(error){
  console.warn('No se pudo actualizar el episodio recién importado:',error.message);
 }
});
window.addEventListener('mi-anime:play-provider-source',event=>{
 const detail=event.detail||{};if(!detail.url)return;
 startPlayer({id:'provider-'+Date.now(),title:detail.title||'Fuente externa',source_url:detail.url,duration_seconds:0},[]);
 if(Object.keys(detail.headers||{}).length)msg('playerNotice','Esta fuente requiere cabeceras externas; si no reproduce, necesitará el proxy seguro del proveedor.');
});
// La señal de inicio ya se emitió antes de las operaciones remotas.
// Re-render once Rust/WASM is ready so the same Rust query normalization is used by the UI.
rustEngineReady.then(engine=>{if(engine)render();});
