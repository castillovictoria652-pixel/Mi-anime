(function(){"use strict";const $=id=>document.getElementById(id),KEY="miAnimeStreamHubHandoff",SET="miAnimeStreamHubPlayerSettings";const data=(()=>{try{return JSON.parse(sessionStorage.getItem(KEY)||localStorage.getItem(KEY)||"null")}catch{return null}})();const video=videojs("player",{controls:true,fluid:false,playbackRates:[.5,.75,1,1.25,1.5,2],controlBar:{pictureInPictureToggle:true}});const defaults={speed:"1",subs:"off",brightness:"100",contrast:"100",fit:"contain"};let settings=defaults;let assRenderer=null,assModulePromise=null;
function clearAss(){if(assRenderer){try{assRenderer.destroy?.();assRenderer.dispose?.();}catch{}assRenderer=null;}}
async function renderAss(source){clearAss();assModulePromise ||= import('https://cdn.jsdelivr.net/npm/jassub@2.5.38/+esm');const mod=await assModulePromise,JASSUB=mod.default||mod.JASSUB||mod,base='/jassub-assets/';assRenderer=new JASSUB({video:video.tech(true)?.el?.()||video.el()?.querySelector('video'),subContent:source,workerUrl:base+'jassub-worker.js',wasmUrl:base+'jassub-worker.wasm',modernWasmUrl:base+'jassub-worker-modern.wasm',wasmWorkerUrl:base+'wasm/jassub-worker.js',modernWasmWorkerUrl:base+'wasm/jassub-worker-modern.js'});await assRenderer.ready;$("notice").textContent="Subtítulos ASS activos · formato original conservado.";}try{settings={...defaults,...JSON.parse(localStorage.getItem(SET)||"{}")}}catch{}function save(){localStorage.setItem(SET,JSON.stringify(settings))}function type(url){const p=String(url||"").toLowerCase().split(/[?#]/)[0];return p.endsWith(".m3u8")?"application/x-mpegURL":p.endsWith(".mpd")?"application/dash+xml":p.endsWith(".webm")?"video/webm":p.endsWith(".ogg")||p.endsWith(".ogv")?"video/ogg":"video/mp4"}function resolve(raw){const value=String(raw||"").trim();if(!value)return null;if(/pcloud\.(?:com|link)\//i.test(value)){try{const u=new URL(value),q=u.searchParams,h=new URLSearchParams(u.hash.replace(/^#/,"")),code=q.get("code")||h.get("code")||"",fileid=q.get("fileid")||h.get("fileid")||"";if(code){const p=new URLSearchParams({code});if(/^\d{5,20}$/.test(fileid))p.set("fileid",fileid);return{mode:"video",src:"/api/pcloud-stream?"+p,type:"video/mp4"}}}catch{}}if(/dropbox\.com\//i.test(value)){try{const u=new URL(value);u.searchParams.delete("dl");u.searchParams.set("raw","1");return{mode:"video",src:u.href,type:type(u.pathname)}}catch{}}if(/drive\.google\.com\//i.test(value)){const m=value.match(/\/d\/([\w-]+)/)||value.match(/[?&]id=([\w-]+)/);return{mode:"iframe",src:m?"https://drive.google.com/file/d/"+m[1]+"/preview":value}}if(/mega\.(?:nz|co\.nz)\//i.test(value)){const m=value.match(/(?:file|embed)\/([\w-]+)(?:#([\w-]+))?/i);return{mode:"iframe",src:m?"https://mega.nz/embed/"+m[1]+(m[2]?"#"+m[2]:""):value}}if(/youtube\.com\/|youtu\.be\//i.test(value)){try{const u=new URL(value),parts=u.pathname.split("/").filter(Boolean);let id=u.searchParams.get("v")||parts.pop();if(["embed","shorts","live"].includes(parts[0]))id=parts[1];return{mode:"iframe",src:"https://www.youtube.com/embed/"+id+"?autoplay=1&playsinline=1&rel=0"}}catch{}}if(/vimeo\.com\//i.test(value)){const id=value.match(/vimeo\.com\/(?:video\/)?(\d+)/)?.[1];return{mode:"iframe",src:id?"https://player.vimeo.com/video/"+id:value}}if(/dailymotion\.com\/|dai\.ly\//i.test(value)){const id=value.match(/(?:video\/|dai\.ly\/)([\w]+)/)?.[1];return{mode:"iframe",src:id?"https://www.dailymotion.com/embed/video/"+id:value}}return{mode:"video",src:value,type:type(new URL(value,location.href).pathname)}}function start(){clearAss();if(!data){$("notice").textContent="No se recibió un episodio. Vuelve al catálogo y selecciona uno.";return}const item=data.item||{},ep=data.episode||null;$("title").textContent=[item.title,ep?(ep.title||"Episodio "+(ep.episode_number||"")):"Película"].filter(Boolean).join(" · ");const raw=ep?(ep.source_url||ep.url||ep.src):(item.src||item.source_url||item.url);const source=resolve(raw);if(!source){$("notice").textContent="Este contenido no tiene una fuente de reproducción configurada.";return}if(source.mode==="iframe"){$("player").classList.add("hidden");$("externalPlayer").classList.remove("hidden");$("externalPlayer").src=source.src}else{video.src({src:source.src,type:source.type});video.ready(()=>video.play().catch(()=>{}))}const subtitleUrl=ep?.subtitle_url||ep?.subtitleUrl||ep?.subtitles_url||ep?.subtitle||ep?.captions_url||item?.subtitle_url||item?.subtitleUrl||"";if(subtitleUrl){void loadSubtitle(subtitleUrl,ep?.subtitle_language||ep?.subtitleLanguage||item?.subtitle_language||"es")}else{$("notice").textContent="Este episodio no tiene ningún archivo de subtítulos asociado."}$("speed").value=settings.speed;$("subs").value=settings.subs;$("brightness").value=settings.brightness;$("contrast").value=settings.contrast;$("fit").value=settings.fit;apply()}async function loadSubtitle(rawUrl,lang){
 const value=String(rawUrl||"").trim();if(!value)return;
 if(!$("externalPlayer").classList.contains("hidden")){$("notice").textContent="Este proveedor usa un reproductor externo; sus subtítulos deben activarse desde ese reproductor.";return}
 lang=String(lang||"es").toLowerCase();
 const notice=$("notice"),select=$("subs"),native=video.tech(true)?.el?.()||video.el()?.querySelector("video");
 try{
  let request=value;const u=new URL(value,location.href);
  if(/(?:^|\.)pcloud\.(?:com|link)$/i.test(u.hostname)){
   const q=u.searchParams,h=new URLSearchParams(u.hash.replace(/^#/,"")),code=q.get("code")||h.get("code")||"",fileid=q.get("fileid")||h.get("fileid")||"";
   if(code){const p=new URLSearchParams({code});if(/^\d{5,20}$/.test(fileid))p.set("fileid",fileid);request="/api/pcloud-subtitle?"+p.toString()}
  }
  const res=await fetch(request,{mode:"cors",credentials:"omit"});if(!res.ok)throw new Error("HTTP "+res.status);
  let source=await res.text();if(!source.trim()||source.length>10*1024*1024)throw new Error("El archivo está vacío o supera 10 MB.");
  source=source.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
  if(/^\s*(?:\[Script Info\]|\[Events\])/im.test(source)||/\.(?:ass|ssa)(?:$|[?#])/i.test(u.pathname)){await renderAss(source);const option=document.createElement('option');option.value=lang;option.textContent='Subtítulos ASS · '+lang.toUpperCase();select.append(option);settings.subs=lang;select.value=lang;save();return;}
  let vtt;
  if(/^\s*(?:\[Script Info\]|\[V4 Styles\]|\[Events\])/i.test(source))vtt=assToVtt(source);
  else if(/^WEBVTT(?:\s|$)/i.test(source.trimStart()))vtt=source;
  else{
   if(!/-->/.test(source))throw new Error("El archivo no parece ser VTT, SRT o ASS.");
   vtt="WEBVTT\n\n"+source.replace(/(\d{1,2}:\d{2}:\d{2}),([\d]{1,3})/g,(_,t,ms)=>t+"."+String(ms).padEnd(3,"0").slice(0,3));
  }
  const blob=URL.createObjectURL(new Blob([vtt],{type:"text/vtt;charset=utf-8"}));
  if(!native||native.tagName.toLowerCase()!=="video")throw new Error("No se encontró el elemento de vídeo.");
  const old=video.remoteTextTracks();for(let i=old.length-1;i>=0;i--){try{video.removeRemoteTextTrack(old[i])}catch{}}
  const remote=video.addRemoteTextTrack({kind:"subtitles",label:lang==="es"?"Español":"Subtítulos · "+lang.toUpperCase(),language:lang,srclang:lang,src:blob,default:true},false);
  const track=remote?.track;
  if(!track)throw new Error("El navegador no pudo registrar la pista de subtítulos.");
  const activate=()=>{const tracks=video.textTracks();for(let i=0;i<tracks.length;i++)tracks[i].mode=tracks[i]===track?"showing":"disabled";track.mode="showing";};
  remote.addEventListener?.("load",activate,{once:true});
  native.addEventListener("loadedmetadata",activate,{once:true});
  setTimeout(activate,250);setTimeout(activate,1000);
  const option=document.createElement("option");option.value=lang;option.textContent="Subtítulos · "+lang.toUpperCase();select.append(option);settings.subs=lang;select.value=lang;save();
  notice.textContent="Subtítulos cargados · "+lang.toUpperCase();
  remote._miAnimeBlobUrl=blob;
 }catch(e){notice.textContent="No se pudo cargar el subtítulo: "+(e?.message||"error");}
}
function assToVtt(source){
 const lines=source.replace(/^\uFEFF/,"").split(/\r?\n/);let format=[],cues=[];
 const stamp=value=>{const m=String(value||"").trim().match(/^(\d+):(\d{2}):(\d{2})[.](\d{2,3})$/);if(!m)return "";const ms=m[4].length===2?Number(m[4])*10:Number(m[4]);return String(m[1]).padStart(2,"0")+":"+m[2]+":"+m[3]+"."+String(ms).padStart(3,"0")};
 for(const line of lines){
  if(/^\s*Format\s*:/i.test(line)){format=line.slice(line.indexOf(":")+1).split(",").map(x=>x.trim().toLowerCase());continue}
  if(!/^\s*Dialogue\s*:/i.test(line)||!format.length)continue;
  let rest=line.slice(line.indexOf(":")+1),fields=[];
  for(let i=0;i<format.length-1;i++){const comma=rest.indexOf(",");if(comma<0)break;fields.push(rest.slice(0,comma));rest=rest.slice(comma+1)}
  fields.push(rest);if(fields.length!==format.length)continue;
  const row=Object.fromEntries(format.map((key,i)=>[key,fields[i]])),start=stamp(row.start),end=stamp(row.end);
  let text=String(row.text||"").replace(/\{[^}]*\}/g,"").replace(/\\[Nn]/g,"\n").replace(/\\h/g," ").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").trim();
  if(start&&end&&text)cues.push(start+" --> "+end+"\n"+text);
 }
 if(!cues.length)throw new Error("El archivo ASS no contiene diálogos compatibles.");
 return "WEBVTT\n\n"+cues.join("\n\n")+"\n";
}
function apply(){video.playbackRate(Number(settings.speed)||1);const v=video.tech(true)?.el?.()||video.el();v.style.filter="brightness("+settings.brightness+"%) contrast("+settings.contrast+"%)";v.style.objectFit=settings.fit}$("speed").onchange=e=>{settings.speed=e.target.value;apply();save()};$("subs").onchange=e=>{settings.subs=e.target.value;if(assRenderer?.canvas)assRenderer.canvas.style.display=settings.subs==="off"?"none":"";const tracks=video.textTracks();for(let i=0;i<tracks.length;i++){if(tracks[i].kind==="subtitles")tracks[i].mode=settings.subs!=="off"&&(tracks[i].language===settings.subs||tracks[i].language==="")?"showing":"disabled"}save()};["brightness","contrast","fit"].forEach(id=>$(id).oninput=()=>{settings[id]=$(id).value;apply();save()});$("fullscreen").onclick=()=>{const target=$("externalPlayer").classList.contains("hidden")?$("player"):$("externalPlayer");if(!document.fullscreenElement)(target.requestFullscreen||target.webkitRequestFullscreen)?.call(target);else document.exitFullscreen?.()};$("pip").onclick=async()=>{try{const v=video.tech(true)?.el?.()||$("player");if(document.pictureInPictureElement)await document.exitPictureInPicture();else await v.requestPictureInPicture()}catch{}};$("back").onclick=()=>{if(history.length>1)history.back();else location.href="/"};start()})();