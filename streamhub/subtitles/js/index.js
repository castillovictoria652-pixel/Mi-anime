import {detectarFormato} from './detector.js';
import {parsearSRT,parsearVTT,parsearASS,parsearSSA} from './parsers.js';
import {aplicarPersonajes} from './personajes.js';
import {RenderizadorSubtitulos} from './renderer.js';
import {leerArchivoLocal,leerDesdeURL} from './fuentes.js';
const parsers={srt:parsearSRT,vtt:parsearVTT,ass:parsearASS,ssa:parsearSSA};
export class GestorSubtitulos {
 constructor(video,{mapaEstilos={},modo='normal',ocultarPistasNativas=false}={}) {
  if(!video||typeof video.addEventListener!=='function')throw new TypeError('GestorSubtitulos necesita un elemento <video> válido');
  this.video=video;this.render=new RenderizadorSubtitulos(video,{modo});this.mapaEstilos=mapaEstilos;this.cues=[];this.formato=null;this._peticion=0;
  if(ocultarPistasNativas)this.ocultarPistasNativas();
 }
 async cargarTexto(texto,nombreArchivo='') {
  if(typeof texto!=='string'||!texto.trim())throw new Error('El archivo de subtítulos está vacío');
  const formato=detectarFormato(texto,nombreArchivo),parser=parsers[formato];if(!parser)throw new Error('Formato de subtítulo no soportado');
  const cues=parser(texto).filter(c=>Number.isFinite(c.inicio)&&Number.isFinite(c.fin)&&c.fin>c.inicio&&c.texto).sort((a,b)=>a.inicio-b.inicio);
  if(!cues.length)throw new Error('No se encontraron diálogos válidos en el archivo '+String(formato).toUpperCase());
  this.cues=aplicarPersonajes(cues,this.mapaEstilos);this.formato=formato;this.render.cargar(this.cues);return this.cues.length;
 }
 async cargarArchivoLocal(file){if(!file)throw new TypeError('No se recibió ningún archivo de subtítulos');const id=++this._peticion;const texto=await leerArchivoLocal(file);if(id!==this._peticion)return 0;return this.cargarTexto(texto,file.name||'');}
 async cargarURL(url,opciones={}){const id=++this._peticion;const texto=await leerDesdeURL(url,opciones);if(id!==this._peticion)return 0;return this.cargarTexto(texto,url);}
 actualizarEstilos(mapaEstilos){this.mapaEstilos=mapaEstilos||{};if(this.cues.length){this.cues=aplicarPersonajes(this.cues,this.mapaEstilos);this.render.cargar(this.cues);}}
 cambiarModo(modo){this.render.cambiarModo(modo);}
 ocultarPistasNativas(){for(const pista of Array.from(this.video.textTracks||[])){try{pista.mode='disabled';}catch{}}}
 limpiar(){++this._peticion;this.cues=[];this.formato=null;this.render.cargar([]);}
 destruir(){++this._peticion;this.render.destruir();}
}