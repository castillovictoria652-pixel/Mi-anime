import { archiveSearch } from '../archive-org-source/archive-org-source.js';

export function initOpenLicenseCatalog(){
 const section=document.getElementById('openCatalogSection');
 const search=document.getElementById('openCatalogSearch');
 const kind=document.getElementById('openCatalogKind');
 const button=document.getElementById('openCatalogSearchButton');
 const status=document.getElementById('openCatalogStatus');
 const grid=document.getElementById('openCatalogGrid');
 if(!section||!search||!kind||!button||!status||!grid)return;
 let controller=null;
 const setStatus=(message,error=false)=>{status.textContent=message;status.classList.toggle('error',error);};
 function render(items){
  grid.replaceChildren();
  if(!items.length){setStatus('No encontramos títulos con licencia abierta y vídeo compatible. Prueba otra búsqueda.');return;}
  const fragment=document.createDocumentFragment();
  items.forEach(item=>{
   const card=document.createElement('article');card.className='open-catalog-card';
   const poster=document.createElement('img');poster.loading='lazy';poster.alt='';poster.src=item.thumbnailUrl;poster.onerror=()=>{poster.hidden=true;};
   const body=document.createElement('div');body.className='open-catalog-card-body';
   const title=document.createElement('h3');title.textContent=item.title;
   const meta=document.createElement('p');meta.className='muted';meta.textContent=[item.year,kind.value==='tv'?'TV clásica':'Película'].filter(Boolean).join(' · ');
   const description=document.createElement('p');description.className='open-catalog-description';description.textContent=item.description.slice(0,230)||'Sin descripción disponible.';
   const license=document.createElement('a');license.href=item.license.url;license.target='_blank';license.rel='noopener noreferrer';license.className='open-catalog-license';license.textContent=item.license.label+' · ver licencia';
   const original=document.createElement('a');original.href=item.page;original.target='_blank';original.rel='noopener noreferrer';original.textContent='Página original de Archive.org';
   const play=document.createElement('button');play.type='button';play.className='primary';play.textContent='▶ Reproducir vídeo';
   play.addEventListener('click',()=>window.dispatchEvent(new CustomEvent('mi-anime:play-provider-source',{detail:{title:item.title,url:item.video,player:'mi-player'}})));
   body.append(title,meta,description,license,original,play);card.append(poster,body);fragment.append(card);
  });
  grid.append(fragment);setStatus(items.length+' títulos con vídeo compatible encontrados. La licencia se muestra en cada ficha.');
 }
 async function searchCatalog(){
  controller?.abort();controller=new AbortController();const signal=controller.signal;
  const term=String(search.value||'').trim().slice(0,100);button.disabled=true;grid.replaceChildren();
  setStatus('Buscando títulos abiertos y comprobando sus archivos de vídeo…');
  try{
   const items=await archiveSearch(term,signal,kind.value);
   if(!signal.aborted)render(items.slice(0,12));
  }catch(error){if(!signal.aborted)setStatus('No se pudo consultar el catálogo: '+error.message,true);}
  finally{if(controller?.signal===signal){controller=null;button.disabled=false;}}
 }
 button.addEventListener('click',searchCatalog);
 search.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();searchCatalog();}});
 kind.addEventListener('change',searchCatalog);
 searchCatalog();
}
