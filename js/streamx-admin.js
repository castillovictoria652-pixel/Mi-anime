(()=>{
 const BASE='https://api.streamx.qzz.io';
 const $=id=>document.getElementById(id);
 const status=$('streamxStatus'),results=$('streamxResults');
 if(!status||!results)return;
 const cache=new Map();
 const make=(tag,cls,text)=>{
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
 };
 function normalise(data){
  if(Array.isArray(data))return data;
  if(Array.isArray(data?.metas))return data.metas;
  if(Array.isArray(data?.results))return data.results;
  if(Array.isArray(data?.media))return data.media;
  if(Array.isArray(data?.data))return data.data;
  return [];
 }
 function spanishField(item,keys){
  for(const key of keys){const value=item?.[key];if(typeof value==='string'&&value.trim())return value.trim();}
  if(typeof item?.titles?.es==='string'&&item.titles.es.trim())return item.titles.es.trim();
  return '';
 }
 async function toSpanish(value){
  const source=String(value??'').trim();
  if(!source)return '';
  if(cache.has(source))return cache.get(source);
  try{
   const url='https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q='+encodeURIComponent(source);
   const response=await fetch(url,{headers:{Accept:'application/json'}});
   if(!response.ok)throw new Error('translation unavailable');
   const data=await response.json();
   const translated=Array.isArray(data?.[0])?data[0].map(part=>part?.[0]||'').join('').trim():'';
   const result=translated||source;cache.set(source,result);return result;
  }catch(_){cache.set(source,source);return source;}
 }
 function itemTitle(item){return String(item.name||item.title||item.originalName||item.original_title||'Título sin nombre').trim();}
 function itemDescription(item){return String(item.description||item.overview||item.plot||item.synopsis||'').trim();}
 function requestImport(item){
  const title=itemTitle(item);
  if(!title||title==='Título sin nombre'){status.textContent='StreamX no devolvió un título válido para importar.';return;}
  window.dispatchEvent(new CustomEvent('mi-anime:import-title',{detail:{title,source:'StreamX',streamxId:String(item.id||item.imdb_id||item.imdbId||''),description:itemDescription(item),poster:item.poster||item.images?.poster?.medium||item.posterUrl||''}}));
  status.textContent='Buscando episodios de '+title+' en las fuentes disponibles. Selecciona un resultado y revisa sus capítulos antes de pulsar Importar.';
 }
 async function render(items,type){
  results.replaceChildren();
  if(!items.length){results.append(make('p','muted','No se encontraron títulos.'));return;}
  const cards=items.map(item=>{
   const card=make('article','metadata-card');
   const poster=item.poster||item.images?.poster?.medium||item.posterUrl||item.images?.poster||'';
   if(poster&&typeof poster==='string'){
    const img=make('img','metadata-poster');img.src=poster;img.alt='Portada de '+itemTitle(item);img.loading='lazy';img.onerror=()=>img.remove();card.append(img);
   }
   const body=make('div','metadata-copy');
   const title=make('h4','','Traduciendo título…');body.append(title);
   const year=item.year||item.releaseInfo||item.release_date||'';
   const rating=item.imdbRating||item.rating||item.vote_average||'';
   const meta=[year,type==='movie'?'Película':type==='series'?'Serie':'Anime',rating?'★ '+rating:''].filter(Boolean).join(' · ');
   if(meta)body.append(make('small','muted',String(meta)));
   const sourceDescription=itemDescription(item);
   const preview=make('div','streamx-preview-details');
   preview.hidden=true;
   const previewTitle=make('h5','','Vista previa');
   const previewDescription=make('p','muted',sourceDescription||'StreamX no proporcionó una sinopsis para este título.');
   const details=make('p','muted','ID de StreamX: '+String(item.id||item.imdb_id||item.imdbId||'No disponible'));
   preview.append(previewTitle,previewDescription,details);
   if(type==='anime'){
    const previewImportButton=make('button','primary','Importar anime');
    previewImportButton.type='button';
    previewImportButton.addEventListener('click',()=>requestImport(item));
    preview.append(previewImportButton);
   }
   const actions=make('div','discovery-actions');
   if(type==='anime'){
    const cardImportButton=make('button','primary streamx-import-button','Importar anime');
    cardImportButton.type='button';
    cardImportButton.addEventListener('click',()=>requestImport(item));
    actions.append(cardImportButton);
   }
   const previewButton=make('button','secondary','Previsualizar');
   previewButton.type='button';
   previewButton.setAttribute('aria-expanded','false');
   previewButton.addEventListener('click',async()=>{
    const opening=preview.hidden;
    preview.hidden=!opening;
    previewButton.textContent=opening?'Cerrar vista previa':'Previsualizar';
    previewButton.setAttribute('aria-expanded',String(opening));
    if(opening&&sourceDescription)previewDescription.textContent=await toSpanish(sourceDescription);
   });
   actions.append(previewButton);
   body.append(actions,preview);
   card._title=title;
   card._sourceTitle=spanishField(item,['title_es','name_es','localizedTitle','spanishTitle'])||itemTitle(item);
   card.append(body);results.append(card);return card;
  });
  let completed=0;
  async function worker(){
   while(completed<cards.length){
    const card=cards[completed++];
    card._title.textContent=await toSpanish(card._sourceTitle)||card._sourceTitle;
   }
  }
  await Promise.all(Array.from({length:Math.min(5,cards.length)},worker));
 }
 async function request(path,type){
  status.textContent='Consultando StreamX…';results.replaceChildren();
  try{
   const response=await fetch(BASE+path,{headers:{Accept:'application/json'}});
   if(!response.ok)throw new Error('HTTP '+response.status);
   const data=await response.json();
   if(data?.ok===false)throw new Error(data.error||'La API devolvió un error.');
   const items=normalise(data);
   await render(items,type);
   status.textContent='StreamX respondió correctamente · '+items.length+' resultado(s). Abre Previsualizar para revisar cada título. En anime, Importar anime busca sus episodios en los proveedores disponibles.';
  }catch(error){status.textContent='No se pudo consultar StreamX: '+(error?.message||'Error de conexión')+'. Comprueba tu conexión e inténtalo de nuevo.';}
 }
 function search(){
  const input=$('streamxSearch'),q=input?.value.trim();
  if(!q){status.textContent='Escribe el nombre de una película, serie o anime.';return;}
  const type=$('streamxType').value;
  request(type==='anime'?'/anime/search?q='+encodeURIComponent(q):'/search?q='+encodeURIComponent(q)+'&type='+type,type);
 }
 $('streamxSearchButton')?.addEventListener('click',search);
 $('streamxSearch')?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();search();}});
 document.querySelectorAll('[data-streamx-trending]').forEach(button=>button.addEventListener('click',()=>request('/trending/'+button.dataset.streamxTrending+'?limit=30',button.dataset.streamxTrending)));
 document.querySelectorAll('[data-streamx-catalog]').forEach(button=>button.addEventListener('click',()=>request('/catalog/'+button.dataset.streamxCatalog+'/top?skip=0',button.dataset.streamxCatalog)));
})();