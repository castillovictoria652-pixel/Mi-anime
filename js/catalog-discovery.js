const CATALOG_ENDPOINT='/api/catalog';

const ANILIST_FIELDS=`
 id
 idMal
 type
 format
 season
 seasonYear
 episodes
 averageScore
 genres
 description(asHtml:false)
 coverImage { large }
 bannerImage
 title { romaji english native }
`;

async function fetchJson(url,options={},timeoutMs=12000){
 const controller=new AbortController(),externalSignal=options.signal;
 const abortFromCaller=()=>controller.abort();
 if(externalSignal?.aborted)controller.abort();else externalSignal?.addEventListener('abort',abortFromCaller,{once:true});
 const timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const response=await fetch(url,{...options,signal:controller.signal,headers:{accept:'application/json',...(options.headers||{})}});
  if(!response.ok)throw new Error('HTTP '+response.status);
  return await response.json();
 }finally{clearTimeout(timer);externalSignal?.removeEventListener('abort',abortFromCaller);}
}

async function anilist(query,variables={},signal){
 const response=await fetch(CATALOG_ENDPOINT+'?source=anilist&mode=search&q='+encodeURIComponent(variables.search||'')+'&type=ANIME',{signal,headers:{accept:'application/json'}});if(!response.ok)throw new Error('HTTP '+response.status);return response.json();
}

