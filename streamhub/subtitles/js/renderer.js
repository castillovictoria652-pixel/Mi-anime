// Renderizador HTML sobre el video. No usa postMessage, Workers ni objetos clonables.
const CSS_BASE = '.ms-capa{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;padding:0 5% 8%;box-sizing:border-box;pointer-events:none;z-index:2147483000;font-family:"Netflix Sans","Helvetica Neue",Arial,sans-serif;overflow:hidden}.ms-linea{max-width:90%;text-align:center;color:#fff;font-size:clamp(14px,2.4vw,26px);font-weight:500;line-height:1.3;padding:4px 12px;border-radius:6px;white-space:pre-line;overflow-wrap:anywhere;text-shadow:0 1px 3px rgba(0,0,0,.9);background:rgba(0,0,0,.45);animation:ms-entrada .2s ease both;transition:opacity .15s ease}.ms-linea.ms-italica{font-style:italic}.ms-linea.ms-negrita{font-weight:700}.ms-capa.ms-modo-blur .ms-linea{background:rgba(20,20,28,.35);-webkit-backdrop-filter:blur(14px) saturate(140%);backdrop-filter:blur(14px) saturate(140%);border:1px solid rgba(255,255,255,.12);box-shadow:0 8px 24px rgba(0,0,0,.35)}@keyframes ms-entrada{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}@media(prefers-reduced-motion:reduce){.ms-linea{animation:none;transition:none}}';
let estilosInyectados=false;
function inyectarEstilos(){if(estilosInyectados||typeof document==='undefined')return;const s=document.createElement('style');s.dataset.miAnimeSubtitulos='true';s.textContent=CSS_BASE;(document.head||document.documentElement).appendChild(s);estilosInyectados=true;}
export class RenderizadorSubtitulos {
 constructor(video,{modo='normal'}={}) {
  inyectarEstilos();this.video=video;this.cues=[];this.modo=modo;this._claveActual=null;this._raf=0;
  const host=video.parentElement;if(!host)throw new Error('El video debe estar dentro de un contenedor');
  if(getComputedStyle(host).position==='static')host.style.position='relative';
  this.capa=document.createElement('div');this.capa.className='ms-capa';this.capa.setAttribute('aria-live','off');this._aplicarModo();host.appendChild(this.capa);
  this._onTime=()=>this._actualizar();this._onPlay=()=>this._iniciarBucle();this._onPause=()=>this._detenerBucle();
  for(const ev of ['timeupdate','seeked','seeking','loadedmetadata','ratechange'])video.addEventListener(ev,this._onTime);
  video.addEventListener('play',this._onPlay);video.addEventListener('pause',this._onPause);video.addEventListener('ended',this._onPause);this._iniciarBucleSiNecesario();
 }
 cargar(cues){this.cues=Array.isArray(cues)?cues:[];this._claveActual=null;this._actualizar(true);}
 cambiarModo(modo){this.modo=modo==='blur'?'blur':'normal';this._aplicarModo();this._actualizar(true);}
 _aplicarModo(){this.capa.classList.toggle('ms-modo-blur',this.modo==='blur');}
 _iniciarBucleSiNecesario(){if(!this.video.paused&&!this.video.ended)this._iniciarBucle();}
 _iniciarBucle(){if(this._raf||typeof requestAnimationFrame!=='function')return;const tick=()=>{this._raf=0;this._actualizar();if(!this.video.paused&&!this.video.ended)this._raf=requestAnimationFrame(tick);};this._raf=requestAnimationFrame(tick);}
 _detenerBucle(){if(this._raf&&typeof cancelAnimationFrame==='function')cancelAnimationFrame(this._raf);this._raf=0;this._actualizar(true);}
 _actualizar(forzar=false){const t=(Number(this.video.currentTime)||0)+1.0;const activos=this.cues.filter(c=>t>=c.inicio&&t<c.fin);const clave=activos.map(c=>this.cues.indexOf(c)).join(',');if(!forzar&&clave===this._claveActual)return;this._claveActual=clave;this.capa.replaceChildren(...activos.map(c=>this._crearLinea(c)));}
 _crearLinea(cue){const linea=document.createElement('div');linea.className='ms-linea';const ef=cue.efectos||{};if(ef.italica)linea.classList.add('ms-italica');if(ef.negrita)linea.classList.add('ms-negrita');linea.textContent=cue.texto||'';const est=cue.estilo||{};if(est.color)linea.style.color=est.color;if(est.fuente)linea.style.fontFamily=est.fuente;if(est.tamano)linea.style.fontSize=typeof est.tamano==='number'?est.tamano+'px':est.tamano;if(ef.color)linea.style.color=ef.color;return linea;}
 destruir(){this._detenerBucle();for(const ev of ['timeupdate','seeked','seeking','loadedmetadata','ratechange'])this.video.removeEventListener(ev,this._onTime);this.video.removeEventListener('play',this._onPlay);this.video.removeEventListener('pause',this._onPause);this.video.removeEventListener('ended',this._onPause);this.capa.remove();this.cues=[];}
}