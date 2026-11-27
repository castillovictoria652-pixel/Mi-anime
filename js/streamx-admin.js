(()=> {
 'use strict';
 const BASE='https://api.streamx.qzz.io';
 const $=id=>document.getElementById(id);
 const status=$('streamxStatus'),results=$('streamxResults');
 const searchInput=$('streamxSearch'),typeSelect=$('streamxType');
 if(!status||!results||!searchInput||!typeSelect)return;
 const cache=new Map();
 let activeController=null,requestNumber=0,selectedItem=null;
 const make=(tag,cls,text)=>{
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text!==undefined)el.textContent=text;
  return el;
 };
 const titleOf=item=>String(item.name||item.title||item.originalName||item.original_title||'Título sin nombre').trim();
 const descriptionOf=item=>String(item.description||item.overview||item.plot||item.synopsis||'').trim();
 const posterOf=item=>item.poster||item.images?.poster?.medium||item.posterUrl||item.images?.poster||'';
 const idOf=item=>String(item.id||item.imdb_id||item.imdbId||'');
 const normalise=data=>{
  if(Array.isArray(data))return data;
  for(const key of ['metas','results','media','data'])if(Array.isArray(data?.[key]))return data[key];
  return [];
 };
 const setStatus=(message,error=false)=>{
  status.textContent=message;
  status.classList.toggle('error',error);
  status.classList.toggle('success',!error&&!!message);
 };
 const translate=async value=>{
  const source=String(value||'').trim();if(!source)return '';
  if(cache.has(source))return cache.get(source);
  try{
   const url='https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q='+encodeURIComponent(source);
   const response=await fetch(url,{headers:{Accept:'application/json'}});
   if(!response.ok)throw new Error('translation unavailable');
   const data=await response.json();
   const result=Array.isArray(data?.[0])?data[0].map(part=>part?.[0]||'').join('').trim():source;
   cache.set(source,result||source);return result||source;
  }catch(_){cache.set(source,source);return source;}
 };
 function selectImport(item,button){
  const title=titleOf(item);
  if(!title||title==='Título sin nombre'){setStatus('StreamX no devolvió un título válido.',true);return;}
  selectedItem=item;
  document.querySelectorAll('.streamx-import-button').forEach(b=>b.classList.remove('is-selected'));
  button?.classList.add('is-selected');
  window.dispatchEvent(new CustomEvent('mi-anime:import-title',{detail:{
   title,source:'StreamX',streamxId:idOf(item),description:descriptionOf(item),poster:posterOf(item)
  }}));
  setStatus('Importación preparada para «'+title+'». Se abrió Importar episodios para buscar fuentes y revisar los capítulos antes de guardarlos.');
 }
 function render(items,type){
  results.replaceChildren();
  const count=$('streamxResultCount');if(count)count.textContent=items.length+' resultados';
  if(!items.length){
   const empty=make('div','streamx-empty');
   empty.append(make('span','streamx-empty-icon','⌕'),make('h4','','No encontramos resultados'),make('p','muted','Prueba con otro nombre o cambia el tipo de contenido.'));
   results.append(empty);return;
  }
  const fragment=document.createDocumentFragment();
  items.forEach((item,index)=>{
   const card=make('article','streamx-card');
   const art=make('div','streamx-art');
   const poster=posterOf(item);
   if(typeof poster==='string'&&poster){
    const img=make('img','streamx-poster');img.src=poster;img.alt='Portada de '+titleOf(item);img.loading='lazy';
    img.onerror=()=>{img.remove();art.classList.add('no-poster');art.append(make('span','streamx-poster-fallback','MI ANIME'));};
    art.append(img);
   }else{art.classList.add('no-poster');art.append(make('span','streamx-poster-fallback','MI ANIME'));}
   const typeLabel=type==='movie'?'PELÍCULA':type==='series'?'SERIE':'ANIME';
   art.append(make('span','streamx-type-badge',typeLabel));
   const body=make('div','streamx-card-body');
   const heading=make('h4','streamx-card-title','Traduciendo título…');
   const year=item.year||item.releaseInfo||item.release_date||item.first_air_date||'';
   const rating=item.imdbRating||item.rating||item.vote_average||'';
   const meta=make('p','streamx-card-meta',[year,typeLabel,rating?'★ '+rating:''].filter(Boolean).join(' · '));
   const desc=make('p','streamx-card-description',descriptionOf(item)||'Sin sinopsis disponible.');
   const actions=make('div','streamx-card-actions');
   if(type==='anime'){
    const importRow=make('div','streamx-import-row');
    const importBtn=make('button','primary streamx-import-button','＋ IMPORTAR ANIME');
    importBtn.type='button';
    importBtn.setAttribute('aria-label','Importar '+titleOf(item));
    importBtn.style.cssText='display:flex!important;visibility:visible!important;opacity:1!important;width:100%;min-height:44px;align-items:center;justify-content:center;position:relative;z-index:5;';
    importBtn.addEventListener('click',()=>selectImport(item,importBtn));
    importRow.append(importBtn);
    card.append(art,body,importRow);
   }else{
    const note=make('span','streamx-import-note','Metadatos disponibles · sin enlaces de reproducción');
    actions.append(note);
    card.append(art,body);
   }
   const previewBtn=make('button','secondary streamx-preview-button','Vista previa');
   previewBtn.type='button';previewBtn.setAttribute('aria-expanded','false');
   const preview=make('div','streamx-expanded-preview');preview.hidden=true;
   const previewText=make('p','muted',descriptionOf(item)||'StreamX no proporcionó una sinopsis para este título.');
   const idText=make('small','streamx-id','ID de StreamX: '+(idOf(item)||'No disponible'));
   const previewImport=make('button','primary streamx-preview-import-button','＋ IMPORTAR');
   previewImport.type='button';
   previewImport.setAttribute('aria-label','Importar '+titleOf(item));
   previewImport.addEventListener('click',()=>selectImport(item,previewImport));
   preview.append(make('b','','Información del título'),previewText,idText,previewImport);
   previewBtn.addEventListener('click',async()=>{
    const opening=preview.hidden;preview.hidden=!opening;
    previewBtn.textContent=opening?'Cerrar vista previa':'Vista previa';
    previewBtn.setAttribute('aria-expanded',String(opening));
    if(opening&&descriptionOf(item))previewText.textContent=await translate(descriptionOf(item));
   });
   actions.append(previewBtn);
   body.append(heading,meta,desc,actions,preview);
   fragment.append(card);
   translate(item.title_es||item.name_es||item.localizedTitle||titleOf(item)).then(value=>{heading.textContent=value||titleOf(item);});
  });
  results.append(fragment);
 }
 async function request(path,type){
  const current=++requestNumber;
  activeController?.abort();activeController=new AbortController();
  results.replaceChildren();
  const count=$('streamxResultCount');if(count)count.textContent='Consultando…';
  setStatus('Conectando con StreamX y consultando el catálogo…');
  const loading=make('div','streamx-loading');loading.append(make('span','streamx-spinner'),make('span','','Buscando títulos…'));results.append(loading);
  try{
   const response=await fetch(BASE+path,{signal:activeController.signal,headers:{Accept:'application/json'}});
   if(!response.ok)throw new Error('HTTP '+response.status);
   const data=await response.json();
   if(data?.ok===false)throw new Error(data.error||'La API devolvió un error.');
   if(current!==requestNumber)return;
   const items=normalise(data);render(items,type);
   setStatus(items.length+' resultado(s) recibidos desde StreamX. '+(type==='anime'?'Pulsa «Importar anime» para buscar episodios y revisar las fuentes.':'StreamX aporta metadatos, no enlaces directos de reproducción.'));
  }catch(error){
   if(error.name==='AbortError')return;
   if(current!==requestNumber)return;
   results.replaceChildren();
   const err=make('div','streamx-empty streamx-error-state');
   err.append(make('span','streamx-empty-icon','!'),make('h4','','No se pudo consultar StreamX'),make('p','muted',(error?.message||'Error de conexión')+'. Inténtalo de nuevo.'));
   results.append(err);setStatus('Error al consultar StreamX: '+(error?.message||'conexión no disponible'),true);
   if(count)count.textContent='Sin resultados';
  }
 }
 function search(){
  const q=searchInput.value.trim(),type=typeSelect.value;
  if(!q){setStatus('Escribe el nombre del título que quieres buscar.',true);searchInput.focus();return;}
  request(type==='anime'?'/anime/search?q='+encodeURIComponent(q):'/search?q='+encodeURIComponent(q)+'&type='+encodeURIComponent(type),type);
 }
 $('streamxSearchButton')?.addEventListener('click',search);
 searchInput.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();search();}});
 typeSelect.addEventListener('change',()=>{
  const placeholder=typeSelect.value==='anime'?'Ej. Naruto, Frieren, Jujutsu Kaisen':typeSelect.value==='series'?'Ej. Breaking Bad, The Last of Us':'Ej. Batman, Interstellar';
  searchInput.placeholder=placeholder;
 });
 document.querySelectorAll('[data-streamx-trending]').forEach(button=>button.addEventListener('click',()=>{
  typeSelect.value=button.dataset.streamxTrending;request('/trending/'+button.dataset.streamxTrending+'?limit=30',button.dataset.streamxTrending);
 }));
 document.querySelectorAll('[data-streamx-catalog]').forEach(button=>button.addEventListener('click',()=>{
  typeSelect.value=button.dataset.streamxCatalog;request('/catalog/'+button.dataset.streamxCatalog+'/top?skip=0',button.dataset.streamxCatalog);
 }));
 document.querySelectorAll('[data-streamx-type]').forEach(button=>button.addEventListener('click',()=>{
  typeSelect.value=button.dataset.streamxType;typeSelect.dispatchEvent(new Event('change'));
  document.querySelectorAll('[data-streamx-type]').forEach(b=>b.classList.toggle('active',b===button));
  searchInput.focus();
 }));
})();