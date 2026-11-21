/* Mi Anime — Reproductor V2: motor HTML5 propio, sin Video.js */
export function createMiAnimePlayer(video, stage){
  if(!video) throw new Error('No se encontró el elemento de vídeo.');
  let controls=null, bindings=new Map(), hideTimer=null;

  const emit=(name, detail)=>{ const event=new CustomEvent(name,{detail}); video.dispatchEvent(event); };
  const on=(name, fn)=>{video.addEventListener(name,fn);return fn;};
  const off=(name, fn)=>{if(fn)video.removeEventListener(name,fn);};
  const one=(name, fn)=>{const once=(e)=>{off(name,once);fn(e)};on(name,once);return once;};

  function fmt(seconds){
    const s=Math.max(0,Number(seconds)||0), h=Math.floor(s/3600), m=Math.floor((s%3600)/60), sec=Math.floor(s%60);
    return h ? `${h}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}` : `${m}:${String(sec).padStart(2,'0')}`;
  }
  function buildControls(){
    if(controls) return;
    controls=document.createElement('div');
    controls.className='mianime-player-controls';
    controls.innerHTML=`
      <button type="button" data-pv="play" aria-label="Reproducir">▶</button>
      <span class="mianime-player-time" data-pv="current">0:00</span>
      <input data-pv="seek" type="range" min="0" max="1000" value="0" step="1" aria-label="Progreso">
      <span class="mianime-player-time" data-pv="duration">0:00</span>
      <button type="button" data-pv="mute" aria-label="Silenciar">🔊</button>
      <input data-pv="volume" type="range" min="0" max="1" value="1" step=".01" aria-label="Volumen">
      <button type="button" data-pv="pip" aria-label="Picture in picture">▣</button>
      <button type="button" data-pv="fullscreen" aria-label="Pantalla completa">⛶</button>`;
    stage.appendChild(controls);
    const q=s=>controls.querySelector(`[data-pv="${s}"]`);
    q('play').onclick=()=>video.paused?video.play().catch(()=>{}):video.pause();
    q('seek').oninput=e=>{
      if(Number.isFinite(video.duration)) video.currentTime=(Number(e.target.value)/1000)*video.duration;
    };
    q('mute').onclick=()=>{video.muted=!video.muted;update();};
    q('volume').oninput=e=>{video.volume=Number(e.target.value);video.muted=video.volume===0;update();};
    q('pip').onclick=async()=>{
      try{
        if(document.pictureInPictureElement) await document.exitPictureInPicture();
        else if(document.pictureInPictureEnabled&&video.requestPictureInPicture) await video.requestPictureInPicture();
      }catch(error){emit('playerwarning',{message:'Picture-in-picture no disponible'});}
    };
    q('fullscreen').onclick=()=>toggleFullscreen();
    ['mousemove','touchstart','click'].forEach(evt=>stage.addEventListener(evt,showControls,{passive:true}));
    video.addEventListener('play',update);video.addEventListener('pause',update);video.addEventListener('volumechange',update);
    video.addEventListener('timeupdate',update);video.addEventListener('loadedmetadata',update);video.addEventListener('durationchange',update);
    video.addEventListener('ended',update);
    video.addEventListener('dblclick',toggleFullscreen);
    update();
  }
  function update(){
    if(!controls)return;
    const p=video.duration?video.currentTime/video.duration:0;
    controls.querySelector('[data-pv="current"]').textContent=fmt(video.currentTime);
    controls.querySelector('[data-pv="duration"]').textContent=fmt(video.duration);
    controls.querySelector('[data-pv="seek"]').value=String(Math.round(p*1000));
    controls.querySelector('[data-pv="play"]').textContent=video.paused?'▶':'❚❚';
    controls.querySelector('[data-pv="mute"]').textContent=video.muted||video.volume===0?'🔇':'🔊';
    controls.querySelector('[data-pv="volume"]').value=String(video.muted?0:video.volume);
  }
  function showControls(){
    if(!controls)return;
    controls.classList.add('is-visible');
    clearTimeout(hideTimer);
    if(!video.paused)hideTimer=setTimeout(()=>controls.classList.remove('is-visible'),2800);
  }
  async function toggleFullscreen(){
    try{
      if(document.fullscreenElement===stage||document.fullscreenElement===video) await document.exitFullscreen();
      else if(stage.requestFullscreen) await stage.requestFullscreen({navigationUI:'hide'});
    }catch(error){emit('playerwarning',{message:'Pantalla completa no disponible'});}
  }
  buildControls();

  return {
    el:()=>stage,
    video:()=>video,
    on,
    off,
    one,
    trigger:(name,detail)=>emit(name,detail),
    play:()=>video.play(),
    pause:()=>video.pause(),
    reset:()=>{video.pause();video.removeAttribute('src');video.load();},
    src:value=>{
      const url=typeof value==='string'?value:value?.src||'';
      video.pause();video.removeAttribute('src');if(url)video.src=url;video.load();
    },
    currentTime:value=>value===undefined?video.currentTime:(video.currentTime=Number(value)||0),
    duration:()=>video.duration,
    playbackRate:value=>value===undefined?video.playbackRate:(video.playbackRate=Number(value)||1),
    error:()=>video.error?{code:video.error.code,message:video.error.message||'Error HTML5'}:null,
    userActive:()=>showControls(),
    qualityLevels:()=>({length:0}),
    hlsQualitySelector:()=>{},
    removeRemoteTextTrack:track=>{
      const node=track?.el?.()||track?.trackElement||track;
      if(node?.parentNode)node.parentNode.removeChild(node);
    },
    destroy:()=>{clearTimeout(hideTimer);controls?.remove();},
  };
}
