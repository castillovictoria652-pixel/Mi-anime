(function(){
'use strict';
function init(){
 const modal=document.getElementById('playerModal');
 const stage=document.getElementById('playerStage');
 const video=document.getElementById('player');
 if(!modal||!stage||!video||stage.dataset.mi2==='1')return;
 stage.dataset.mi2='1';
 stage.querySelector('.na-controls')?.remove();
 const controls=document.createElement('div');
 controls.className='mi2-controls';
 controls.innerHTML='<button class="mi2-big" type="button" aria-label="Reproducir">▶</button><input class="mi2-seek" aria-label="Posición del vídeo" type="range" min="0" max="1000" value="0"><div class="mi2-row"><button data-x="p" type="button" aria-label="Reproducir o pausar">▶</button><button data-x="b" type="button" aria-label="Retroceder 10 segundos">−10</button><button data-x="n" type="button" aria-label="Avanzar 10 segundos">+10</button><button data-x="m" type="button" aria-label="Silenciar">🔊</button><input data-x="vol" aria-label="Volumen" type="range" min="0" max="1" step=".05" value="1"><span data-x="time">0:00 / 0:00</span><select data-x="rate" aria-label="Velocidad"><option value=".5">.5×</option><option value=".75">.75×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select><button data-x="cc" type="button">CC</button><button data-x="f" type="button" aria-label="Pantalla completa">⛶</button></div>';
 stage.append(controls);
 const q=s=>controls.querySelector(s);
 const engine=()=>window.MiAnimePlayerEngine?.()||null;
 const media=()=>engine()?.el?.()||video;
 const state=()=>{const p=engine(),v=media();return{time:Number(v.currentTime)||0,duration:Number(v.duration)||0,paused:v.paused,muted:v.muted,volume:v.volume};};
 const format=n=>{n=Math.max(0,Math.floor(Number(n)||0));return (n>=3600?Math.floor(n/3600)+':':'')+String(Math.floor(n%3600/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');};
 const update=()=>{const s=state();q('.mi2-seek').value=s.duration?String(Math.round(s.time/s.duration*1000)):'0';q('[data-x=time]').textContent=format(s.time)+' / '+(s.duration?format(s.duration):'--:--');q('.mi2-big').textContent=s.paused?'▶':'Ⅱ';q('[data-x=p]').textContent=s.paused?'▶':'Ⅱ';q('[data-x=m]').textContent=s.muted||s.volume===0?'🔇':'🔊';q('[data-x=vol]').value=String(s.muted?0:s.volume);};
 const play=async()=>{const v=media();try{if(v.paused){const result=v.play();if(result&&typeof result.then==='function')await result;}else v.pause();document.getElementById('playerNotice')&&(document.getElementById('playerNotice').textContent='');}catch(err){const notice=document.getElementById('playerNotice');if(notice)notice.textContent='El navegador bloqueó el inicio automático. Toca ▶ para iniciar el vídeo.';}update();};
 q('.mi2-big').addEventListener('click',e=>{e.preventDefault();e.stopPropagation();void play();});
 q('[data-x=p]').addEventListener('click',e=>{e.preventDefault();e.stopPropagation();void play();});
 q('[data-x=b]').addEventListener('click',e=>{e.preventDefault();const v=media();try{v.currentTime=Math.max(0,(v.currentTime||0)-10);}catch{}update();});
 q('[data-x=n]').addEventListener('click',e=>{e.preventDefault();const v=media();try{v.currentTime=Math.min(Number.isFinite(v.duration)?v.duration:Infinity,(v.currentTime||0)+10);}catch{}update();});
 q('[data-x=m]').addEventListener('click',e=>{e.preventDefault();const v=media();v.muted=!v.muted;update();});
 q('[data-x=vol]').addEventListener('input',e=>{const v=media();v.volume=Math.max(0,Math.min(1,Number(e.target.value)));v.muted=v.volume===0;update();});
 q('[data-x=rate]').addEventListener('change',e=>{media().playbackRate=Number(e.target.value)||1;});
 q('[data-x=cc]').addEventListener('click',e=>{e.preventDefault();document.getElementById('subtitleMenuButton')?.click();});
 q('[data-x=f]').addEventListener('click',e=>{e.preventDefault();const target=stage;try{if(!document.fullscreenElement&&target.requestFullscreen)target.requestFullscreen().catch(()=>{});else if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});else{const z=!modal.classList.contains('fake-player-fullscreen');modal.classList.toggle('fake-player-fullscreen',z);document.body.classList.toggle('fake-player-open',z);window.MiAnimeAndroid?.setOrientation?.(z?'landscape':'auto');window.MiAnimeAndroid?.setImmersiveMode?.(z);}}catch{}});
 q('.mi2-seek').addEventListener('input',e=>{const v=media(),d=Number(v.duration);if(Number.isFinite(d)&&d>0){try{v.currentTime=d*Number(e.target.value)/1000;}catch{}}});
 ['play','playing','pause','loadedmetadata','durationchange','timeupdate','progress','ended','waiting','stalled','volumechange','error','seeked'].forEach(name=>video.addEventListener(name,update));
 video.controls=false;
 video.playsInline=true;
 video.preload='metadata';
 video.style.objectFit='contain';
 update();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();