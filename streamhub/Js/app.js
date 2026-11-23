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
let activeEpisode=null;
function mediaType(path){const p=String(path||"").toLowerCase();if(p.endsWith(".m3u8"))return "application/x-mpegURL";if(p.endsWith(".mpd"))return "application/dash+xml";if(p.endsWith(".webm"))return "video/webm";if(p.endsWith(".ogg")||p.endsWith(".ogv"))return "video/ogg";return "video/mp4";}
function resolveSource(raw){
 const value=String(raw||"").trim();if(!value)return {mode:"none",src:"",type:""};
 if(/pcloud\.(?:com|link)\//i.test(value)){try{const u=new URL(value),q=u.searchParams,h=new URLSearchParams(u.hash.replace(/^#/,"")),code=q.get("code")||h.get("code")||"",fileid=q.get("fileid")||h.get("fileid")||"";if(code){const p=new URLSearchParams({code});if(/^\d{5,20}$/.test(fileid))p.set("fileid",fileid);return {mode:"video",src:"/api/pcloud-stream?"+p.toString(),type:"video/mp4"};}}catch{}}
 if(/dropbox\.com\//i.test(value)){try{const u=new URL(value);u.searchParams.delete("dl");u.searchParams.set("raw","1");return {mode:"video",src:u.toString(),type:mediaType(u.pathname)};}catch{}}
 if(/drive\.google\.com\//i.test(value)){const m=value.match(/\/d\/([\w-]+)/)||value.match(/[?&]id=([\w-]+)/);return {mode:"iframe",src:m?"https://drive.google.com/file/d/"+m[1]+"/preview":value};}
 if(/mega\.(?:nz|co\.nz)\//i.test(value)){const m=value.match(/(?:file|embed)\/([\w-]+)(?:#([\w-]+))?/i);return {mode:"iframe",src:m?"https://mega.nz/embed/"+m[1]+(m[2]?"#"+m[2]:""):value};}
 if(/youtube\.com\/|youtu\.be\//i.test(value)){try{const u=new URL(value);let id=u.searchParams.get("v")||u.pathname.split("/").filter(Boolean).pop();const parts=u.pathname.split("/").filter(Boolean);if(["embed","shorts","live"].includes(parts[0]))id=parts[1];return {mode:"iframe",src:"https://www.youtube.com/embed/"+id+"?autoplay=1&playsinline=1&rel=0"};}catch{}}
 if(/vimeo\.com\//i.test(value)){const id=value.match(/vimeo\.com\/(?:video\/)?(\d+)/)?.[1];return {mode:"iframe",src:id?"https://player.vimeo.com/video/"+id:value};}
 if(/dailymotion\.com\/|dai\.ly\//i.test(value)){const id=value.match(/(?:video\/|dai\.ly\/)([\w]+)/)?.[1];return {mode:"iframe",src:id?"https://www.dailymotion.com/embed/video/"+id:value};}
 return {mode:"video",src:value,type:mediaType(new URL(value,location.href).pathname)};
}
function orderedEpisodes(){return (selected?.episodes||[]).slice().sort((a,b)=>{const seasons=selected?.seasons||[];const sa=seasons.findIndex(s=>String(s.id)===String(a.season_id));const sb=seasons.findIndex(s=>String(s.id)===String(b.season_id));return (sa<0?0:sa)-(sb<0?0:sb)||Number(a.episode_number||0)-Number(b.episode_number||0);});}
function renderEpisodeSelector(){
 const eps=orderedEpisodes(),season=$("seasonSelect"),ids=[...new Set(eps.map(ep=>String(ep.season_id||ep.season_number||"1")))],keep=season.value;
 season.innerHTML='<option value="">Todas las temporadas</option>'+ids.map((id,i)=>{const s=(selected.seasons||[]).find(x=>String(x.id)===id);return '<option value="'+id+'">'+(s?.name||"Temporada "+(s?.season_number||i+1))+'</option>';}).join("");if(ids.includes(keep))season.value=keep;
 const visible=eps.filter(ep=>!season.value||String(ep.season_id||ep.season_number||"1")===season.value),list=$("episodeList");list.replaceChildren();
 visible.forEach(ep=>{const b=document.createElement("button");b.type="button";b.className="episode-item"+(String(ep.id)===String(activeEpisode?.id)?" active":"");const title=document.createElement("b");title.textContent=(ep.episode_number||"")+" · "+(ep.title||"Episodio");const small=document.createElement("small");small.textContent=ep.duration_seconds?Math.round(ep.duration_seconds/60)+" min":"Disponible";b.append(title,small);b.onclick=()=>playEpisode(ep);list.append(b);});
 const i=eps.findIndex(ep=>String(ep.id)===String(activeEpisode?.id));$("prevEpisode").disabled=i<=0;$("nextEpisode").disabled=i<0||i>=eps.length-1;
}
function playEpisode(ep){
 activeEpisode=ep;const resolved=resolveSource(ep.source_url||ep.url||"");if(resolved.mode==="none"){alert("Este episodio no tiene una fuente configurada.");return;}
 $("playerTitle").textContent=(selected?.title||"Anime")+" · "+(ep.title||"Episodio "+ep.episode_number);
 const old=$("externalPlayer");if(old)old.remove();video.pause();
 if(resolved.mode==="iframe"){video.el().style.display="none";const frame=document.createElement("iframe");frame.id="externalPlayer";frame.src=resolved.src;frame.allow="autoplay; fullscreen; picture-in-picture; encrypted-media";frame.allowFullscreen=true;frame.referrerPolicy="strict-origin-when-cross-origin";frame.style.cssText="width:100%;height:100%;border:0;background:#000";video.el().parentElement.insertBefore(frame,video.el().nextSibling);}
 else{video.el().style.display="";video.src({src:resolved.src,type:resolved.type});video.play().catch(()=>{});}
 const tracks=video.remoteTextTracks();while(tracks.length)video.removeRemoteTextTrack(tracks[0]);$("subs").innerHTML='<option value="off">Desactivados</option>';
 if(ep.subtitle_url){const lang=ep.subtitle_language||"es";$("subs").innerHTML+='<option value="'+lang+'">Subtítulos · '+lang.toUpperCase()+'</option>';video.addRemoteTextTrack({kind:"subtitles",src:ep.subtitle_url,srclang:lang,label:"Subtítulos"},false);}
 applyPlayerSettings();renderEpisodeSelector();
}
function open(item){selected=item;activeEpisode=null;const eps=orderedEpisodes();playerView.classList.add("open");playerView.setAttribute("aria-hidden","false");$("seasonSelect").value="";renderEpisodeSelector();if(item.type==="movie"){const resolved=resolveSource(item.src||"");if(resolved.mode==="iframe"){video.el().style.display="none";const frame=document.createElement("iframe");frame.id="externalPlayer";frame.src=resolved.src;frame.allow="autoplay; fullscreen; picture-in-picture; encrypted-media";frame.allowFullscreen=true;frame.style.cssText="width:100%;height:100%;border:0;background:#000";video.el().parentElement.insertBefore(frame,video.el().nextSibling);}else if(resolved.mode==="video"){video.el().style.display="";video.src({src:resolved.src,type:resolved.type});video.play().catch(()=>{});}}else if(eps.length){playEpisode(eps[0]);}}
function close(){video.pause();const frame=$("externalPlayer");if(frame)frame.remove();video.el().style.display="";playerView.classList.remove("open");playerView.setAttribute("aria-hidden","true");$("settingsDrawer").classList.remove("open");}
$("heroPlay").onclick=()=>{if(selected)open(selected);};$("heroInfo").onclick=()=>{if(selected)open(selected);};$("btnBack").onclick=close;$("seasonSelect").onchange=renderEpisodeSelector;$("prevEpisode").onclick=()=>{const eps=orderedEpisodes(),i=eps.findIndex(ep=>String(ep.id)===String(activeEpisode?.id));if(i>0)playEpisode(eps[i-1]);};$("nextEpisode").onclick=()=>{const eps=orderedEpisodes(),i=eps.findIndex(ep=>String(ep.id)===String(activeEpisode?.id));if(i>=0&&eps[i+1])playEpisode(eps[i+1]);};$("btnSettings").onclick=()=>$("settingsDrawer").classList.toggle("open");$("settingsClose").onclick=()=>$("settingsDrawer").classList.remove("open");$("search").oninput=e=>render(e.target.value);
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