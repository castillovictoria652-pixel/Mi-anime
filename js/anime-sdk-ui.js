const API='/api/anime/';
const $=(tag,attrs={},text='')=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='class')n.className=v;else if(k==='type'||k==='placeholder'||k==='aria-label')n.setAttribute(k,v);else n[k]=v;}if(text)n.textContent=text;return n;};
async function api(path,params={},signal){const u=new URL(API+path,location.origin);for(const [k,v] of Object.entries(params))if(v!==undefined&&v!==null&&v!=='')u.searchParams.set(k,String(v));const r=await fetch(u,{signal,headers:{accept:'application/json'}});const data=await r.json();if(!r.ok)throw new Error(data.error||'Error HTTP '+r.status);return data;}
export function initAnimeSdkUI(){
 const host=document.getElementById('adminDiscovery');if(!host||host.querySelector('#animeSdkPanel'))return;
 const panel=$('section',{id:'animeSdkPanel',class:'anime-sdk-panel'});
 const title=$('h3',{},'Proveedores de anime y manga');
 const note=$('p',{class:'muted'},'Busca en AllManga, Gogoanime y MangaDex; consulta metadatos AniList/MAL y resuelve capítulos. Los enlaces se muestran para reproducción y revisión.');
 const controls=$('div',{class:'discovery-controls'});
 const kind=$('select');[['anime','Anime'],['manga','Manga']].forEach(([v,l])=>kind.append($('option',{value:v},l)));
 const provider=$('select');[['allmanga','AllManga'],['gogoanime','Gogoanime'],['mangadex','MangaDex']].forEach(([v,l])=>provider.append($('option',{value:v},l)));
 kind.addEventListener('change',()=>{provider.value=kind.value==='manga'?'mangadex':'allmanga';});
 const query=$('input',{type:'search',placeholder:'Buscar título…','aria-label':'Buscar anime o manga'});
 const search=$('button',{type:'button',class:'primary'},'Buscar proveedor');
 const browse=$('select');[['trending','Tendencias'],['seasonal','Temporada actual'],['top','Mejor valorados']].forEach(([v,l])=>browse.append($('option',{value:v},l)));
 const catalog=$('select');[['anilist','AniList'],['mal','MyAnimeList']].forEach(([v,l])=>catalog.append($('option',{value:v},l)));
 const browseBtn=$('button',{type:'button',class:'secondary'},'Explorar catálogo');
 controls.append(kind,provider,query,search,catalog,browse,browseBtn);
 const status=$('p',{class:'notice','aria-live':'polite'});
 const results=$('div',{class:'anime-sdk-results'});
 const bloggerBox=$('div',{class:'discovery-controls'});
 const bloggerUrl=$('input',{type:'url',placeholder:'URL pública Blogger video.g…','aria-label':'URL de Blogger'});
 const bloggerBtn=$('button',{type:'button',class:'secondary'},'Extraer enlace Blogger');
 bloggerBox.append(bloggerUrl,bloggerBtn);
 const bloggerResult=$('pre',{class:'diagnostics-summary'});
 panel.append(title,note,controls,status,results,$('h4',{},'Extractor Blogger'),bloggerBox,bloggerResult);
 host.append(panel);
 let controller=null, selected=null;
 const say=(s,bad=false)=>{status.textContent=s;status.classList.toggle('error',bad);};
 const renderList=(items,onChoose)=>{results.replaceChildren();(Array.isArray(items)?items:[]).forEach((item,i)=>{const card=$('article',{class:'metadata-card'});const body=$('div',{class:'metadata-card-body'});const h=$('h4',{},item.title||item.name||item.id||'Resultado '+(i+1));const meta=$('p',{class:'muted'},[item.providerId,item.catalogType,item.format,item.year].filter(Boolean).join(' · '));const btn=$('button',{type:'button',class:'secondary'},'Ver episodios/capítulos');btn.addEventListener('click',()=>onChoose(item));body.append(h,meta,btn);card.append(body);results.append(card);});if(!items?.length)say('No se encontraron resultados.');};
 async function searchProvider(){controller?.abort();controller=new AbortController();selected=null;results.replaceChildren();say('Buscando…');try{const p=kind.value==='manga'?'mangadex':provider.value;const items=await api('search',{provider:p,q:query.value},controller.signal);renderList(items,item=>loadUnits(p,item));say(items.length+' resultados.');}catch(e){if(e.name!=='AbortError')say(e.message,true);}}
 async function loadUnits(p,item,metaMode=false){selected={provider:p,item,metaMode};say('Cargando episodios/capítulos…');try{const units=metaMode?await api('meta/content',{catalog:catalog.value,id:item.id?.includes(':')?item.id:(catalog.value==='anilist'?'anilist:':'mal:anime:')+item.id,provider:p}):await api('content',{provider:p,mediaId:item.id});results.replaceChildren();const heading=$('h4',{},item.title||item.name||'Contenido');results.append(heading);(units||[]).forEach(unit=>{const row=$('div',{class:'admin-row'});const label=$('span',{},(unit.number??'')+' '+(unit.title||unit.name||unit.id));const btn=$('button',{type:'button',class:'primary'},kind.value==='manga'?'Ver páginas':'Resolver stream');btn.addEventListener('click',()=>resolveUnit(p,unit));row.append(label,btn);results.append(row);});say((units||[]).length+' episodios/capítulos disponibles.');}catch(e){say(e.message,true);}}
 async function resolveUnit(p,unit){say('Resolviendo…');try{const result=selected?.metaMode?await api('meta/stream',{catalog:catalog.value,id:selected.item.id?.includes(':')?selected.item.id:(catalog.value==='anilist'?'anilist:':'mal:anime:')+selected.item.id,provider:p,episode:unit.number||unit.episodeNumber||1,language:'sub'}):await api('stream',{provider:p,unitId:unit.id,language:'sub'});results.querySelectorAll('.resolved-result').forEach(n=>n.remove());const box=$('div',{class:'resolved-result'});if(result.type==='manga'){const pages=result.pages?.imageUrls||[];box.append($('h4',{},pages.length+' páginas de manga'));pages.forEach((src,i)=>{const img=$('img',{loading:'lazy',alt:'Página '+(i+1)});img.src=src;img.style.maxWidth='100%';img.style.height='auto';box.append(img);});}else{box.append($('h4',{},'Fuentes de reproducción'));(result.streams||[]).forEach((stream,i)=>{const src=stream.sourceUrl||stream.url||'';const link=$('a',{target:'_blank',rel:'noopener noreferrer'},(stream.quality||'Fuente')+' · '+(stream.isHLS?'HLS':'Video'));link.href=src||'#';box.append(link);const play=$('button',{type:'button',class:'primary'},'Reproducir aquí');play.addEventListener('click',()=>window.dispatchEvent(new CustomEvent('mianime:play-resolved',{detail:{url:src,title:selected?.item?.title||selected?.item?.name||unit.title||'Anime',headers:stream.headers||{},subtitles:stream.subtitles||[]}})));box.append(play,$('br'));});}results.append(box);say('Resolución completada.');}catch(e){say(e.message,true);}}
 async function browseCatalog(){controller?.abort();controller=new AbortController();say('Consultando catálogo…');try{const items=await api('meta/browse',{catalog:catalog.value,kind:browse.value,catalogType:'ANIME',perPage:18},controller.signal);renderList(items,item=>loadUnits(provider.value,item,true));say('Catálogo cargado.');}catch(e){say(e.message,true);}}
 search.addEventListener('click',searchProvider);query.addEventListener('keydown',e=>{if(e.key==='Enter')searchProvider();});browseBtn.addEventListener('click',browseCatalog);
 bloggerBtn.addEventListener('click',async()=>{bloggerResult.textContent='Extrayendo…';try{const data=await api('extract/blogger',{url:bloggerUrl.value});bloggerResult.textContent=JSON.stringify(data,null,2);}catch(e){bloggerResult.textContent=e.message;}});
 provider.value='allmanga';
}
