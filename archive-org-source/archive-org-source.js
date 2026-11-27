/*
 * Fuente Archive.org para películas, televisión clásica y anime con licencias abiertas.
 * Solo publica archivos de vídeo reales (MP4/M4V/WebM) con licencia CC permitida o
 * dominio público verificable en los metadatos del elemento.
 */
export const ARCHIVE_LICENSE_QUERY='(licenseurl:http*creativecommons.org* OR rights:"Public Domain")';
const archiveSafeText=value=>String(value||'').replace(/\\s+/g,' ').trim();

export function archiveLicense(metadata){
 const url=archiveSafeText(metadata?.licenseurl),rights=archiveSafeText(metadata?.rights),normalized=url.toLowerCase();
 const allowed=normalized.includes('creativecommons.org/publicdomain/')||/creativecommons\\.org\\/licenses\\/by(?:-sa|-nc|-nd|-nc-sa|-nc-nd)?\\//.test(normalized)||/public domain/i.test(rights);
 if(!allowed)return null;
 let label='Licencia abierta';
 if(normalized.includes('/publicdomain/'))label='Dominio público';
 else if(normalized.includes('/licenses/')){const match=normalized.match(/\\/licenses\\/(by(?:-[a-z-]+)?)(?:\\/|$)/);if(match)label='Creative Commons '+match[1].toUpperCase();}
 else label='Dominio público (declarado)';
 return {url:url||'https://creativecommons.org/publicdomain/mark/1.0/',label};
}

export function archivePlayableFile(files){
 const candidates=(Array.isArray(files)?files:[]).filter(file=>{
  const name=archiveSafeText(file?.name);
  return /\\.(mp4|m4v|webm)$/i.test(name)&&!/(thumb|sample|torrent|_meta|_files)/i.test(name)&&!String(file?.source||'').toLowerCase().includes('metadata');
 });
 const rank=name=>/\\.mp4$/i.test(name)?0:/\\.webm$/i.test(name)?1:2;
 candidates.sort((a,b)=>rank(a.name)-rank(b.name));
 return candidates[0]||null;
}

function archiveQueryFor(term,kind){
 const cleanTerm=String(term||'').replace(/["():\\[\\]{}*]/g,' ').trim();
 let query='mediatype:movies AND '+ARCHIVE_LICENSE_QUERY;
 if(kind==='anime'){
  query+=' AND (subject:anime OR subject:"Japanese animation" OR subject:"Japanese cartoons" OR collection:anime OR title:anime)';
 }else if(kind==='tv'){
  query+=' AND (subject:television OR subject:tv OR subject:series OR collection:classic_tv)';
 }
 if(cleanTerm)query='('+cleanTerm+') AND ('+query+')';
 return query;
}

export async function archiveSearch(term,signal,kind='movies'){
 const params=new URLSearchParams({q:archiveQueryFor(term,kind),'fl[]':'identifier,title,year,description',rows:'60',page:'1',output:'json'});
 const response=await fetch('https://archive.org/advancedsearch.php?'+params.toString(),{signal,headers:{accept:'application/json'}});
 if(!response.ok)throw new Error('HTTP '+response.status);
 const docs=(await response.json())?.response?.docs||[];
 const found=await Promise.all(docs.map(async doc=>{
  try{
   const meta=await fetch('https://archive.org/metadata/'+encodeURIComponent(doc.identifier),{signal,headers:{accept:'application/json'}});
   if(!meta.ok)return null;
   const payload=await meta.json(),metadata=payload?.metadata||{},license=archiveLicense(metadata),file=archivePlayableFile(payload?.files);
   if(!license||!file)return null;
   const title=archiveSafeText(metadata.title||doc.title||doc.identifier);
   return {
    providerId:'archive',id:doc.identifier,title,name:title,kind:kind==='anime'?'anime':kind==='tv'?'tv':'movie',
    year:archiveSafeText(metadata.year||doc.year||'')||null,
    description:archiveSafeText(metadata.description||doc.description||''),
    thumbnailUrl:'https://archive.org/services/img/'+encodeURIComponent(doc.identifier),
    license,
    video:'https://archive.org/download/'+encodeURIComponent(doc.identifier)+'/'+encodeURIComponent(file.name),
    page:'https://archive.org/details/'+encodeURIComponent(doc.identifier),fileName:file.name
   };
  }catch(error){if(signal?.aborted)throw error;return null;}
 }));
 return found.filter(Boolean);
}
