(function(){
"use strict";
let catalog=[];
const $=id=>document.getElementById(id), rows=$("rows"), playerView=$("playerView");
let selected=null;
const PLAYER_SETTINGS_KEY="miAnimeStreamHubPlayerSettings";
const defaultPlayerSettings={speed:"1",subs:"off",brightness:"100",contrast:"100",fit:"contain"};
function readPlayerSettings(){try{const saved=JSON.parse(localStorage.getItem(PLAYER_SETTINGS_KEY)||"{}");return {...defaultPlayerSettings,...saved};}catch{return {...defaultPlayerSettings};}}
let playerSettings=readPlayerSettings();
function savePlayerSettings(){try{localStorage.setItem(PLAYER_SETTINGS_KEY,JSON.stringify(playerSettings));}catch(error){console.warn("No se pudieron guardar los ajustes del reproductor",error);}}
function applyPlayerSettings(){
  $("speed").value=playerSettings.speed;
  if(!Array.from($("subs").options).some(option=>option.value===playerSettings.subs))playerSettings.subs="off";
  $("subs").value=playerSettings.subs;
  const tracks=video.textTracks();for(let i=0;i<tracks.length;i++){const track=tracks[i];if(track.kind==="subtitles")track.mode=playerSettings.subs!=="off"&&track.language===playerSettings.subs?"showing":"disabled";}
  $("brightness").value=playerSettings.brightness;
  $("contrast").value=playerSettings.contrast;
  $("fit").value=playerSettings.fit;
  video.playbackRate(Number(playerSettings.speed)||1);
  const media=$("player").querySelector("video");
  if(media){media.style.filter="brightness("+playerSettings.brightness+"%) contrast("+playerSettings.contrast+"%)";media.style.objectFit=playerSettings.fit;}
}
function hero(item){selected=item||null;$("heroTitle").textContent=item?.title||"Tu biblioteca";$("heroDesc").textContent=item?.description||"Tu catálogo de Mi Anime aparecerá aquí al sincronizarse."; $("heroPlay").disabled=!item;$("heroInfo").disabled=!item;$("hero").style.backgroundImage='linear-gradient(0deg,#080b16,transparent 75%),linear-gradient(90deg,#080b16 0%,#080b1688 55%,transparent),url("'+(item?.backdrop||item?.poster||"")+'")';}
function card(item){const b=document.createElement("button");b.className="card";if(item.poster){const img=document.createElement("img");img.src=item.poster;img.alt=item.title;img.onerror=()=>img.remove();b.append(img)}else{const f=document.createElement("div");f.className="fallback";f.textContent=item.title;b.append(f)}const info=document.createElement("div");info.className="info";info.textContent=item.title;const sm=document.createElement("small");sm.textContent=item.year+" · "+item.genre;info.append(sm);b.append(info);b.onclick=()=>open(item);b.onmouseenter=()=>hero(item);return b}
function render(q=""){rows.innerHTML="";const list=catalog.filter(x=>(x.title+" "+x.genre).toLowerCase().includes(q.toLowerCase()));const section=document.createElement("section");section.className="row";const h=document.createElement("h2");h.textContent=q?"Resultados":"Tendencias ahora";section.append(h);const slider=document.createElement("div");slider.className="slider";list.forEach(x=>slider.append(card(x)));section.append(slider);rows.append(section)}
const video=videojs("player",{controls:true,fluid:false,playbackRates:[.5,1,1.25,1.5,2],controlBar:{pictureInPictureToggle:true}});
function open(item){selected=item;const episode=(item.episodes||[]).find(ep=>ep.source_url);const source=item.type==="movie"?(item.src||""):(episode?.source_url||item.src||"");if(!source){alert("Este título todavía no tiene un enlace de reproducción. Puedes agregarlo desde el panel de administración.");return;}$("playerTitle").textContent=episode?item.title+" · "+episode.title:item.title;video.src({src:source,type:/\.m3u8($|\?)/i.test(source)?"application/x-mpegURL":"video/mp4"});const oldTracks=video.remoteTextTracks();while(oldTracks.length)video.removeRemoteTextTrack(oldTracks[0]);$("subs").innerHTML='<option value="off">Desactivados</option>';if(episode?.subtitle_url){$("subs").innerHTML+='<option value="'+(episode.subtitle_language||"es")+'">Subtítulos · '+(episode.subtitle_language||"es").toUpperCase()+'</option>';video.addRemoteTextTrack({kind:"subtitles",src:episode.subtitle_url,srclang:episode.subtitle_language||"es",label:"Subtítulos"},false);}playerView.classList.add("open");playerView.setAttribute("aria-hidden","false");applyPlayerSettings();video.play().catch(()=>{});}
function close(){video.pause();playerView.classList.remove("open");playerView.setAttribute("aria-hidden","true");$("settingsDrawer").classList.remove("open");}
$("heroPlay").onclick=()=>{if(selected)open(selected);};$("heroInfo").onclick=()=>{if(selected)open(selected);};$("btnBack").onclick=close;$("btnSettings").onclick=()=>$("settingsDrawer").classList.toggle("open");$("settingsClose").onclick=()=>$("settingsDrawer").classList.remove("open");$("search").oninput=e=>render(e.target.value);
$("speed").onchange=e=>{playerSettings.speed=e.target.value;video.playbackRate(Number(e.target.value));savePlayerSettings();};
$("subs").onchange=e=>{playerSettings.subs=e.target.value;const tracks=video.textTracks();for(let i=0;i<tracks.length;i++){const track=tracks[i];if(track.kind==="subtitles")track.mode=playerSettings.subs!=="off"&&track.language===playerSettings.subs?"showing":"disabled";}savePlayerSettings();};
$("fit").onchange=e=>{playerSettings.fit=e.target.value;video.el().querySelector("video").style.objectFit=e.target.value;savePlayerSettings();};
["brightness","contrast"].forEach(id=>$(id).oninput=()=>{const v=$("player").querySelector("video");playerSettings[id]=$(id).value;v.style.filter="brightness("+playerSettings.brightness+"%) contrast("+playerSettings.contrast+"%)";savePlayerSettings();});
$("btnFullscreen").onclick=()=>{if(!document.fullscreenElement)playerView.requestFullscreen?.();else document.exitFullscreen?.()};
$("btnPiP").onclick=async()=>{const v=$("player").querySelector("video");try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await v.requestPictureInPicture()}catch(e){}};
function bindZone(id,delta){let last=0;$(id).addEventListener("pointerup",()=>{const now=Date.now();if(now-last<300){video.currentTime(Math.max(0,video.currentTime()+delta*10));last=0}else last=now;});}
bindZone("zoneLeft",-1);bindZone("zoneRight",1);
document.addEventListener("keydown",e=>{if(!playerView.classList.contains("open"))return;if(e.key==="Escape")close();if(e.code==="ArrowRight")video.currentTime(video.currentTime()+10);if(e.code==="ArrowLeft")video.currentTime(Math.max(0,video.currentTime()-10));});
window.addEventListener("scroll",()=>$("nav").classList.toggle("solid",scrollY>30),{passive:true});
window.addEventListener("message",event=>{
  if(event.origin!==location.origin||event.source!==window.parent)return;
  if(event.data?.type==="MIANIME_STREAMHUB_CATALOG"&&Array.isArray(event.data.items)){
    catalog=event.data.items;
    hero(catalog[0]||null);
    render($("search").value||"");
  }
});
const adminButton=$("adminHomeButton");
window.addEventListener("message",event=>{
  if(event.origin!==location.origin||event.source!==window.parent)return;
  if(event.data?.type==="MIANIME_ADMIN_STATUS")adminButton.style.display=event.data.enabled?"inline-flex":"none";
});
adminButton.onclick=()=>window.parent.postMessage({type:"MIANIME_ADMIN_OPEN"},location.origin);
window.parent.postMessage({type:"MIANIME_ADMIN_STATUS_REQUEST"},location.origin);
window.parent.postMessage({type:"MIANIME_STREAMHUB_CATALOG_REQUEST"},location.origin);
hero(null);render();
})();