function normalizeAniList(media){
 return {
  source:'AniList',
  sourceId:media.id,
  malId:media.idMal||null,
  name:media.title?.english||media.title?.romaji||media.title?.native||'Sin título',
  description:String(media.description||'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim(),
  poster:media.coverImage?.large||'',
  genres:Array.isArray(media.genres)?media.genres:[],
  rating:Number(media.averageScore||0)/10,
  episodes:media.episodes||null,
  year:media.seasonYear||null,
  format:media.format||media.type||'ANIME'
 };
}

function normalizeMal(item){
 return {
  source:'MyAnimeList',
  sourceId:item.mal_id,
  malId:item.mal_id,
  name:item.title_english||item.title||'Sin título',
  description:item.synopsis||'',
  poster:item.images?.jpg?.large_image_url||item.images?.jpg?.image_url||'',
  genres:(item.genres||[]).map(g=>g.name),
  rating:Number(item.score||0),
  episodes:item.episodes||null,
  year:item.year||item.aired?.prop?.from?.year||null,
  format:item.type||'ANIME'
 };
}

function makeAniListQuery(kind){
 if(kind==='trending')return `query { Page(page:1,perPage:18) { media(sort:TRENDING_DESC,type:ANIME,isAdult:false) { ${ANILIST_FIELDS} } } }`;
 if(kind==='top')return `query { Page(page:1,perPage:18) { media(sort:SCORE_DESC,type:ANIME,isAdult:false) { ${ANILIST_FIELDS} } } }`;
 const now=new Date();
 const month=now.getUTCMonth()+1;
 const season=month<=3?'WINTER':month<=6?'SPRING':month<=9?'SUMMER':'FALL';
 return `query($season:MediaSeason!,$year:Int!){ Page(page:1,perPage:18){ media(season:$season,seasonYear:$year,type:ANIME,sort:POPULARITY_DESC,isAdult:false){ ${ANILIST_FIELDS} } } }`;
}

export function initCatalogDiscovery({supabase,canImport=()=>false,onImported=()=>{}}={}){
 const searchInput=document.getElementById('metadataSearch');
 const searchButton=document.getElementById('metadataSearchButton');
 const results=document.getElementById('metadataResults');
 const status=document.getElementById('metadataStatus');
 if(!searchInput||!searchButton||!results||!status)return;
 let currentItems=[];
 let activeRequestController=null;

 const setStatus=(message,isError=false)=>{status.textContent=message;status.classList.toggle('error',!!isError);};
 const render=items=>{
  currentItems=items;
  results.replaceChildren();
  if(!items.length){setStatus('No se encontraron resultados.');return;}
  const fragment=document.createDocumentFragment();
  items.forEach((item,index)=>{
   const card=document.createElement('article');card.className='metadata-card';
   const image=document.createElement('img');image.loading='lazy';image.alt='';image.src=item.poster||'https://placehold.co/180x260/151515/eeeeee?text=Anime';
   const body=document.createElement('div');body.className='metadata-card-body';
   const heading=document.createElement('h4');heading.textContent=item.name;
   if(item.animelatam||item.isAnimeLatamOnly){
    const badge=document.createElement('span');badge.className='animelatam-inline-badge';badge.textContent='AnimeLatam · Español latino';heading.append(' ',badge);
   }
   const meta=document.createElement('p');meta.className='muted';meta.textContent=[item.year,item.format,item.episodes?item.episodes+' episodios':'',item.source].filter(Boolean).join(' · ');
   const score=document.createElement('p');score.className='metadata-score';score.textContent='Puntuación: '+(Number(item.rating)||0).toFixed(1)+'/10';
   const desc=document.createElement('p');desc.className='metadata-description';desc.textContent=item.description||'Sin sinopsis disponible.';
   const genres=document.createElement('p');genres.className='muted';genres.textContent=(item.genres||[]).join(' · ');
   const add=document.createElement('button');add.type='button';add.className='primary';add.textContent=item.catalogType==='MANGA'?'MangaDex · Ficha de manga':(item.animelatam||item.isAnimeLatamOnly?'Importar desde AnimeLatam':'Importar');
   if(item.catalogType==='MANGA'){add.disabled=true;add.title='Los mangas se consultan desde MangaDex; no se importan a la tabla de series.';}else add.addEventListener('click',()=>importItem(index,add));
   body.append(heading,meta,score,desc,genres,add);card.append(image,body);fragment.append(card);
  });
  results.append(fragment);
  setStatus(items.length+' resultados encontrados.');
 };

 async function searchAniList(term,signal){
  const query=`query($search:String!){ Page(page:1,perPage:18){ media(search:$search,type:ANIME,sort:SEARCH_MATCH,isAdult:false){ ${ANILIST_FIELDS} } } }`;
  const data=await anilist(query,{search:term},signal);
  return (data?.data?.Page?.media||[]).map(normalizeAniList);
 }
 async function searchMal(term,signal){
  const response=await fetch(CATALOG_ENDPOINT+'?source=mal&mode=search&q='+encodeURIComponent(term),{signal,headers:{accept:'application/json'}});if(!response.ok)throw new Error('HTTP '+response.status);const data=await response.json();
  return (data?.data||[]).map(normalizeMal);
 }
 function normalizeAnimeLatam(item){
  return {source:'AnimeLatam · Español latino',sourceId:item.id||item.sourceId||'',name:item.name||item.title||'Sin título',description:item.description||item.overview||'',poster:item.poster||item.background||'',genres:Array.isArray(item.genres)?item.genres:[],rating:0,episodes:item.episodes||null,year:item.releaseInfo||item.year||null,format:'ANIME',catalogType:'ANIME'};
 }
 async function searchAnimeLatam(term,signal){
  const response=await fetch(CATALOG_ENDPOINT+'?source=animelatam&mode=search&q='+encodeURIComponent(term),{signal,headers:{accept:'application/json'}});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const payload=await response.json();
  return (payload?.data||[]).map(normalizeAnimeLatam);
 }
 async function runSearch(term){
  const clean=String(term||'').trim();
  if(!clean){setStatus('Escribe el nombre de un anime.',true);return;}
  activeRequestController?.abort();
  const controller=new AbortController();
  activeRequestController=controller;
  searchButton.disabled=true;setStatus('Buscando en AniList y comprobando disponibilidad en AnimeLatam…');results.replaceChildren();
  try{
   const [aniResult,latamResult]=await Promise.allSettled([
    searchAniList(clean,controller.signal),
    searchAnimeLatam(clean,controller.signal)
   ]);
   if(controller.signal.aborted)return;
   const ani=aniResult.status==='fulfilled'?aniResult.value:[];
   const latam=latamResult.status==='fulfilled'?latamResult.value:[];
   const normalizeTitle=value=>String(value||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
   const matchTitle=(left,right)=>{
    const a=normalizeTitle(left),b=normalizeTitle(right);
    if(!a||!b)return false;
    if(a===b||a.startsWith(b+' ')||b.startsWith(a+' '))return true;
    const aa=new Set(a.split(' ').filter(token=>token.length>2));
    const bb=new Set(b.split(' ').filter(token=>token.length>2));
    const overlap=[...aa].filter(token=>bb.has(token)).length;
    return overlap>=2&&overlap/Math.min(aa.size,bb.size)>=0.8&&overlap/Math.max(aa.size,bb.size)>=0.65;
   };
   const matchedLatam=new Set();
   const combined=ani.map(item=>{
    const names=[item.name,item.title?.english,item.title?.romaji,item.title?.native].filter(Boolean);
    const match=latam.find(candidate=>names.some(name=>matchTitle(name,candidate.name)));
    if(match)matchedLatam.add(match.sourceId);
    return match?{...item,animelatam:match}:item;
   });
   // Si AnimeLatam tiene una variante o título que AniList no devolvió,
   // también se muestra como resultado independiente para no ocultarlo.
   latam.filter(item=>!matchedLatam.has(item.sourceId)).forEach(item=>{
    combined.push({...item,source:'AnimeLatam · Español latino',isAnimeLatamOnly:true});
   });
   render(combined);
   if(!combined.length){
    const errors=[aniResult.status==='rejected'?'AniList: '+aniResult.reason?.message:'',latamResult.status==='rejected'?'AnimeLatam: '+latamResult.reason?.message:''].filter(Boolean);
    setStatus(errors.length?'No se pudo completar la búsqueda. '+errors.join(' · '):'No se encontraron títulos en AniList ni AnimeLatam.',!!errors.length);
   }else{
    const matched=combined.filter(item=>item.animelatam||item.isAnimeLatamOnly).length;
    if(latamResult.status==='rejected'){
     setStatus(combined.length+' resultados de AniList. AnimeLatam no respondió: '+(latamResult.reason?.message||'error de conexión')+'.',true);
    }else{
     setStatus(combined.length+' resultados. '+matched+' disponibles en AnimeLatam · español latino.');
    }
   }
  }catch(error){
   if(!controller.signal.aborted)setStatus('No se pudo completar la búsqueda: '+error.message,true);
  }finally{if(activeRequestController===controller){activeRequestController=null;searchButton.disabled=false;}}
 }
 async function browse(kind){
  activeRequestController?.abort();
  const controller=new AbortController();
  activeRequestController=controller;
  searchButton.disabled=true;setStatus('Consultando catálogo AniList…');results.replaceChildren();
  try{
   const query=makeAniListQuery(kind);
   const variables=kind==='seasonal'?{season:(()=>{const m=new Date().getUTCMonth()+1;return m<=3?'WINTER':m<=6?'SPRING':m<=9?'SUMMER':'FALL';})(),year:new Date().getUTCFullYear()}:{};
   const response=await fetch(CATALOG_ENDPOINT+'?source=anilist&mode='+encodeURIComponent(kind)+'&type=ANIME',{signal:controller.signal,headers:{accept:'application/json'}});if(!response.ok)throw new Error('HTTP '+response.status);const data=await response.json();
   if(controller.signal.aborted)return;
   render((data?.data?.Page?.media||[]).map(normalizeAniList));
  }catch(error){if(!controller.signal.aborted)setStatus('No se pudo consultar AniList: '+error.message,true);}
  finally{if(activeRequestController===controller){activeRequestController=null;searchButton.disabled=false;}}
 }
 async function importItem(index,button){
  const item=currentItems[index];if(!item)return;
  if(item.catalogType==='MANGA'){setStatus('Los mangas no se importan como episodios de anime.',true);return;}
  button.disabled=true;
  setStatus('Preparando importación de '+item.name+'…');
  const importTitle=item.animelatam?.name||item.name;
  window.dispatchEvent(new CustomEvent('mi-anime:import-title',{detail:{title:importTitle,anilistId:item.source==='AniList'?String(item.sourceId):''}}));
  document.getElementById('providerResults')?.scrollIntoView({behavior:'smooth',block:'start'});
  button.disabled=false;
 }

 searchButton.addEventListener('click',()=>runSearch(searchInput.value));
 const mangaButton=document.getElementById('metadataMangaSearchButton');
 mangaButton?.addEventListener('click',()=>runMangaSearch(searchInput.value));
 searchInput.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();runSearch(searchInput.value);}});

 async function runMangaSearch(term){const clean=String(term||'').trim();if(clean.length<2){setStatus('Escribe al menos dos caracteres para buscar manga.',true);return;}activeRequestController?.abort();const controller=new AbortController();activeRequestController=controller;searchButton.disabled=true;if(mangaButton)mangaButton.disabled=true;setStatus('Buscando mangas con capítulos traducidos al español latino (es-la) en MangaDex…');results.replaceChildren();try{const response=await fetch(CATALOG_ENDPOINT+'?source=mangadex&mode=search&q='+encodeURIComponent(clean),{signal:controller.signal,headers:{accept:'application/json'}});if(!response.ok)throw new Error('HTTP '+response.status);const payload=await response.json();const items=(payload.data||[]).map(entry=>{const attrs=entry.attributes||{},cover=(entry.relationships||[]).find(rel=>rel.type==='cover_art')?.attributes?.fileName;const title=attrs.title?.en||Object.values(attrs.title||{})[0]||'Sin título';return {source:'MangaDex',sourceId:entry.id,name:title,description:attrs.description?.en||'',poster:cover?'https://uploads.mangadex.org/covers/'+entry.id+'/'+cover+'.256.jpg':'',genres:(attrs.tags||[]).map(tag=>tag.attributes?.name?.en).filter(Boolean),rating:0,episodes:null,year:attrs.year||null,format:'MANGA',catalogType:'MANGA'};});render(items);setStatus(items.length+' mangas con traducción es-la encontrados en MangaDex.');}catch(error){if(!controller.signal.aborted)setStatus('No se pudo consultar MangaDex: '+error.message,true);}finally{if(activeRequestController===controller){activeRequestController=null;searchButton.disabled=false;if(mangaButton)mangaButton.disabled=false;}}}
 document.querySelectorAll('[data-metadata-browse]').forEach(button=>button.addEventListener('click',()=>browse(button.dataset.metadataBrowse)));

 initProviderDiscovery({supabase,canImport,onImported});
}


