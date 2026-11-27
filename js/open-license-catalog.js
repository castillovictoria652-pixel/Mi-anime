import { archiveSearch } from '../archive-org-source/archive-org-source.js';

export function initOpenLicenseCatalog({supabase=null,canPublish=()=>false,onPublished=()=>{}}={}){
 const section=document.getElementById('openCatalogSection');
 const search=document.getElementById('openCatalogSearch');
 const kind=document.getElementById('openCatalogKind');
 const button=document.getElementById('openCatalogSearchButton');
 const status=document.getElementById('openCatalogStatus');
 const grid=document.getElementById('openCatalogGrid');
 if(!section||!search||!kind||!button||!status||!grid)return;
 let controller=null;
 const setStatus=(message,error=false)=>{status.textContent=message;status.classList.toggle('error',error);};
 async function publishAnime(item,buttonElement){
  if(!supabase||!canPublish()){setStatus('Inicia sesión como administrador para publicar anime.',true);return;}
  buttonElement.disabled=true;buttonElement.textContent='Publicando…';
  let seriesId=null,seasonId=null;
  try{
   const duplicate=await supabase.from('series').select('id').eq('name',item.title).eq('media_category','anime').maybeSingle();
   if(duplicate.error)throw duplicate.error;
   if(duplicate.data?.id){setStatus('Este anime ya está publicado en Mi Anime.');buttonElement.textContent='Ya publicado';return;}
   const titleRow={
    type:'series',media_category:'anime',name:item.title,titulo:item.title,
    description:item.description||'Contenido alojado en Internet Archive.',
    poster:item.thumbnailUrl,genres:'Anime, Animación',rating:0,url:item.page
   };
   const created=await supabase.from('series').insert(titleRow).select('id').single();
   if(created.error)throw created.error;
   seriesId=created.data.id;
   const season=await supabase.from('anime_seasons').insert({
    series_id:String(seriesId),season_number:1,name:'Temporada 1',
    description:'Contenido publicado desde Archive.org. Identificador: '+item.id
   }).select('id').single();
   if(season.error)throw season.error;
   seasonId=season.data.id;
   const episode=await supabase.from('anime_episodes').insert({
    series_id:String(seriesId),season_id:String(seasonId),episode_number:1,
    title:item.title,description:item.description||'',
    source_url:item.video,source_type:'direct',duration_seconds:0,
    subtitle_url:null,subtitle_language:'es'
   });
   if(episode.error)throw episode.error;
   buttonElement.textContent='Publicado ✓';
   setStatus('Anime publicado en Mi Anime con su vídeo directo y licencia verificada.');
   await onPublished();
  }catch(error){
   if(seasonId)await supabase.from('anime_seasons').delete().eq('id',seasonId);
   if(seriesId)await supabase.from('series').delete().eq('id',seriesId);
   setStatus('No se pudo publicar el anime: '+(error?.message||error),true);
   buttonElement.disabled=false;buttonElement.textContent='＋ Publicar anime';
  }
 }
 function render(items){
  grid.replaceChildren();
  if(!items.length){setStatus('No encontramos títulos con licencia abierta y un archivo de vídeo compatible. Prueba otro término.');return;}
  const fragment=document.createDocumentFragment();
  items.forEach(item=>{
   const card=document.createElement('article');card.className='open-catalog-card';
   const poster=document.createElement('img');poster.loading='lazy';poster.alt='';poster.src=item.thumbnailUrl;poster.onerror=()=>{poster.hidden=true;};
   const body=document.createElement('div');body.className='open-catalog-card-body';
   const title=document.createElement('h3');title.textContent=item.title;
   const kindLabel=item.kind==='anime'?'Anime':item.kind==='tv'?'TV clásica':'Película';
   const meta=document.createElement('p');meta.className='muted';meta.textContent=[item.year,kindLabel,item.fileName].filter(Boolean).join(' · ');
   const description=document.createElement('p');description.className='open-catalog-description';description.textContent=item.description.slice(0,230)||'Sin descripción disponible.';
   const license=document.createElement('a');license.href=item.license.url;license.target='_blank';license.rel='noopener noreferrer';license.className='open-catalog-license';license.textContent=item.license.label+' · ver licencia';
   const original=document.createElement('a');original.href=item.page;original.target='_blank';original.rel='noopener noreferrer';original.textContent='Página original de Archive.org';
   const actions=document.createElement('div');actions.className='open-catalog-actions';
   const play=document.createElement('button');play.type='button';play.className='primary';play.textContent='▶ Reproducir vídeo';
   play.addEventListener('click',()=>window.dispatchEvent(new CustomEvent('mi-anime:play-provider-source',{detail:{title:item.title,url:item.video,player:'mi-player'}})));
   actions.append(play);
   if(item.kind==='anime'){
    const publish=document.createElement('button');publish.type='button';publish.className='secondary';publish.textContent='＋ Publicar anime';
    publish.disabled=!canPublish();publish.title=publish.disabled?'Solo el administrador puede publicar contenido.':'Publicar este anime en el catálogo de Mi Anime.';
    publish.addEventListener('click',()=>publishAnime(item,publish));actions.append(publish);
   }
   body.append(title,meta,description,license,original,actions);card.append(poster,body);fragment.append(card);
  });
  grid.append(fragment);setStatus(items.length+' resultados con vídeo compatible y licencia abierta verificada. Los resultados de anime pueden publicarse desde la cuenta administradora.');
 }
 async function searchCatalog(){
  controller?.abort();controller=new AbortController();const signal=controller.signal;
  const term=String(search.value||'').trim().slice(0,100);button.disabled=true;grid.replaceChildren();
  setStatus(kind.value==='anime'?'Buscando anime con licencia abierta y comprobando archivos de vídeo…':'Buscando títulos abiertos y comprobando sus archivos de vídeo…');
  try{
   const items=await archiveSearch(term,signal,kind.value);
   if(!signal.aborted)render(items.slice(0,24));
  }catch(error){if(!signal.aborted)setStatus('No se pudo consultar el catálogo: '+error.message,true);}
  finally{if(controller?.signal===signal){controller=null;button.disabled=false;}}
 }
 button.addEventListener('click',searchCatalog);
 search.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();searchCatalog();}});
 kind.addEventListener('change',searchCatalog);
 searchCatalog();
}
