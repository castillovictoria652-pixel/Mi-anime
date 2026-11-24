// Lectura local/remota en el hilo principal: sin Workers ni postMessage.
export async function leerArchivoLocal(file) {
  if(!file||typeof file.arrayBuffer!=='function') throw new TypeError('Archivo local no válido o WebView incompatible');
  return decodificar(await file.arrayBuffer());
}
export async function leerDesdeURL(url,opciones={}) {
  const respuesta=await fetch(url,{credentials:'same-origin',...opciones});
  if(!respuesta.ok) throw new Error('No se pudo descargar el subtítulo ('+respuesta.status+')');
  return decodificar(await respuesta.arrayBuffer());
}
function decodificar(buffer) {
  const bytes=new Uint8Array(buffer);
  if(bytes.length>=2&&bytes[0]===0xff&&bytes[1]===0xfe)return new TextDecoder('utf-16le').decode(buffer).replace(/^\uFEFF/,'');
  if(bytes.length>=2&&bytes[0]===0xfe&&bytes[1]===0xff)return new TextDecoder('utf-16be').decode(buffer).replace(/^\uFEFF/,'');
  try{return new TextDecoder('utf-8',{fatal:true}).decode(buffer).replace(/^\uFEFF/,'');}
  catch{return new TextDecoder('windows-1252').decode(buffer).replace(/^\uFEFF/,'');}
}