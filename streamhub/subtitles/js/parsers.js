// Convierte SRT, VTT, ASS y SSA en cues con tiempos en segundos.
export function aSegundos(t) {
  const limpio = String(t || '').trim().replace(',', '.');
  const partes = limpio.split(':');
  let s = 0;
  for (const p of partes) s = s * 60 + parseFloat(p);
  return Number.isFinite(s) ? s : 0;
}
export function extraerEfectos(texto) {
  const efectos = { italica:false, negrita:false, color:null, posicion:null, fade:null, karaoke:false };
  for (const b of (texto.match(/\{[^}]*\}/g) || [])) {
    if (/\\i1/.test(b)) efectos.italica = true;
    if (/\\b1/.test(b)) efectos.negrita = true;
    const c = b.match(/\\c&H([0-9A-Fa-f]{6})&/);
    if (c) efectos.color = '#' + c[1].slice(4,6) + c[1].slice(2,4) + c[1].slice(0,2);
    const pos = b.match(/\\pos\((-?\d+),(-?\d+)\)/);
    if (pos) efectos.posicion = {x:+pos[1],y:+pos[2]};
    const fade = b.match(/\\fad\((\d+),(\d+)\)/);
    if (fade) efectos.fade = {entrada:+fade[1]/1000,salida:+fade[2]/1000};
    if (/\\k\d+/.test(b)) efectos.karaoke = true;
  }
  return efectos;
}
export function limpiarTexto(t) {
  return String(t || '').replace(/\{[^}]*\}/g,'').replace(/<[^>]+>/g,'').replace(/\\[Nn]/g,'\n').replace(/\\h/g,' ').trim();
}
function bloquesConTiempo(texto) {
  const salida=[];
  for (const bloque of texto.replace(/\r/g,'').split(/\n\s*\n/)) {
    const lineas=bloque.split('\n').filter(x=>x.trim());
    const i=lineas.findIndex(x=>x.includes('-->'));
    if(i<0) continue;
    const [ini,resto]=lineas[i].split('-->');
    salida.push({ini,fin:resto.trim().split(/\s+/)[0],cuerpo:lineas.slice(i+1).join('\n')});
  }
  return salida;
}
export function parsearSRT(texto) {
  return bloquesConTiempo(texto).map(b=>({inicio:aSegundos(b.ini),fin:aSegundos(b.fin),texto:limpiarTexto(b.cuerpo),personaje:null,estilo:null,efectos:extraerEfectos(b.cuerpo)}));
}
export function parsearVTT(texto) {
  const cuerpo=texto.replace(/\r/g,'').replace(/^WEBVTT[^\n]*\n/,'');
  return bloquesConTiempo(cuerpo).map(b=>{const voz=b.cuerpo.match(/<v\s+([^>]+)>/);return{inicio:aSegundos(b.ini),fin:aSegundos(b.fin),texto:limpiarTexto(b.cuerpo),personaje:voz?voz[1].trim():null,estilo:null,efectos:extraerEfectos(b.cuerpo)};});
}
export function parsearASS(texto) {
  const lineas=texto.replace(/\r/g,'').split('\n');let formato=null,seccion='';const cues=[];
  for(const linea of lineas){
    const sec=linea.match(/^\[(.+)\]$/);if(sec){seccion=sec[1].toLowerCase();continue;}
    if(seccion!=='events')continue;
    if(/^Format:/i.test(linea)){formato=linea.replace(/^Format:\s*/i,'').split(',').map(s=>s.trim().toLowerCase());continue;}
    if(/^Dialogue:/i.test(linea)&&formato){
      let resto=linea.replace(/^Dialogue:\s*/i,'');const partes=[];
      for(let k=0;k<formato.length-1;k++){const idx=resto.indexOf(',');if(idx<0)break;partes.push(resto.slice(0,idx));resto=resto.slice(idx+1);}
      partes.push(resto);const campo=Object.fromEntries(formato.map((f,k)=>[f,partes[k]??'']));
      const crudo=campo.text||'';
      cues.push({inicio:aSegundos(campo.start),fin:aSegundos(campo.end),texto:limpiarTexto(crudo),personaje:(campo.name||'').trim()||null,estilo:(campo.style||'').trim()||null,efectos:extraerEfectos(crudo)});
    }
  }return cues;
}
export const parsearSSA=parsearASS;