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
   const add=document.createElement('button');add.type='button';add.className='primary';add.textContent=item.catalogType==='MANGA'?'MangaDex · Ficha de manga':'＋ Añadir a Mi Anime';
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
  if(!canImport()){setStatus('Solo un administrador puede importar títulos.',true);return;}
  if(!supabase){setStatus('La conexión con la biblioteca no está disponible.',true);return;}
  button.disabled=true;
  try{
   const {data:existing,error:lookupError}=await supabase.from('series').select('id').eq('name',item.name).limit(1);
   if(lookupError)throw lookupError;
   if(existing?.length){setStatus('Este título ya existe en tu catálogo.');button.textContent='Ya está añadido';return;}
   const sourcePrefix=item.source==='AniList'?'anilist':'mal';const row={id:sourcePrefix+'-'+String(item.sourceId),type:'series',name:item.name,titulo:item.name,description:item.description,poster:item.poster,genres:item.genres.join(', '),rating:Number(item.rating)||0,url:''};
   const {error}=await supabase.from('series').insert(row);
   if(error)throw error;
   button.textContent='Añadido ✓';setStatus(item.name+' se añadió a Mi Anime. La ficha no incluye video ni enlace de reproducción.');
   await onImported();
  }catch(error){button.disabled=false;setStatus('No se pudo importar '+item.name+': '+(error.message||'Error desconocido'),true);}
 }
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
 const preferenceKey='mi-anime-provider-preference-v1';
 try{const saved=localStorage.getItem(preferenceKey);if(saved&&[...sourceSelect.options].some(option=>option.value===saved))sourceSelect.value=saved;}catch(_){}
 sourceSelect.addEventListener('change',()=>{try{localStorage.setItem(preferenceKey,sourceSelect.value);}catch(_){}});
 const set=(message,error=false)=>{status.textContent=message;status.classList.toggle('error',error);};
 const call=async(path,params)=>{const response=await fetch('/api/'+path+'?'+new URLSearchParams(params),{signal:controller?.signal,headers:{accept:'application/json'}});const payload=await response.json();if(!response.ok)throw new Error(payload.error||'HTTP '+response.status);return payload.data;};
 const addButton=(parent,label,action)=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.addEventListener('click',action);parent.append(b);return b;};
 searchButton.addEventListener('click',async()=>{
  const query=searchInput.value.trim(),provider=sourceSelect.value;
  if(query.length<2){set('Escribe al menos dos caracteres.',true);return;}
  controller?.abort();controller=new AbortController();searchButton.disabled=true;results.replaceChildren();set('Consultando '+provider+'…');
  try{
   const items=provider==='auto'
    ? (await Promise.all(providerIds.map(async source=>{try{return (await call('anime/search',{provider:source,q:query})).map(item=>({...item,providerId:source}));}catch(error){console.info('Fuente de anime no disponible:',source,error.message);return [];}}))).flat()
    : await call('anime/search',{provider,q:query});
   if(!Array.isArray(items)||!items.length){set('No se encontraron títulos.');return;}
   items.slice(0,40).forEach(item=>{
    const itemProvider=item.providerId||provider;
    const card=document.createElement('article');card.className='metadata-card';
    const body=document.createElement('div');body.className='metadata-card-body';
    const title=document.createElement('h4');title.textContent=item.title||item.name||'Sin título';
    const meta=document.createElement('p');meta.className='muted';meta.textContent=[item.providerId||provider,item.catalogType,item.year?'Año '+item.year:''].filter(Boolean).join(' · ');
    body.append(title,meta);
    const importButton=addButton(body,'Añadir a Mi Anime',async()=>{
     if(!canImport()){set('Solo un administrador puede añadir títulos al catálogo.',true);return;}
     importButton.disabled=true;
     try{
      const titleName=String(item.title||item.name||'').trim();
      const {data:existing,error:lookupError}=await supabase.from('series').select('id').eq('name',titleName).limit(1);
      if(lookupError)throw lookupError;
      const existingSeriesId=existing?.[0]?.id||null;
      if(existingSeriesId){
       const {data:existingEpisodes,error:episodeLookupError}=await supabase.from('anime_episodes').select('id').eq('series_id',existingSeriesId).limit(1);
       if(episodeLookupError)throw episodeLookupError;
       if(existingEpisodes?.length){set('Este título ya está en Mi Anime y ya tiene episodios.');importButton.textContent='Ya añadido';return;}
      }
      const rawId=String(item.id||'').replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,100);
      if(!rawId)throw new Error('La fuente no devolvió un identificador válido para este anime.');
      importButton.textContent='Cargando episodios…';
      set('Obteniendo episodios y enlaces reproducibles de '+titleName+'…');
      const units=await call('anime/content',{provider:itemProvider,mediaId:item.id});
      if(!Array.isArray(units)||!units.length)throw new Error('La fuente no devolvió episodios para este anime. No se añadió al catálogo.');
      const supportedHosts=['allanime.day','allmanga.to','wixstatic.com','wixmp.com','mp4upload.com','fast4speed.rsvp','googlevideo.com','anineko.to','megaplay.buzz','anikototv.to','anikotoapi.site','animeparadise.moe','mangadex.org','uploads.mangadex.org','weebcentral.com','mangapill.com'];
      const normalizeProviderTitle=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').replace(/&amp;/gi,'and').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
      let fallbackUnitsPromise=null;
      const getFallbackUnits=async()=>{
       if(itemProvider==='animeparadise')return [];
       if(!fallbackUnitsPromise)fallbackUnitsPromise=(async()=>{
        const matches=await call('anime/search',{provider:'animeparadise',q:titleName});
        const target=normalizeProviderTitle(titleName);
        const match=(Array.isArray(matches)?matches:[]).find(candidate=>normalizeProviderTitle(candidate.title)===target);
        if(!match?.id)return [];
        const list=await call('anime/content',{provider:'animeparadise',mediaId:match.id});
        return Array.isArray(list)?list:[];
       })();
       return fallbackUnitsPromise;
      };
      const hasPlayableStream=async(unit,providerId)=>{
       try{
        const language=Array.isArray(unit.availableLanguages)&&unit.availableLanguages.length?(unit.availableLanguages.includes('sub')?'sub':unit.availableLanguages[0]):'sub';
        const stream=await call('anime/stream',{provider:providerId,unitId:unit.id,language});
        return stream?.type==='video'&&Array.isArray(stream.streams)&&stream.streams.some(candidate=>{
         try{const parsed=new URL(candidate.sourceUrl),host=parsed.hostname.toLowerCase();return parsed.protocol==='https:'&&supportedHosts.some(domain=>host===domain||host.endsWith('.'+domain));}catch{return false;}
        });
       }catch(error){console.info('No se pudo validar una fuente:',providerId,unit?.id,error.message);return false;}
      };
      const fallbackUnits=itemProvider==='animeparadise'?[]:await getFallbackUnits().catch(error=>{console.info('AnimeParadise no está disponible como respaldo:',error);return [];});
      const fallbackByIndex=new Map();
      units.forEach((unit,index)=>{
       const number=Number(unit.number);
       const fallbackUnit=fallbackUnits.find(candidate=>Number(candidate.number)===number)||fallbackUnits[index];
       if(fallbackUnit)fallbackByIndex.set(index,fallbackUnit);
      });
      let hasPlayable=false,primaryPlayable=false;
      for(let index=0;index<Math.min(8,units.length)&&!hasPlayable;index++){
       const unit=units[index];
       primaryPlayable=await hasPlayableStream(unit,itemProvider);
       if(primaryPlayable){hasPlayable=true;break;}
       if(fallbackByIndex.has(index))hasPlayable=await hasPlayableStream(fallbackByIndex.get(index),'animeparadise');
      }
      if(!hasPlayable)throw new Error('Se encontraron '+units.length+' episodios, pero ni la fuente elegida ni AnimeParadise entregaron un vídeo reproducible en las primeras unidades. No se añadió una ficha sin reproducción.');
      const fallbackCount=fallbackByIndex.size;
      const episodesToInsert=units.map((unit,index)=>{
       const language=Array.isArray(unit.availableLanguages)&&unit.availableLanguages.length?(unit.availableLanguages.includes('sub')?'sub':unit.availableLanguages[0]):'sub';
       const fallbackUnit=fallbackByIndex.get(index);
       const fallbackQuery=fallbackUnit?'&fallbackProvider=animeparadise&fallbackUnitId='+encodeURIComponent(fallbackUnit.id):'';
       const fallbackPreference=fallbackUnit&&!primaryPlayable?'&preferFallback=1':'';
       const sourceUrl='mi-anime-sdk://'+itemProvider+'/'+encodeURIComponent(unit.id)+'?lang='+encodeURIComponent(language)+fallbackQuery+fallbackPreference;
       const displayNumber=Number.isFinite(Number(unit.number))&&Number(unit.number)>0?String(unit.number):String(index+1);
       return {series_id:'provider-'+itemProvider+'-'+rawId,episode_number:index+1,title:String(unit.title||('Episodio '+displayNumber)).slice(0,150),description:'',source_url:sourceUrl,source_type:'direct',duration_seconds:Math.max(0,Number(unit.durationSeconds??unit.duration)||0)};
      });
      const seriesId=existingSeriesId||('provider-'+itemProvider+'-'+rawId);
      const row={id:seriesId,type:'series',name:titleName,titulo:titleName,description:String(item.description||item.synopsis||'').slice(0,4000),poster:item.thumbnailUrl||item.poster||item.cover||'',genres:Array.isArray(item.genres)?item.genres.join(', '):'',rating:Number(item.rating)||0,url:''};
      const createdSeries=!existingSeriesId;
      if(createdSeries){
       const {error:insertError}=await supabase.from('series').insert(row);
       if(insertError)throw insertError;
      }
      let seasonId=null,createdSeason=false;
      try{
       const {data:existingSeason,error:seasonLookupError}=await supabase.from('anime_seasons').select('id').eq('series_id',seriesId).eq('season_number',1).limit(1);
       if(seasonLookupError)throw seasonLookupError;
       if(existingSeason?.length)seasonId=existingSeason[0].id;
       else{
        const {data:season,error:seasonError}=await supabase.from('anime_seasons').insert({series_id:seriesId,season_number:1,name:'Temporada 1',description:'Importada desde '+itemProvider}).select('id').single();
        if(seasonError)throw seasonError;
        seasonId=season.id;createdSeason=true;
       }
       const {data:seasonEpisodes,error:existingEpisodeError}=await supabase.from('anime_episodes').select('id').eq('series_id',seriesId).eq('season_id',seasonId).limit(1);
       if(existingEpisodeError)throw existingEpisodeError;
       if(seasonEpisodes?.length)throw new Error('La temporada 1 ya contiene episodios. No se duplicó la importación.');
       const episodeRows=episodesToInsert.map(ep=>({...ep,series_id:seriesId,season_id:seasonId}));
       const {error:episodeError}=await supabase.from('anime_episodes').insert(episodeRows);
       if(episodeError)throw episodeError;
      }catch(error){
       if(createdSeason&&seasonId)await supabase.from('anime_seasons').delete().eq('id',seasonId);
       if(createdSeries)await supabase.from('series').delete().eq('id',seriesId);
       throw error;
      }
      importButton.textContent='Añadido ✓';
      set(titleName+' se añadió con '+episodesToInsert.length+' episodios. '+(fallbackCount?'AnimeParadise quedó configurado como respaldo para '+fallbackCount+'.':'Se guardó la fuente elegida para resolverla al reproducir.'));
      await onImported();
      window.dispatchEvent(new CustomEvent('mi-anime:open-imported-title',{detail:{id:seriesId}}));
     }catch(error){importButton.disabled=false;set('No se pudo añadir el título: '+(error.message||'Error desconocido'),true);}
    });
    addButton(body,'Ver episodios / capítulos',async()=>{
     const button=body.querySelector('button');button.disabled=true;set('Consultando unidades de '+title.textContent+'…');
     try{
      const units=await call('anime/content',{provider:itemProvider,mediaId:item.id});
      const list=document.createElement('div');list.className='provider-units';
      (units||[]).slice(0,150).forEach(unit=>{
       const row=document.createElement('div');row.className='provider-unit-row';
       const label=document.createElement('span');label.textContent=unit.title||('Unidad '+unit.number);
       row.append(label);
       addButton(row,'Resolver fuente',async()=>{
        const resolve=row.querySelector('button');resolve.disabled=true;set('Resolviendo '+label.textContent+'…');
        try{
         let stream=null,streamProvider=itemProvider,primaryError=null;
         try{stream=await call('anime/stream',{provider:itemProvider,unitId:unit.id,language:'sub'});}
         catch(error){primaryError=error;}
         let streamList=stream?.type==='video'?stream.streams:[];
         // Si el proveedor principal (por ejemplo AllManga) no entrega enlaces,
         // localizar el mismo anime y episodio en AnimeParadise antes de rendirse.
         if(!streamList.length&&itemProvider!=='animeparadise'){
          try{
           const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
           const matches=await call('anime/search',{provider:'animeparadise',q:title.textContent});
           const wanted=normalize(title.textContent);
           const match=(matches||[]).find(candidate=>normalize(candidate.title||candidate.name)===wanted)
            ||(matches||[]).find(candidate=>{const candidateName=normalize(candidate.title||candidate.name);return candidateName&&wanted&&(candidateName.includes(wanted)||wanted.includes(candidateName));});
           if(match){
            const fallbackUnits=await call('anime/content',{provider:'animeparadise',mediaId:match.id});
            const targetNumber=Number(unit.number);
            const fallbackUnit=(fallbackUnits||[]).find(candidate=>Number(candidate.number)===targetNumber)
             ||(fallbackUnits||[])[Math.max(0,(units||[]).indexOf(unit))];
            if(fallbackUnit){
             const fallbackStream=await call('anime/stream',{provider:'animeparadise',unitId:fallbackUnit.id,language:'sub'});
             if(fallbackStream?.type==='video'&&Array.isArray(fallbackStream.streams)&&fallbackStream.streams.length){
              stream=fallbackStream;streamList=fallbackStream.streams;streamProvider='animeparadise';
              set('AllManga no entregó enlaces. Se encontró el episodio equivalente en AnimeParadise.');
             }
            }
           }
          }catch(fallbackError){console.info('AnimeParadise no pudo resolver el episodio alternativo:',fallbackError.message);}
         }
         if(!streamList.length&&primaryError)throw new Error(primaryError.message+'; AnimeParadise tampoco encontró una fuente alternativa.');
         if(stream?.type==='manga'){const pages=stream.pages?.imageUrls||[];const reader=document.createElement('div');reader.className='provider-manga-reader';pages.slice(0,40).forEach((src,index)=>{const image=document.createElement('img');image.loading='lazy';image.alt='Página '+(index+1);const headers=stream.pages.headers||{};const encoded=btoa(unescape(encodeURIComponent(JSON.stringify(headers))));image.src='/api/media-proxy?url='+encodeURIComponent(src)+'&h='+encodeURIComponent(encoded);image.style.cssText='display:block;width:100%;height:auto;margin:10px auto';reader.append(image);});row.append(reader);set('Capítulo listo: '+pages.length+' páginas. Se muestran hasta 40 en esta vista.');return;}
         if(!streamList.length){set('El proveedor no devolvió fuentes para esta unidad.',true);return;}
         const options=document.createElement('div');options.className='provider-stream-options';
         streamList.forEach(candidate=>{
          const host=(()=>{try{return new URL(candidate.sourceUrl).hostname;}catch{return 'Fuente externa';}})();
          const sourceButton=addButton(options,[candidate.quality||'Auto',candidate.isHLS?'HLS':'Vídeo',host].join(' · '),()=>{
           const headers=candidate.headers||{};const encoded=btoa(unescape(encodeURIComponent(JSON.stringify(headers))));const proxy='/api/media-proxy?url='+encodeURIComponent(candidate.sourceUrl)+'&h='+encodeURIComponent(encoded)+(candidate.isHLS?'&format=hls':'');window.dispatchEvent(new CustomEvent('mi-anime:play-provider-source',{detail:{url:proxy,title:title.textContent+' · '+label.textContent,provider:streamProvider,headers:{}}}));
          });
          sourceButton.title=Object.keys(candidate.headers||{}).length?'La fuente requiere cabeceras del proveedor; puede necesitar proxy.':'Abrir en el reproductor de Mi Anime';
         });
         row.append(options);set(streamList.length+' fuente(s) encontradas. Comprueba la compatibilidad de cada una.');
        }catch(error){set('No se pudo resolver la fuente: '+error.message,true);}finally{resolve.disabled=false;}
       });
       list.append(row);
      });
      if(!units?.length){set('No se encontraron episodios o capítulos.',true);return;}
      body.append(list);button.textContent='Unidades cargadas';button.disabled=true;set(units.length+' unidades encontradas.');
     }catch(error){set('No se pudieron cargar las unidades: '+error.message,true);button.disabled=false;}
    });
    card.append(body);results.append(card);
   });
   set(items.length+' títulos encontrados.');
  }catch(error){if(error.name!=='AbortError')set('Error al buscar en '+provider+': '+error.message,true);}
  finally{searchButton.disabled=false;}
 });
}