function initProviderDiscovery({supabase,canImport=()=>false,onImported=()=>{}}={}){
 const sourceSelect=document.getElementById('providerSource'),searchInput=document.getElementById('providerSearchInput')||document.getElementById('metadataSearch'),searchButton=document.getElementById('providerSearchButton'),results=document.getElementById('providerResults'),status=document.getElementById('providerStatus');
 if(!sourceSelect||!searchInput||!searchButton||!results||!status)return;
 let controller=null,pendingImport=null;
 const providerIds=['animes','allmanga','animeparadise','anikoto','megaplay','gogoanime'];
 const preferenceKey='mi-anime-provider-preference-v2';
 try{const saved=localStorage.getItem(preferenceKey);if(saved&&[...sourceSelect.options].some(option=>option.value===saved))sourceSelect.value=saved;}catch(_){}
 sourceSelect.addEventListener('change',()=>{try{localStorage.setItem(preferenceKey,sourceSelect.value);}catch(_){}});

 const set=(message,error=false)=>{status.textContent=message;status.classList.toggle('error',!!error);};
 const pendingImportsState={timer:null,loading:false};
 const pendingStatusLabel=status=>({queued:'En cola',running:'Importando',completed:'Completada',partial:'Pendiente de faltantes',failed:'Interrumpida',cancelled:'Cancelada'})[String(status||'').toLowerCase()]||String(status||'Pendiente');
 const pendingProgress=job=>{const total=Math.max(0,Number(job?.total||0)),cursor=Math.max(0,Number(job?.cursor||0));return total?Math.min(100,Math.round(cursor/total*100)):0;};
 const pendingEpisodeText=job=>{const total=Number(job?.total||0),cursor=Number(job?.cursor||0),status=String(job?.status||'').toLowerCase();if(!total)return status==='running'?'Preparando episodios…':'Esperando episodios…';if(status==='running')return `Importando episodios ${Math.min(cursor+1,total)}–${Math.min(cursor+10,total)} de ${total}`;if(status==='queued')return `En cola · continúa desde ${Math.min(cursor+1,total)} de ${total}`;return `${Math.min(cursor,total)} de ${total} episodios`;} ;
 const loadPendingImports=async()=>{
  const session=(await supabase.auth.getSession())?.data?.session;
  const host=document.getElementById('miAnimePendingImports');
  if(!session?.access_token||!host||pendingImportsState.loading)return;
  pendingImportsState.loading=true;
  try{
   const origin=String(window.MI_ANIME_API_ORIGIN||window.location.origin).replace(/\/$/,'');
   const response=await fetch(origin+'/api/anime/import-jobs',{headers:{accept:'application/json',Authorization:'Bearer '+session.access_token},cache:'no-store'});
   const payload=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(payload.error||'HTTP '+response.status);
   const jobs=Array.isArray(payload.data)?payload.data:[];
   host.replaceChildren();
   if(!jobs.length){const empty=document.createElement('p');empty.className='muted';empty.textContent='No hay importaciones pendientes ni recientes.';host.append(empty);return;}
   jobs.slice(0,20).forEach(job=>{
    const card=document.createElement('article');card.className='pending-import-card';
    const top=document.createElement('div');top.className='pending-import-top';
    const title=document.createElement('strong');title.textContent=job.title||'Importación sin título';
    const badge=document.createElement('span');badge.className='pending-import-badge '+String(job.status||'').toLowerCase();badge.textContent=pendingStatusLabel(job.status);top.append(title,badge);
    const meta=document.createElement('p');meta.className='muted';meta.textContent=[job.provider,job.season_number?'Temporada '+job.season_number:'',pendingEpisodeText(job)].filter(Boolean).join(' · ');
    const progress=document.createElement('div');progress.className='pending-import-progress';const fill=document.createElement('span');fill.style.width=pendingProgress(job)+'%';progress.append(fill);
    const detail=document.createElement('p');detail.className='muted';detail.textContent=(job.imported||0)+' nuevos · '+(job.updated||0)+' actualizados'+(job.skipped?' · '+job.skipped+' omitidos':'')+(job.last_error?' · Último error: '+job.last_error:'');
    const actions=document.createElement('div');actions.className='pending-import-actions';
    if(['partial','failed','cancelled'].includes(String(job.status||'').toLowerCase())){
     const resume=document.createElement('button');resume.type='button';resume.className='primary';resume.textContent='Continuar desde capítulo '+(Number(job.cursor||0)+1);actions.append(resume);
     resume.addEventListener('click',async()=>{
      resume.disabled=true;resume.textContent='Reanudando…';
      try{
       const current=(await supabase.auth.getSession())?.data?.session;
       const response=await fetch(origin+'/api/anime/import-job/resume',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(current?.access_token||'')},body:JSON.stringify({jobId:job.id})});
       const payload=await response.json().catch(()=>({}));
       if(!response.ok)throw new Error(payload.error||'HTTP '+response.status);
       set(job.title+': reanudación puesta en cola desde el capítulo '+(Number(job.cursor||0)+1)+'.');
       await loadPendingImports();
      }catch(error){set('No se pudo reanudar '+job.title+': '+(error?.message||error),true);resume.disabled=false;resume.textContent='Reintentar desde capítulo '+(Number(job.cursor||0)+1);}
     });
    }else if(job.status==='running'||job.status==='queued'){
     const note=document.createElement('span');note.className='muted';note.textContent='Continúa aunque cierres el panel.';actions.append(note);
    }else if(job.status==='completed'){
     const note=document.createElement('span');note.className='muted';note.textContent='Importación terminada correctamente.';actions.append(note);
    }
    card.append(top,meta,progress,detail,actions);host.append(card);
   });
  }catch(error){host.replaceChildren();const message=document.createElement('p');message.className='notice error';message.textContent='No se pudieron cargar las importaciones: '+(error?.message||'error desconocido');host.append(message);}
  finally{pendingImportsState.loading=false;}
 };
 const ensurePendingImportsPanel=()=>{
  const section=document.getElementById('adminAnimeLatam');
  if(!section||document.getElementById('miAnimePendingImports'))return;
  const wrapper=document.createElement('section');wrapper.className='pending-imports-panel';
  wrapper.innerHTML='<div class="pending-imports-head"><div><span class="eyebrow">COLA DE IMPORTACIÓN</span><h3>Importaciones pendientes</h3><p class="muted">Las importaciones largas, como One Piece, quedan guardadas aquí. Si se interrumpen, Mi Anime conserva el último capítulo procesado y permite continuar desde ahí.</p></div><button id="refreshPendingImports" class="secondary" type="button">Actualizar</button></div><div id="miAnimePendingImports"></div>';
  const discovery=section.querySelector('.provider-discovery');if(discovery)discovery.parentElement.insertBefore(wrapper,discovery);else section.firstElementChild?.append(wrapper);
  document.getElementById('refreshPendingImports')?.addEventListener('click',loadPendingImports);
  loadPendingImports();
  if(!pendingImportsState.timer)pendingImportsState.timer=setInterval(loadPendingImports,10000);
 };
 if(!document.getElementById('miAnimePendingImportsStyle')){
  const style=document.createElement('style');style.id='miAnimePendingImportsStyle';style.textContent=`
   .pending-imports-panel{margin:0 0 22px;padding:18px;border:1px solid rgba(255,255,255,.12);border-radius:16px;background:rgba(8,10,16,.72)}
   .pending-imports-head{display:flex;gap:16px;justify-content:space-between;align-items:flex-start;margin-bottom:14px}
   .pending-imports-head h3{margin:4px 0 6px}.pending-import-card{padding:14px 0;border-top:1px solid rgba(255,255,255,.09)}
   .pending-import-card:first-child{border-top:0}.pending-import-top{display:flex;gap:12px;justify-content:space-between;align-items:center}
   .pending-import-badge{font-size:11px;padding:5px 9px;border-radius:999px;border:1px solid rgba(255,255,255,.14)}
   .pending-import-badge.running,.pending-import-badge.queued{border-color:rgba(120,180,255,.45)}
   .pending-import-badge.partial,.pending-import-badge.failed{border-color:rgba(255,170,90,.5)}
   .pending-import-badge.completed{border-color:rgba(100,220,150,.45)}
   .pending-import-progress{height:7px;margin:10px 0;border-radius:999px;background:rgba(255,255,255,.09);overflow:hidden}
   .pending-import-progress span{display:block;height:100%;border-radius:999px;background:currentColor;opacity:.75}
   .pending-import-actions{display:flex;gap:10px;align-items:center;margin-top:8px}
  `;document.head.append(style);
 }
 ensurePendingImportsPanel();
 document.querySelector('[data-admin-tab="animeLatam"]')?.addEventListener('click',ensurePendingImportsPanel);

 window.addEventListener('mi-anime:import-title',event=>{
  const detail=event.detail||{},title=String(detail.title||'').trim();
  if(!title)return;
  // StreamX starts provider discovery only; the administrator reviews episode results
  // and explicitly presses Importar on the chosen provider card.
  pendingImport=detail.source==='StreamX'?null:{title,anilistId:String(detail.anilistId||'').replace(/^anilist:/i,'').replace(/[^0-9]/g,'')};
  if(canImport()){
   const adminModal=document.getElementById('adminModal');
   if(adminModal&&!adminModal.classList.contains('open'))document.getElementById('adminOpen')?.click();
   document.querySelector('[data-admin-tab="animeLatam"]')?.click();
  }
  searchInput.value=title;
  sourceSelect.value='auto';
  sourceSelect.dispatchEvent(new Event('change'));
  searchButton.click();
 });
 const call=async(path,params)=>{
  const apiOrigin=String(window.MI_ANIME_API_ORIGIN||'https://netflix.castillovictoria652.workers.dev').replace(/\/$/,'');
  const endpoint=new URL('/api/'+path,apiOrigin);endpoint.search=new URLSearchParams(params).toString();
  let response;try{response=await fetch(endpoint.href,{signal:controller?.signal,headers:{accept:'application/json'},mode:'cors',cache:'no-store'});}catch(error){throw new Error('No se pudo conectar con el servidor de Mi Anime ('+endpoint.origin+'). '+String(error?.message||error));}
  const payload=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(payload.error||'HTTP '+response.status);
  return payload.data;
 };
 const normalizeSubtitleText=track=>{
  let text=String(track?.text||'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  const format=String(track?.format||'vtt').toLowerCase();
  if(format==='ass'||format==='ssa')return {text,extension:format,contentType:'text/plain;charset=utf-8'};
  if(/^WEBVTT(?:\s|$)/i.test(text.trimStart()))return {text,extension:'vtt',contentType:'text/vtt;charset=utf-8'};
  if(!/-->/.test(text))throw new Error('La pista de subtítulos no tiene marcas de tiempo válidas.');
  text='WEBVTT\n\n'+text.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{1,3})/g,(_,time,ms)=>time+'.'+String(ms).padEnd(3,'0').slice(0,3));
  return {text,extension:'vtt',contentType:'text/vtt;charset=utf-8'};
 };
 const addButton=(parent,label,action)=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b._miAnimeAction=action;b.addEventListener('click',()=>{try{b._miAnimeActionPromise=Promise.resolve(b._miAnimeAction?.());b._miAnimeActionPromise.catch(error=>console.error('Acción del proveedor:',error));}catch(error){b._miAnimeActionPromise=Promise.reject(error);b._miAnimeActionPromise.catch(()=>{});}});parent.append(b);return b;};
 const normalizeTitle=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const titleMatches=(left,right)=>{
  const a=normalizeTitle(left),b=normalizeTitle(right);
  if(!a||!b)return false;
  if(a===b)return true;
  const aa=new Set(a.split(' ').filter(token=>token.length>1));
  const bb=new Set(b.split(' ').filter(token=>token.length>1));
  if(!aa.size||!bb.size)return false;
  const overlap=[...aa].filter(token=>bb.has(token)).length;
  return overlap/Math.min(aa.size,bb.size)>=0.85&&overlap/Math.max(aa.size,bb.size)>=0.65;
 };
 searchInput.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();searchButton.click();}});
 searchButton.addEventListener('click',async()=>{
  const importContext=pendingImport;pendingImport=null;
  const query=searchInput.value.trim(),selected=sourceSelect.value||'auto';
  if(query.length<2){set('Escribe al menos dos caracteres.',true);return;}
  controller?.abort();controller=new AbortController();searchButton.disabled=true;results.replaceChildren();
  const sources=selected==='auto'?providerIds:[selected];
  const providerLabels={animes:'AnimES · Stremio API',allmanga:'AllManga',animeparadise:'AnimeParadise',anikoto:'Anikoto',megaplay:'MegaPlay',gogoanime:'Gogoanime'};
  set(selected==='auto'?'Buscando en todas las fuentes de episodios…':'Consultando '+(providerLabels[selected]||selected)+'…');
  try{
   const settled=await Promise.all(sources.map(async source=>{
    try{
     const found=await call('anime/search',{provider:source,q:query});
     return {source,items:Array.isArray(found)?found.map(item=>({...item,providerId:source})):[],error:null};
    }catch(error){console.warn('Fuente no disponible:',source,error.message);return {source,items:[],error:String(error.message||error)};}
   }));
   const items=settled.flatMap(result=>result.items);
   const failures=settled.filter(result=>result.error);
   if(!Array.isArray(items)||!items.length){
    if(failures.length===sources.length)set('No hubo resultados: las fuentes alternativas no respondieron. '+failures.map(x=>(providerLabels[x.source]||x.source)+': '+x.error).join(' · '),true);
    else if(failures.length)set('No se encontraron títulos en las fuentes que respondieron. Fuentes con error: '+failures.map(x=>(providerLabels[x.source]||x.source)+': '+x.error).join(' · '),true);
    else set('Las fuentes respondieron correctamente, pero no encontraron ese título. Prueba otro nombre.',true);
    return;
   }
   const dedupe=new Set(),importButtons=[];
   items.slice(0,60).forEach(item=>{
    const itemProvider=item.providerId||selected;
    const titleName=String(item.title||item.name||'Sin título');
    const seasonKey=String(item.seasonNumber||item.seasonName||item.id||'season-1');
    const key=itemProvider+'|'+normalizeTitle(titleName)+'|'+seasonKey;
    if(dedupe.has(key))return;dedupe.add(key);
    const card=document.createElement('article');card.className='metadata-card';
    const body=document.createElement('div');body.className='metadata-card-body';
    const title=document.createElement('h4');title.textContent=titleName;
    const meta=document.createElement('p');meta.className='muted';meta.textContent=[providerLabels[itemProvider]||itemProvider,item.catalogType,item.year?'Año '+item.year:''].filter(Boolean).join(' · ');
    body.append(title,meta);
    const importButton=addButton(body,'Importar',async()=>{
     if(!canImport()){set('Solo un administrador puede importar títulos.',true);return;}
     importButton.disabled=true;
     try{
      const session=(await supabase.auth.getSession())?.data?.session;
      if(!session?.access_token)throw new Error('La sesión administrativa no está disponible.');
      const rawId=String(item.id||'').trim();
      if(!rawId)throw new Error('El proveedor no devolvió un identificador válido.');
      const configuredOrigin=String(window.MI_ANIME_API_ORIGIN||'').replace(/\/$/,'');
      const preferredOrigin=configuredOrigin||window.location.origin;
      const requestBody=JSON.stringify({
       title:titleName,
       provider:itemProvider,
       mediaId:rawId,
       anilistId:item.anilistId||'',
       seasonNumber:item.seasonNumber||item.season_number||1
      });
      const requestHeaders={'Content-Type':'application/json','Authorization':'Bearer '+session.access_token};
      let response=await fetch(preferredOrigin+'/api/anime/import-job',{
       method:'POST',
       headers:requestHeaders,
       body:requestBody
      });
      // Si una configuración antigua apunta a otro Worker que responde 405,
      // reintentar una sola vez contra el origen actual de la aplicación.
      if(response.status===405 && preferredOrigin!==window.location.origin){
       response=await fetch(window.location.origin+'/api/anime/import-job',{
        method:'POST',
        headers:requestHeaders,
        body:requestBody
       });
      }
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.error||'HTTP '+response.status);
      const jobId=payload.data?.jobId;
      set(titleName+': importación iniciada en segundo plano. Puedes salir del panel o recargar la página y continuará.');
      importButton.textContent='Importación en segundo plano ✓';
      if(jobId){
       loadPendingImports();
       const poll=async()=>{
        try{
         const {data:job,error}=await supabase.from('mi_anime_import_jobs').select('status,total,cursor,imported,updated,skipped,failed,last_error').eq('id',jobId).maybeSingle();
         if(error)throw error;
         if(!job)return;
         const done=['completed','partial','failed','cancelled'].includes(job.status);
         set(titleName+': '+job.cursor+'/'+(job.total||'?')+' episodios procesados · '+(job.imported||0)+' nuevos · '+(job.updated||0)+' actualizados'+(job.skipped?' · '+job.skipped+' omitidos':'')+(done?' · '+(job.status==='completed'?'completa':'parcial; revisa los faltantes'):' · continúa aunque cierres esta página.')+(job.last_error?' · '+job.last_error:''));
         if(done){importButton.textContent=job.status==='completed'?'Importado ✓':'Reintentar faltantes';importButton._miAnimeImportComplete=job.status==='completed';loadPendingImports();}
         else setTimeout(poll,5000);
        }catch(_){setTimeout(poll,10000);}
       };
       setTimeout(poll,2000);
      }
     }catch(error){
      importButton.disabled=false;
      set('No se pudo iniciar la importación persistente: '+(error?.message||'error desconocido'),true);
     }
    });    const seasonText=String(item.seasonName||item.season||titleName);const seasonMatch=seasonText.match(/(?:season|temporada|temp\.?|\bs)\s*[-#:]?\s*(\d{1,2})/i);const explicitSeason=Number(item.seasonNumber||item.season_number||(Number(item.season)>0?item.season:seasonMatch?.[1]))||0;importButtons.push({title:titleName,button:importButton,provider:itemProvider,season:explicitSeason,item});
    const episodesButton=addButton(body,'Ver episodios / capítulos',async()=>{
     episodesButton.disabled=true;set('Consultando episodios de '+titleName+' en '+itemProvider+'…');
     try{
      const units=await call('anime/content',{provider:itemProvider,mediaId:item.id});
      const list=document.createElement('div');list.className='provider-units';
      (units||[]).slice(0,150).forEach(unit=>{
       const row=document.createElement('div');row.className='provider-unit-row';
       const label=document.createElement('span');label.textContent=unit.title||('Episodio '+unit.number);row.append(label);
       addButton(row,'Resolver vídeo',async()=>{
        const resolve=row.querySelector('button');resolve.disabled=true;set('Resolviendo '+label.textContent+' en '+itemProvider+'…');
        try{
         const languages=(Array.isArray(unit.availableLanguages)?unit.availableLanguages:[]).map(value=>String(value||'').toLowerCase().replace(/_/g,'-'));
         const language=itemProvider==='animes'?'auto':(languages.some(value=>['es-la','es-419','lat','latam','dub-latam','spanish-latin','espanol-latino'].includes(value))?'dub':'');
         if(!language)throw new Error('Esta fuente no ofrece una pista de idioma reproducible.');
         const resolved=await call('anime/play',{provider:itemProvider,unitId:unit.id,language,resolve:'json'});
         const target=new URL(resolved?.url||'',location.href);
         if(target.origin!==location.origin||target.pathname!=='/api/media-proxy')throw new Error('El proveedor no devolvió una ruta reproducible.');
         const play=addButton(row,'Reproducir en Mi Anime',()=>window.dispatchEvent(new CustomEvent('mi-anime:play-provider-source',{detail:{url:target.href,title:titleName+' · '+label.textContent,provider:itemProvider}})));
         set(itemProvider==='animes'&&resolved.languageEvidence!=='es-la'?'Vista previa disponible, pero AnimES no confirma que el audio sea español latino. No se importará como latino. Pulsa Reproducir en Mi Anime para comprobarlo.':'Vídeo validado en '+itemProvider+'. Pulsa Reproducir en Mi Anime.');
        }catch(error){set('No se pudo resolver el vídeo: '+error.message,true);}finally{resolve.disabled=false;}
       });
       list.append(row);
      });
      if(!units?.length){set('Ese proveedor no tiene episodios para este título.',true);episodesButton.disabled=false;return;}
      body.append(list);episodesButton.textContent='Episodios cargados ('+units.length+')';episodesButton.disabled=true;set(units.length+' episodios encontrados en '+itemProvider+'.');
     }catch(error){set('No se pudieron cargar los episodios: '+error.message,true);episodesButton.disabled=false;}
    });
    card.append(body);results.append(card);
   });
   // Agrupa resultados del mismo título y proveedor cuando AnimES devuelve temporadas separadas.
   const seasonGroups=new Map();
   importButtons.filter(entry=>entry.season>0).forEach(entry=>{
    const groupKey=entry.provider+'|'+normalizeTitle(entry.title);
    const group=seasonGroups.get(groupKey)||[];group.push(entry);seasonGroups.set(groupKey,group);
   });
   for(const group of seasonGroups.values()){
    const uniqueSeasons=[...new Set(group.map(entry=>entry.season))].sort((a,b)=>a-b);
    if(uniqueSeasons.length<2)continue;
    const first=group.sort((a,b)=>a.season-b.season)[0];
    const distinctEntries=[...new Map(group.map(entry=>[entry.season,entry])).values()].sort((a,b)=>a.season-b.season);const originalActions=distinctEntries.map(entry=>({entry,action:entry.button._miAnimeAction}));
    first.button.textContent='Importar todas las temporadas ('+uniqueSeasons.length+')';
    first.button._miAnimeAction=async()=>{
     let completed=0;
     for(const {entry,action} of originalActions){
      if(entry.item&&importContext?.anilistId)entry.item.anilistId=importContext.anilistId;
      set('Importando temporada '+entry.season+' de '+first.title+' ('+(completed+1)+'/'+originalActions.length+')…');
      await action();
      if(entry.button._miAnimeImportComplete===true)completed++;
      else break;
     }
     if(completed===originalActions.length)set(first.title+': importación de '+completed+' temporadas finalizada.');
     else set(first.title+': '+completed+' de '+originalActions.length+' temporadas importadas. Revisa los errores anteriores.',true);
    };
    group.filter(entry=>entry!==first).forEach(entry=>{entry.button.disabled=true;entry.button.textContent='Incluida en importación completa';});
   }
   if(importContext){const match=importButtons.find(entry=>titleMatches(entry.title,importContext.title)&&!entry.button.disabled)||importButtons.find(entry=>titleMatches(entry.title,importContext.title))||importButtons[0];if(match){if(importContext.anilistId)match.item.anilistId=importContext.anilistId;set('Importando '+match.title+' y comprobando doblaje latino…');match.button.click();}else set('No se encontró un proveedor compatible para '+importContext.title+'.',true);}
   else set(items.length+' resultados encontrados. '+(failures.length?'Fuentes no disponibles: '+failures.map(x=>providerLabels[x.source]||x.source).join(', ')+'. Los resultados muestran su proveedor real; no se atribuyen a AnimeLatam. ':'')+'Revisa los episodios y enlaces antes de importar.');
  }catch(error){if(error.name!=='AbortError')set('Error al buscar: '+error.message,true);}
  finally{searchButton.disabled=false;}
 });
}

