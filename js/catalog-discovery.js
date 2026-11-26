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
   const meta=document.createElement('p');meta.className='muted';meta.textContent=[item.year,item.format,item.episodes?item.episodes+' episodios':'',item.source].filter(Boolean).join(' · ');
   const score=document.createElement('p');score.className='metadata-score';score.textContent='Puntuación: '+(Number(item.rating)||0).toFixed(1)+'/10';
   const desc=document.createElement('p');desc.className='metadata-description';desc.textContent=item.description||'Sin sinopsis disponible.';
   const genres=document.createElement('p');genres.className='muted';genres.textContent=(item.genres||[]).join(' · ');
   const add=document.createElement('button');add.type='button';add.className='primary';add.textContent=item.catalogType==='MANGA'?'MangaDex · Ficha de manga':'Buscar episodios en todos los proveedores';
   if(item.catalogType==='MANGA'){add.disabled=true;add.title='Los mangas se consultan desde MangaDex; no se importan a la tabla de series.';}else add.addEventListener('click',()=>importItem(index,add));
   body.append(heading,meta,score,desc,genres,add);if(item.source==='AniList'&&item.catalogType!=='MANGA'){const details=document.createElement('button');details.type='button';details.className='secondary';details.textContent='Ver ficha completa';details.addEventListener('click',()=>showDetails(item,body,details));body.append(details);}card.append(image,body);fragment.append(card);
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
 async function runSearch(term){
  const clean=String(term||'').trim();
  if(!clean){setStatus('Escribe el nombre de un anime.',true);return;}
  activeRequestController?.abort();
  const controller=new AbortController();
  activeRequestController=controller;
  searchButton.disabled=true;setStatus('Buscando en AniList y MyAnimeList…');results.replaceChildren();
  try{
   let primary=[];
   try{primary=await searchAniList(clean,controller.signal);}catch(error){if(controller.signal.aborted)return;console.warn('AniList no disponible',error);}
   if(controller.signal.aborted)return;
   let secondary=[];
   if(primary.length<5){try{secondary=await searchMal(clean,controller.signal);}catch(error){if(controller.signal.aborted)return;console.warn('Jikan no disponible',error);}}
   if(controller.signal.aborted)return;
   const seen=new Set(primary.map(x=>x.name.toLocaleLowerCase()));
   const merged=[...primary,...secondary.filter(x=>!seen.has(x.name.toLocaleLowerCase()))];
   render(merged);
  }catch(error){if(!controller.signal.aborted)setStatus('No se pudo completar la búsqueda: '+error.message,true);}
  finally{if(activeRequestController===controller){activeRequestController=null;searchButton.disabled=false;}}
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
  // AniList/MAL solo aportan metadatos: nunca crear una ficha vacía desde aquí.
  const providerSource=document.getElementById('providerSource');
  const providerSearch=document.getElementById('providerSearchButton');
  if(!providerSource||!providerSearch){setStatus('El buscador de episodios no está disponible.',true);return;}
  searchInput.value=item.name;
  providerSource.value='auto';
  providerSource.dispatchEvent(new Event('change'));
  setStatus('Buscando episodios reproducibles de '+item.name+' en todos los proveedores…');
  providerSearch.click();
  document.getElementById('providerResults')?.scrollIntoView({behavior:'smooth',block:'start'});
 }

 const tmdbInput=document.getElementById('tmdbSearch');
 const tmdbButton=document.getElementById('tmdbSearchButton');
 const tmdbType=document.getElementById('tmdbType');
 const tmdbResults=document.getElementById('tmdbResults');
 const tmdbStatus=document.getElementById('tmdbStatus');
 const tmdbGenres={28:'Acción',12:'Aventura',16:'Animación',35:'Comedia',80:'Crimen',99:'Documental',18:'Drama',10751:'Familia',14:'Fantasía',36:'Historia',27:'Terror',10402:'Música',9648:'Misterio',10749:'Romance',878:'Ciencia ficción',10770:'Película de TV',53:'Suspenso',10752:'Bélica',37:'Western',10759:'Acción y aventura',10762:'Infantil',10763:'Noticias',10764:'Reality',10765:'Ciencia ficción y fantasía',10766:'Telenovela',10767:'Talk show',10768:'Guerra y política'};
 async function runTmdbSearch(){
  const term=String(tmdbInput?.value||'').trim();
  if(term.length<2){tmdbStatus.textContent='Escribe al menos dos caracteres.';tmdbStatus.classList.add('error');return;}
  if(!canImport()){tmdbStatus.textContent='Inicia sesión con la cuenta administradora para añadir títulos.';tmdbStatus.classList.add('error');return;}
  tmdbButton.disabled=true;tmdbStatus.classList.remove('error');tmdbStatus.textContent='Buscando en TMDB…';tmdbResults.replaceChildren();
  try{
   const kind=tmdbType?.value||'multi';
   const response=await fetch(CATALOG_ENDPOINT+'?source=tmdb&mode=search&q='+encodeURIComponent(term)+'&media_type='+encodeURIComponent(kind),{headers:{accept:'application/json'}});
   const payload=await response.json();
   if(!response.ok)throw new Error(payload.error||('HTTP '+response.status));
   const items=(payload.results||[]).filter(x=>x.media_type!=='person'&&(kind!=='multi'||x.media_type==='movie'||x.media_type==='tv')).slice(0,20);
   if(!items.length){tmdbStatus.textContent='No se encontraron series o películas.';return;}
   for(const raw of items){
    const type=raw.media_type||(kind==='tv'?'tv':'movie');
    const isMovie=type==='movie';
    const item={type:isMovie?'movie':'series',name:raw.title||raw.name||'Sin título',description:raw.overview||'',poster:raw.poster_path?'https://image.tmdb.org/t/p/w500'+raw.poster_path:'',genres:(raw.genre_ids||[]).map(id=>tmdbGenres[id]||'').filter(Boolean),rating:Number(raw.vote_average)||0,year:String(raw.release_date||raw.first_air_date||'').slice(0,4),sourceId:raw.id};
    const card=document.createElement('article');card.className='metadata-card';
    const image=document.createElement('img');image.loading='lazy';image.alt='';image.src=item.poster||'https://placehold.co/180x260/151515/eeeeee?text=Sin+portada';image.onerror=()=>{image.src='https://placehold.co/180x260/151515/eeeeee?text=Sin+portada';};
    const body=document.createElement('div');body.className='metadata-card-body';
    const title=document.createElement('h4');title.textContent=item.name;
    const meta=document.createElement('p');meta.className='muted';meta.textContent=[isMovie?'Película':'Serie',item.year,'TMDB'].filter(Boolean).join(' · ');
    const score=document.createElement('p');score.className='metadata-score';score.textContent='Puntuación: '+item.rating.toFixed(1)+'/10';
    const desc=document.createElement('p');desc.className='metadata-description';desc.textContent=item.description||'Sin sinopsis disponible.';
    const genres=document.createElement('p');genres.className='muted';genres.textContent=item.genres.join(' · ');
    const add=document.createElement('button');add.type='button';add.className='primary';add.textContent='＋ Añadir al catálogo';
    add.addEventListener('click',()=>{window.dispatchEvent(new CustomEvent('mi-anime:prefill-content',{detail:item}));tmdbStatus.textContent='Ficha preparada. Completa el enlace de reproducción y pulsa Guardar.';});
    body.append(title,meta,score,desc,genres,add);card.append(image,body);tmdbResults.append(card);
   }
   tmdbStatus.textContent=items.length+' resultados encontrados. Selecciona uno para preparar su ficha.';
  }catch(error){tmdbStatus.textContent='No se pudo consultar TMDB: '+error.message;tmdbStatus.classList.add('error');}
  finally{tmdbButton.disabled=false;}
 }
 tmdbButton?.addEventListener('click',runTmdbSearch);
 tmdbInput?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();runTmdbSearch();}});
 searchButton.addEventListener('click',()=>runSearch(searchInput.value));
 const mangaButton=document.getElementById('metadataMangaSearchButton');
 mangaButton?.addEventListener('click',()=>runMangaSearch(searchInput.value));
 searchInput.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();runSearch(searchInput.value);}});

 async function showDetails(item,body,button){
  if(button.dataset.loaded==='true'){body.querySelector('.metadata-full-details')?.classList.toggle('hidden');return;}
  button.disabled=true;button.textContent='Cargando ficha…';
  try{
   const response=await fetch(CATALOG_ENDPOINT+'?source=anilist&mode=info&id='+encodeURIComponent(item.sourceId)+'&type=ANIME',{headers:{accept:'application/json'}});
   if(!response.ok)throw new Error('HTTP '+response.status);
   const payload=await response.json(),media=payload?.data?.Media;
   if(!media)throw new Error('AniList no devolvió la ficha.');
   const panel=document.createElement('section');panel.className='metadata-full-details';
   const addLine=(label,value)=>{if(!value)return;const p=document.createElement('p');p.textContent=label+': '+value;panel.append(p);};
   if(media.bannerImage){const banner=document.createElement('img');banner.loading='lazy';banner.alt='';banner.src=media.bannerImage;banner.style.cssText='width:100%;max-height:150px;object-fit:cover;border-radius:10px';panel.append(banner);}
   addLine('Estado',media.status);addLine('Temporada',[media.season,media.seasonYear].filter(Boolean).join(' '));addLine('Duración',media.duration?media.duration+' min por episodio':'');addLine('Estudio',(media.studios?.nodes||[]).map(x=>x.name).join(', '));
   addLine('Etiquetas',(media.tags||[]).slice(0,8).map(x=>x.name).join(' · '));
   addLine('Relaciones',(media.relations?.edges||[]).map(x=>(x.relationType||'').replaceAll('_',' ')+': '+(x.node?.title?.english||x.node?.title?.romaji||'')).join(' · '));
   addLine('Personajes',(media.characters?.edges||[]).slice(0,8).map(x=>x.node?.name?.full).filter(Boolean).join(' · '));
   addLine('Recomendaciones',(media.recommendations?.nodes||[]).map(x=>x.mediaRecommendation?.title?.english||x.mediaRecommendation?.title?.romaji).filter(Boolean).join(' · '));
   const episodes=media.streamingEpisodes||[];
   if(episodes.length){const label=document.createElement('p');label.textContent='Episodios / referencias externas:';panel.append(label);episodes.slice(0,8).forEach(ep=>{if(!ep.url)return;try{const url=new URL(ep.url);if(url.protocol!=='https:')return;const a=document.createElement('a');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=ep.title||ep.site||'Abrir referencia';a.style.display='block';panel.append(a);}catch{}});}
   body.append(panel);button.dataset.loaded='true';button.textContent='Ocultar ficha';
  }catch(error){button.textContent='No se pudo cargar la ficha';button.title=error.message;}
  finally{button.disabled=false;}
 }
 async function runMangaSearch(term){const clean=String(term||'').trim();if(clean.length<2){setStatus('Escribe al menos dos caracteres para buscar manga.',true);return;}activeRequestController?.abort();const controller=new AbortController();activeRequestController=controller;searchButton.disabled=true;if(mangaButton)mangaButton.disabled=true;setStatus('Buscando manga en MangaDex…');results.replaceChildren();try{const response=await fetch(CATALOG_ENDPOINT+'?source=mangadex&mode=search&q='+encodeURIComponent(clean),{signal:controller.signal,headers:{accept:'application/json'}});if(!response.ok)throw new Error('HTTP '+response.status);const payload=await response.json();const items=(payload.data||[]).map(entry=>{const attrs=entry.attributes||{},cover=(entry.relationships||[]).find(rel=>rel.type==='cover_art')?.attributes?.fileName;const title=attrs.title?.en||Object.values(attrs.title||{})[0]||'Sin título';return {source:'MangaDex',sourceId:entry.id,name:title,description:attrs.description?.en||'',poster:cover?'https://uploads.mangadex.org/covers/'+entry.id+'/'+cover+'.256.jpg':'',genres:(attrs.tags||[]).map(tag=>tag.attributes?.name?.en).filter(Boolean),rating:0,episodes:null,year:attrs.year||null,format:'MANGA',catalogType:'MANGA'};});render(items);setStatus(items.length+' mangas encontrados en MangaDex.');}catch(error){if(!controller.signal.aborted)setStatus('No se pudo consultar MangaDex: '+error.message,true);}finally{if(activeRequestController===controller){activeRequestController=null;searchButton.disabled=false;if(mangaButton)mangaButton.disabled=false;}}}
 document.querySelectorAll('[data-metadata-browse]').forEach(button=>button.addEventListener('click',()=>browse(button.dataset.metadataBrowse)));
 initProviderDiscovery({supabase,canImport,onImported});
}


