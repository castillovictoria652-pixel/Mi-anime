/* Mi Anime — reproductor unificado web + Android WebView. */
(() => {
  'use strict';
  function init() {
    const modal=document.getElementById('playerModal'), shell=document.getElementById('playerShell');
    const stage=document.getElementById('playerStage'), video=document.getElementById('player');
    if(!modal||!shell||!stage||!video||stage.dataset.miaPlayerReady==='1')return;
    stage.dataset.miaPlayerReady='1';
    const legacy=shell.querySelector('.player-tools');
    if(legacy){legacy.hidden=true;legacy.setAttribute('aria-hidden','true');}
    video.controls=false;
    const controls=document.createElement('div');
    controls.className='mia-player-controls';
    controls.setAttribute('aria-label','Controles del reproductor');
    controls.innerHTML=[
      '<button class="mia-big-play" type="button" aria-label="Reproducir">▶</button>',
      '<div class="mia-bottom"><div class="mia-timeline"><div class="mia-track"><span class="mia-buffer"></span><input class="mia-seek" type="range" min="0" max="1000" step="1" value="0" aria-label="Buscar posición"></div>',
      '<div class="mia-time"><span class="mia-current">0:00</span><span class="mia-duration">--:--</span></div></div>',
      '<div class="mia-actions"><button class="mia-play" type="button" aria-label="Reproducir o pausar">▶</button><button class="mia-back" type="button" aria-label="Retroceder 10 segundos">−10</button><button class="mia-forward" type="button" aria-label="Avanzar 10 segundos">+10</button>',
      '<button class="mia-mute" type="button" aria-label="Silenciar">🔊</button><input class="mia-volume" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volumen">',
      '<select class="mia-speed" aria-label="Velocidad"><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select>',
      '<select class="mia-quality" aria-label="Calidad"><option value="auto">Auto</option></select><button class="mia-subtitles" type="button">Subtítulos</button><button class="mia-upload" type="button">Archivo</button><button class="mia-sync-minus" type="button" aria-label="Adelantar subtítulos medio segundo">−0.5s</button><button class="mia-sync-plus" type="button" aria-label="Retrasar subtítulos medio segundo">+0.5s</button>',
      '<button class="mia-episodes" type="button">Episodios</button><button class="mia-prev" type="button" aria-label="Episodio anterior">‹</button><button class="mia-next" type="button" aria-label="Siguiente episodio">›</button><button class="mia-fullscreen" type="button" aria-label="Pantalla completa">⛶</button></div></div>'
    ].join('');
    stage.appendChild(controls);
    const q=s=>controls.querySelector(s), getEngine=()=>window.MiAnimePlayerEngine?.()||null;
    const media=()=>getEngine()?.el?.()||video, byId=id=>document.getElementById(id);
    const fmt=value=>{const n=Math.max(0,Math.floor(Number(value)||0)),h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=n%60;return h?h+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0'):m+':'+String(s).padStart(2,'0');};
    let idleTimer=0,dragging=false,qualitySignature='';
    function state(){const p=getEngine(),m=media();return{paused:p?.paused?.()??m.paused,time:Number(p?.currentTime?.()??m.currentTime)||0,duration:Number(p?.duration?.()??m.duration)||0,volume:Number(p?.volume?.()??m.volume)||0,muted:!!(p?.muted?.()??m.muted)};}
    function syncQuality(){const original=byId('qualitySelect'),select=q('.mia-quality');if(!original||!select)return;const options=[...original.options],signature=options.map(x=>x.value+'|'+x.textContent).join(';;');if(signature!==qualitySignature){const value=original.value||'auto';select.innerHTML='';options.forEach(option=>{const copy=document.createElement('option');copy.value=option.value;copy.textContent=option.textContent;select.appendChild(copy);});qualitySignature=signature;if(document.activeElement!==select)select.value=[...select.options].some(x=>x.value===value)?value:'auto';}else if(document.activeElement!==select&&select.value!==original.value)select.value=original.value||'auto';}
    function update(){const s=state();q('.mia-play').textContent=s.paused?'▶':'Ⅱ';q('.mia-big-play').textContent=s.paused?'▶':'Ⅱ';q('.mia-big-play').setAttribute('aria-label',s.paused?'Reproducir':'Pausar');controls.classList.toggle('is-paused',s.paused);if(!dragging)q('.mia-seek').value=s.duration?String(Math.round(s.time/s.duration*1000)):'0';q('.mia-current').textContent=fmt(s.time);q('.mia-duration').textContent=s.duration?fmt(s.duration):'--:--';q('.mia-seek').style.setProperty('--mia-progress',(Number(q('.mia-seek').value)/10)+'%');q('.mia-volume').value=String(s.muted?0:s.volume);q('.mia-mute').textContent=s.muted||s.volume===0?'🔇':'🔊';try{const ranges=media().buffered;q('.mia-buffer').style.width=ranges?.length&&s.duration?Math.max(0,Math.min(100,ranges.end(ranges.length-1)/s.duration*100))+'%':'0%';}catch{q('.mia-buffer').style.width='0%';}syncQuality();const external=byId('drivePlayer')?.classList.contains('hidden')===false;
controls.classList.toggle('is-external',external);
controls.setAttribute('aria-hidden',external?'true':'false');
controls.style.pointerEvents=external?'none':'';
byId('externalSourceLink')?.classList.toggle('mia-external-visible',external);}
    function show(){controls.classList.add('visible');clearTimeout(idleTimer);if(!state().paused)idleTimer=setTimeout(()=>controls.classList.remove('visible'),3200);}
    function togglePlay(){const p=getEngine(),m=media();if(p?.paused?.()??m.paused){Promise.resolve(p?.play?.()??m.play()).catch(()=>{const n=byId('playerNotice');if(n)n.textContent='Toca reproducir nuevamente para iniciar el vídeo.';});}else if(p?.pause)p.pause();else m.pause();show();}
    function seekBy(delta){const p=getEngine(),m=media(),s=state(),t=Math.max(0,Math.min(s.duration||Infinity,s.time+delta));if(p?.currentTime)p.currentTime(t);else m.currentTime=t;show();}
    function clickLegacy(id){const button=byId(id);if(button&&!button.disabled)button.click();show();}
    [q('.mia-play'),q('.mia-big-play')].forEach(button=>button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();togglePlay();}));
    q('.mia-back').addEventListener('click',()=>seekBy(-10));q('.mia-forward').addEventListener('click',()=>seekBy(10));
    q('.mia-mute').addEventListener('click',()=>{const p=getEngine(),m=media(),muted=state().muted;if(p?.muted)p.muted(!muted);else m.muted=!muted;update();show();});
    q('.mia-volume').addEventListener('input',e=>{const p=getEngine(),m=media(),v=Number(e.target.value);if(p?.volume)p.volume(v);else m.volume=v;if(p?.muted)p.muted(v===0);else m.muted=v===0;update();show();});
    q('.mia-speed').addEventListener('change',e=>{const p=getEngine(),m=media(),v=Number(e.target.value)||1;if(p?.playbackRate)p.playbackRate(v);else m.playbackRate=v;if(byId('playbackRate'))byId('playbackRate').value=String(v);show();});
    q('.mia-quality').addEventListener('change',e=>{const original=byId('qualitySelect');if(original){original.value=e.target.value;original.dispatchEvent(new Event('change',{bubbles:true}));}show();});
    q('.mia-subtitles').addEventListener('click',()=>clickLegacy('subtitleMenuButton'));
    q('.mia-upload').addEventListener('click',()=>{byId('localSubtitleInput')?.click();show();});
    q('.mia-sync-minus').addEventListener('click',()=>clickLegacy('subtitleSyncMinus'));
    q('.mia-sync-plus').addEventListener('click',()=>clickLegacy('subtitleSyncPlus'));
    q('.mia-episodes').addEventListener('click',()=>clickLegacy('episodesButton'));
    q('.mia-prev').addEventListener('click',()=>clickLegacy('prevEpisode'));
    q('.mia-next').addEventListener('click',()=>clickLegacy('nextEpisode'));
    q('.mia-fullscreen').addEventListener('click',()=>clickLegacy('fullscreenButton'));
    q('.mia-seek').addEventListener('pointerdown',()=>{dragging=true;show();});
    q('.mia-seek').addEventListener('input',e=>{const d=state().duration;if(d)q('.mia-current').textContent=fmt(d*Number(e.target.value)/1000);e.target.style.setProperty('--mia-progress',(Number(e.target.value)/10)+'%');});
    const commit=()=>{const s=state(),t=s.duration*Number(q('.mia-seek').value)/1000;if(s.duration&&Number.isFinite(t)){const p=getEngine(),m=media();if(p?.currentTime)p.currentTime(t);else m.currentTime=t;}dragging=false;update();show();};
    q('.mia-seek').addEventListener('change',commit);q('.mia-seek').addEventListener('pointerup',commit);q('.mia-seek').addEventListener('pointercancel',()=>{dragging=false;update();});
    stage.addEventListener('pointermove',show,{passive:true});stage.addEventListener('touchstart',show,{passive:true});
    stage.addEventListener('click',e=>{if(e.target.closest('.mia-player-controls,.player-top'))return;if(state().paused)show();else if(controls.classList.contains('visible'))controls.classList.remove('visible');else show();});
    ['play','playing','pause','loadedmetadata','durationchange','timeupdate','progress','seeking','seeked','ended','volumechange','waiting','stalled','error'].forEach(name=>video.addEventListener(name,()=>{update();if(name==='playing')show();}));
    document.addEventListener('fullscreenchange',update);document.addEventListener('webkitfullscreenchange',update);window.addEventListener('resize',update);window.addEventListener('orientationchange',()=>setTimeout(update,120));
    document.addEventListener('keydown',e=>{if(!modal.classList.contains('open')||/INPUT|SELECT|TEXTAREA/.test(e.target?.tagName||''))return;if(e.code==='Space'||e.key.toLowerCase()==='k'){e.preventDefault();togglePlay();}else if(e.key==='ArrowLeft')seekBy(-10);else if(e.key==='ArrowRight')seekBy(10);else if(e.key.toLowerCase()==='f')clickLegacy('fullscreenButton');else if(e.key.toLowerCase()==='m')q('.mia-mute').click();});
    const observer=new MutationObserver(()=>{if(modal.classList.contains('open')){update();show();}});observer.observe(modal,{attributes:true,attributeFilter:['class']});
    const frame=byId('drivePlayer');if(frame)new MutationObserver(update).observe(frame,{attributes:true,attributeFilter:['class','src']});
    update();show();
    window.addEventListener('mianime:player-autoplay-blocked',()=>{
      if(!modal.classList.contains('open'))return;
      controls.classList.add('visible');
      show();
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();