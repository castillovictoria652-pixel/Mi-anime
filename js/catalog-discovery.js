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
 const body={query,variables};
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
 async function runMangaSearch(term){const clean=String(term||'').trim();if(clean.length<2){setStatus('Escribe al menos dos caracteres para buscar manga.',true);return;}activeRequestController?.abort();const controller=new AbortController();activeRequestController=controller;searchButton.disabled=true;if(mangaButton)mangaButton.disabled=true;setStatus('Buscando manga en MangaDex…');results.replaceChildren();try{const response=await fetch(CATALOG_ENDPOINT+'?source=mangadex&mode=search&q='+encodeURIComponent(clean),{signal:controller.signal,headers:{accept:'application/json'}});if(!response.ok)throw new Error('HTTP '+response.status);const payload=await response.json();const items=(payload.data||[]).map(entry=>{const attrs=entry.attributes||{},cover=(entry.relationships||[]).find(rel=>rel.type==='cover_art')?.attributes?.fileName;const title=attrs.title?.en||Object.values(attrs.title||{})[0]||'Sin título';return {source:'MangaDex',sourceId:entry.id,name:title,description:attrs.description?.en||'',poster:cover?'https://uploads.mangadex.org/covers/'+entry.id+'/'+cover+'.256.jpg':'',genres:(attrs.tags||[]).map(tag=>tag.attributes?.name?.en).filter(Boolean),rating:0,episodes:null,year:attrs.year||null,format:'MANGA',catalogType:'MANGA'};});render(items);setStatus(items.length+' mangas encontrados en MangaDex.');}catch(error){if(!controller.signal.aborted)setStatus('No se pudo consultar MangaDex: '+error.message,true);}finally{if(activeRequestController===controller){activeRequestController=null;searchButton.disabled=false;if(mangaButton)mangaButton.disabled=false;}}}
 document.querySelectorAll('[data-metadata-browse]').forEach(button=>button.addEventListener('click',()=>browse(button.dataset.metadataBrowse)));
}