function initProviderDiscovery({supabase,canImport=()=>false,onImported=()=>{}}={}){
 const sourceSelect=document.getElementById('providerSource'),searchInput=document.getElementById('metadataSearch'),searchButton=document.getElementById('providerSearchButton'),results=document.getElementById('providerResults'),status=document.getElementById('providerStatus');
 if(!sourceSelect||!searchInput||!searchButton||!results||!status)return;
 let controller=null;
 const providerIds=['allmanga','animeparadise','anikoto','megaplay','gogoanime'];
 const preferenceKey='mi-anime-provider-preference-v2';
 try{const saved=localStorage.getItem(preferenceKey);if(saved&&[...sourceSelect.options].some(option=>option.value===saved))sourceSelect.value=saved;}catch(_){}
 sourceSelect.addEventListener('change',()=>{try{localStorage.setItem(preferenceKey,sourceSelect.value);}catch(_){}});
 const set=(message,error=false)=>{status.textContent=message;status.classList.toggle('error',!!error);};
 const call=async(path,params)=>{
  const response=await fetch('/api/'+path+'?'+new URLSearchParams(params),{signal:controller?.signal,headers:{accept:'application/json'}});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(payload.error||'HTTP '+response.status);
  return payload.data;
 };
 const addButton=(parent,label,action)=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.addEventListener('click',action);parent.append(b);return b;};
 const normalizeTitle=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 searchButton.addEventListener('click',async()=>{
  const query=searchInput.value.trim(),selected=sourceSelect.value||'auto';
  if(query.length<2){set('Escribe al menos dos caracteres.',true);return;}
  controller?.abort();controller=new AbortController();searchButton.disabled=true;results.replaceChildren();
  const sources=selected==='auto'?providerIds:[selected];
  set(selected==='auto'?'Buscando en todas las fuentes de anime…':'Consultando '+selected+'…');
  try{
   const settled=await Promise.all(sources.map(async source=>{
    try{
     const found=await call('anime/search',{provider:source,q:query});
     return Array.isArray(found)?found.map(item=>({...item,providerId:source})): [];
    }catch(error){console.warn('Fuente no disponible:',source,error.message);return [];}
   }));
   const items=settled.flat();
   if(!Array.isArray(items)||!items.length){set('Ningún proveedor encontró ese título. Prueba otra fuente o revisa el nombre.',true);return;}
   const dedupe=new Set();
   items.slice(0,60).forEach(item=>{
    const itemProvider=item.providerId||selected;
    const titleName=String(item.title||item.name||'Sin título');
    const key=itemProvider+'|'+normalizeTitle(titleName);
    if(dedupe.has(key))return;dedupe.add(key);
    const card=document.createElement('article');card.className='metadata-card';
    const body=document.createElement('div');body.className='metadata-card-body';
    const title=document.createElement('h4');title.textContent=titleName;
    const meta=document.createElement('p');meta.className='muted';meta.textContent=[itemProvider,item.catalogType,item.year?'Año '+item.year:''].filter(Boolean).join(' · ');
    body.append(title,meta);
    const importButton=addButton(body,'Importar episodios reproducibles',async()=>{
     if(!canImport()){set('Solo un administrador puede importar títulos.',true);return;}
     importButton.disabled=true;
     try{
      const {data:existing,error:lookupError}=await supabase.from('series').select('id').eq('name',titleName).limit(1);
      if(lookupError)throw lookupError;
      const existingSeriesId=existing?.[0]?.id||null;
      const rawId=String(item.id||'').replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,100);
      if(!rawId)throw new Error('El proveedor no devolvió un identificador válido.');
      set('Consultando episodios de '+titleName+' en '+itemProvider+'…');
      const units=await call('anime/content',{provider:itemProvider,mediaId:item.id});
      if(!Array.isArray(units)||!units.length)throw new Error(itemProvider+' no devolvió episodios. No se creó una ficha vacía.');
      // Usa los otros resultados de esta misma búsqueda como respaldo por título y número de episodio.
      const alternatives=items.filter(candidate=>candidate.providerId&&candidate.providerId!==itemProvider&&normalizeTitle(candidate.title||candidate.name)===normalizeTitle(titleName));
      const fallbackCatalogs=await Promise.all(alternatives.map(async candidate=>{
       try{
        const otherUnits=await call('anime/content',{provider:candidate.providerId,mediaId:candidate.id});
        return {provider:candidate.providerId,units:Array.isArray(otherUnits)?otherUnits:[]};
       }catch(error){console.info('Respaldo no disponible:',candidate.providerId,error.message);return {provider:candidate.providerId,units:[]};}
      }));
      const fallbackByNumber=new Map();
      for(const catalog of fallbackCatalogs){
       for(let index=0;index<catalog.units.length;index++){
        const unit=catalog.units[index],n=Number(unit.number)>0?Math.floor(Number(unit.number)):index+1;
        const list=fallbackByNumber.get(n)||[];
        list.push({provider:catalog.provider,unit});fallbackByNumber.set(n,list);
       }
      }
      const streamDiagnostics=[];
      const playableProvider=async(unit,providerId)=>{
       const declared=Array.isArray(unit.availableLanguages)?unit.availableLanguages:[];
       const languages=declared.length?[...new Set(declared.map(value=>String(value||'').toLowerCase()).filter(value=>['sub','dub','raw'].includes(value)))]:['sub','dub','raw'];
       const reasons=[];
       for(const language of languages){
        try{
         const resolved=await call('anime/play',{provider:providerId,unitId:unit.id,language,resolve:'json'});
         let target;try{target=new URL(resolved?.url||'',location.href);}catch{target=null;}
         if(target&&target.origin===location.origin&&target.pathname==='/api/media-proxy')return {provider:providerId,unit,language,isHLS:!!resolved.isHLS};
         reasons.push(language+': respuesta sin ruta de vídeo válida');
        }catch(error){if(error?.name==='AbortError')throw error;reasons.push(language+': '+String(error.message||error).slice(0,140));}
       }
       return {failure:reasons.slice(0,2).join('; ')||'sin stream de vídeo'};
      };
      const seriesId=existingSeriesId||('provider-'+itemProvider+'-'+rawId);
      const seriesRow={id:seriesId,type:'series',name:titleName,titulo:titleName,description:String(item.description||item.synopsis||'').slice(0,4000),poster:item.thumbnailUrl||item.poster||item.cover||'',genres:Array.isArray(item.genres)?item.genres.join(', '):'',rating:Number(item.rating)||0,url:''};
      let destinationReady=!!existingSeriesId,seasonId=null;
      let storedByNumber=new Map();
      let importedEpisodes=0,updatedEpisodes=0,skippedEpisodes=0,saveFailures=0;
      const saveDiagnostics=[];
      const ensureDestination=async()=>{
       if(destinationReady&&seasonId)return;
       if(!existingSeriesId){
        const {error:insertError}=await supabase.from('series').insert(seriesRow);
        if(insertError)throw insertError;
       }
       const {data:existingSeason,error:seasonLookupError}=await supabase.from('anime_seasons').select('id').eq('series_id',seriesId).eq('season_number',1).limit(1);
       if(seasonLookupError)throw seasonLookupError;
       if(existingSeason?.length)seasonId=existingSeason[0].id;
       else{
        const {data:season,error:seasonError}=await supabase.from('anime_seasons').insert({series_id:seriesId,season_number:1,name:'Temporada 1',description:'Importada con respaldo de '+itemProvider}).select('id').single();
        if(seasonError)throw seasonError;seasonId=season.id;
       }
       const {data:stored,error:storedError}=await supabase.from('anime_episodes').select('id,episode_number,source_url').eq('series_id',seriesId).eq('season_id',seasonId);
       if(storedError)throw storedError;
       storedByNumber=new Map((stored||[]).map(episode=>[Number(episode.episode_number),episode]));
       destinationReady=true;
      };
      for(let offset=0;offset<units.length;offset+=5){
       const batch=units.slice(offset,offset+5);
       set('Validando episodios '+(offset+1)+'–'+(offset+batch.length)+' de '+units.length+' · '+titleName+'…');
       const outcomes=await Promise.all(batch.map(async(unit,batchIndex)=>{
        const absoluteIndex=offset+batchIndex,rawNumber=Number(unit.number);
        const episodeNumber=Number.isFinite(rawNumber)&&rawNumber>0?Math.floor(rawNumber):absoluteIndex+1;
        const candidates=[{provider:itemProvider,unit},...(fallbackByNumber.get(episodeNumber)||[])];
        const resolved=await Promise.all(candidates.map(candidate=>playableProvider(candidate.unit,candidate.provider)));
        const playableIndex=resolved.findIndex(result=>!result.failure);
        if(playableIndex<0){
         skippedEpisodes++;
         streamDiagnostics.push({episode:episodeNumber,providers:candidates.map((candidate,i)=>candidate.provider+': '+(resolved[i]?.failure||'sin fuente')).join(' / ')});
         return null;
        }
        return {unit,episodeNumber,playable:resolved[playableIndex]};
       }));
       const playableBatch=outcomes.filter(Boolean);
       if(!playableBatch.length)continue;
       // Crear ficha y temporada solo cuando ya existe al menos un vídeo validado.
       await ensureDestination();
       for(const {unit,episodeNumber,playable} of playableBatch){
        const params=new URLSearchParams({provider:playable.provider,unitId:playable.unit.id,language:playable.language});
        const sourceUrl='/api/anime/play?'+params.toString();
        const episodeRow={series_id:seriesId,season_id:seasonId,episode_number:episodeNumber,title:String(unit.title||('Episodio '+episodeNumber)).slice(0,150),description:'',source_url:sourceUrl,source_type:'direct',duration_seconds:Math.max(0,Number(unit.durationSeconds??unit.duration)||0)};
        const existingEpisode=storedByNumber.get(episodeNumber);
        let savedEpisodeId=existingEpisode?.id||null;
        try{
         if(existingEpisode){
          const {data,error}=await supabase.from('anime_episodes').update(episodeRow).eq('id',existingEpisode.id).select('id').maybeSingle();
          if(error)throw error;if(!data?.id)throw new Error('Supabase no confirmó la actualización del episodio.');
          updatedEpisodes++;
         }else{
          const {data,error}=await supabase.from('anime_episodes').insert(episodeRow).select('id').single();
          if(error)throw error;savedEpisodeId=data.id;storedByNumber.set(episodeNumber,{id:data.id,episode_number:episodeNumber,source_url:sourceUrl});importedEpisodes++;
         }
        }catch(error){saveFailures++;saveDiagnostics.push({episode:episodeNumber,reason:String(error.message||error).slice(0,180)});continue;}
        window.dispatchEvent(new CustomEvent('mi-anime:imported-episode',{detail:{id:seriesId,episodeId:savedEpisodeId,episodeNumber}}));
        if(importedEpisodes+updatedEpisodes===1){
         await onImported();
         window.dispatchEvent(new CustomEvent('mi-anime:open-imported-title',{detail:{id:seriesId}}));
        }
       }
      }
      if(!destinationReady||(!importedEpisodes&&!updatedEpisodes)){
       if(!existingSeriesId&&destinationReady&&seasonId){
        await supabase.from('anime_seasons').delete().eq('id',seasonId);
        await supabase.from('series').delete().eq('id',seriesId);
       }
       if(saveFailures){
        const examples=saveDiagnostics.slice(0,4).map(x=>'E'+x.episode+': '+x.reason).join(' | ');
        throw new Error('Se encontraron vídeos, pero no se guardó ningún episodio en Supabase. '+examples);
       }
       const examples=streamDiagnostics.slice(0,4).map(x=>'E'+x.episode+' ('+x.providers+')').join(' | ');
       throw new Error('Ninguna fuente entregó vídeo reproducible. No se publicó una ficha vacía. '+examples);
      }
      importButton.textContent='Importado ✓';
      set(titleName+': '+importedEpisodes+' episodios nuevos, '+updatedEpisodes+' actualizados, '+skippedEpisodes+' sin vídeo'+(saveFailures?' y '+saveFailures+' fallidos al guardar.':'.'));
      await onImported();
     }catch(error){importButton.disabled=false;set('No se pudo importar '+titleName+': '+(error.message||'Error desconocido'),true);}
    });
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
         const language=Array.isArray(unit.availableLanguages)&&unit.availableLanguages.includes('sub')?'sub':(unit.availableLanguages?.[0]||'sub');
         const resolved=await call('anime/play',{provider:itemProvider,unitId:unit.id,language,resolve:'json'});
         const target=new URL(resolved?.url||'',location.href);
         if(target.origin!==location.origin||target.pathname!=='/api/media-proxy')throw new Error('El proveedor no devolvió una ruta reproducible.');
         const play=addButton(row,'Reproducir en Mi Anime',()=>window.dispatchEvent(new CustomEvent('mi-anime:play-provider-source',{detail:{url:target.href,title:titleName+' · '+label.textContent,provider:itemProvider}})));
         set('Vídeo validado en '+itemProvider+'. Pulsa Reproducir en Mi Anime.');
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
   set(items.length+' resultados encontrados en '+sources.length+' fuente(s). Importa el resultado que tenga episodios.');
  }catch(error){if(error.name!=='AbortError')set('Error al buscar: '+error.message,true);}
  finally{searchButton.disabled=false;}
 });
}
}
