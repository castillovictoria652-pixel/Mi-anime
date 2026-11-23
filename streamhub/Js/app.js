(function(){
"use strict";
const catalog=[
{id:"bigbuck",title:"Big Buck Bunny",year:2008,genre:"Animación",description:"Un conejo gigante y gentil enfrenta a tres bromistas en un bosque lleno de sorpresas.",poster:"https://upload.wikimedia.org/wikipedia/commons/thumb/c/c5/Big_buck_bunny_poster_big.jpg/320px-Big_buck_bunny_poster_big.jpg",backdrop:"https://peach.blender.org/wp-content/uploads/title_anouncement.jpg",src:"https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4"},
{id:"sintel",title:"Sintel",year:2010,genre:"Fantasía",description:"Una joven guerrera busca a su dragón perdido.",src:"https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4"},
{id:"elephants",title:"Elephants Dream",year:2006,genre:"Ciencia ficción",description:"Dos viajeros exploran un mundo mecánico.",src:"https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4"},
{id:"tears",title:"Tears of Steel",year:2012,genre:"Ciencia ficción",description:"Un grupo de guerreros intenta salvar el mundo.",src:"https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4"}
];
const $=id=>document.getElementById(id), rows=$("rows"), playerView=$("playerView");
let selected=catalog[0];
const PLAYER_SETTINGS_KEY="miAnimeStreamHubPlayerSettings";
const defaultPlayerSettings={speed:"1",subs:"off",brightness:"100",contrast:"100",fit:"contain"};
function readPlayerSettings(){try{const saved=JSON.parse(localStorage.getItem(PLAYER_SETTINGS_KEY)||"{}");return {...defaultPlayerSettings,...saved};}catch{return {...defaultPlayerSettings};}}
let playerSettings=readPlayerSettings();
function savePlayerSettings(){try{localStorage.setItem(PLAYER_SETTINGS_KEY,JSON.stringify(playerSettings));}catch(error){console.warn("No se pudieron guardar los ajustes del reproductor",error);}}
function applyPlayerSettings(){
  $("speed").value=playerSettings.speed;
  $("subs").value=playerSettings.subs;
  $("brightness").value=playerSettings.brightness;
  $("contrast").value=playerSettings.contrast;
  $("fit").value=playerSettings.fit;
  video.playbackRate(Number(playerSettings.speed)||1);
  const media=$("player").querySelector("video");
  if(media){media.style.filter="brightness("+playerSettings.brightness+"%) contrast("+playerSettings.contrast+"%)";media.style.objectFit=playerSettings.fit;}
}
function hero(item){selected=item;$("heroTitle").textContent=item.title;$("heroDesc").textContent=item.description;$("hero").style.backgroundImage='linear-gradient(0deg,#080b16,transparent 75%),linear-gradient(90deg,#080b16 0%,#080b1688 55%,transparent),url("'+(item.backdrop||item.poster||"")+'")';}
function card(item){const b=document.createElement("button");b.className="card";if(item.poster){const img=document.createElement("img");img.src=item.poster;img.alt=item.title;img.onerror=()=>img.remove();b.append(img)}else{const f=document.createElement("div");f.className="fallback";f.textContent=item.title;b.append(f)}const info=document.createElement("div");info.className="info";info.textContent=item.title;const sm=document.createElement("small");sm.textContent=item.year+" · "+item.genre;info.append(sm);b.append(info);b.onclick=()=>open(item);b.onmouseenter=()=>hero(item);return b}
function render(q=""){rows.innerHTML="";const list=catalog.filter(x=>(x.title+" "+x.genre).toLowerCase().includes(q.toLowerCase()));const section=document.createElement("section");section.className="row";const h=document.createElement("h2");h.textContent=q?"Resultados":"Tendencias ahora";section.append(h);const slider=document.createElement("div");slider.className="slider";list.forEach(x=>slider.append(card(x)));section.append(slider);rows.append(section)}
const video=videojs("player",{controls:true,fluid:false,playbackRates:[.5,1,1.25,1.5,2],controlBar:{pictureInPictureToggle:true}});
function open(item){selected=item;$("playerTitle").textContent=item.title;video.src({src:item.src,type:"video/mp4"});$("subs").innerHTML='<option value="off">Desactivados</option>';playerView.classList.add("open");playerView.setAttribute("aria-hidden","false");applyPlayerSettings();video.play().catch(()=>{});}
function close(){video.pause();playerView.classList.remove("open");playerView.setAttribute("aria-hidden","true");$("settingsDrawer").classList.remove("open");}
$("heroPlay").onclick=()=>open(selected);$("heroInfo").onclick=()=>open(selected);$("btnBack").onclick=close;$("btnSettings").onclick=()=>$("settingsDrawer").classList.toggle("open");$("settingsClose").onclick=()=>$("settingsDrawer").classList.remove("open");$("search").oninput=e=>render(e.target.value);
$("speed").onchange=e=>{playerSettings.speed=e.target.value;video.playbackRate(Number(e.target.value));savePlayerSettings();};
$("subs").onchange=e=>{playerSettings.subs=e.target.value;savePlayerSettings();};
$("fit").onchange=e=>{playerSettings.fit=e.target.value;video.el().querySelector("video").style.objectFit=e.target.value;savePlayerSettings();};
["brightness","contrast"].forEach(id=>$(id).oninput=()=>{const v=$("player").querySelector("video");playerSettings[id]=$(id).value;v.style.filter="brightness("+playerSettings.brightness+"%) contrast("+playerSettings.contrast+"%)";savePlayerSettings();});
$("btnFullscreen").onclick=()=>{if(!document.fullscreenElement)playerView.requestFullscreen?.();else document.exitFullscreen?.()};
$("btnPiP").onclick=async()=>{const v=$("player").querySelector("video");try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await v.requestPictureInPicture()}catch(e){}};
function bindZone(id,delta){let last=0;$(id).addEventListener("pointerup",()=>{const now=Date.now();if(now-last<300){video.currentTime(Math.max(0,video.currentTime()+delta*10));last=0}else last=now;});}
bindZone("zoneLeft",-1);bindZone("zoneRight",1);
document.addEventListener("keydown",e=>{if(!playerView.classList.contains("open"))return;if(e.key==="Escape")close();if(e.code==="ArrowRight")video.currentTime(video.currentTime()+10);if(e.code==="ArrowLeft")video.currentTime(Math.max(0,video.currentTime()-10));});
window.addEventListener("scroll",()=>$("nav").classList.toggle("solid",scrollY>30),{passive:true});
const adminButton=$("adminHomeButton");
window.addEventListener("message",event=>{
  if(event.origin!==location.origin||event.source!==window.parent)return;
  if(event.data?.type==="MIANIME_ADMIN_STATUS")adminButton.style.display=event.data.enabled?"inline-flex":"none";
});
adminButton.onclick=()=>window.parent.postMessage({type:"MIANIME_ADMIN_OPEN"},location.origin);
window.parent.postMessage({type:"MIANIME_ADMIN_STATUS_REQUEST"},location.origin);
hero(catalog[0]);render();
})();