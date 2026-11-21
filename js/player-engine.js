/* Mi Anime Player V2 — motor propio sobre HTML5 + HLS.js.
   No usa Video.js, Mux ni Cloudinary. La UI y el estado pertenecen a Mi Anime. */
(function(){
  function create(video, opts={}){
    const root=video.closest('#playerStage')||video.parentElement;
    let hls=null, listeners=new Map(), currentType='', currentSrc='';
    const on=(name,fn)=>{video.addEventListener(name,fn);return fn};
    const off=(name,fn)=>video.removeEventListener(name,fn);
    const emit=(name,data)=>{(listeners.get(name)||[]).forEach(fn=>fn(data));};
    const api={
      el:()=>root,
      videoWidth:()=>video.videoWidth,
      videoHeight:()=>video.videoHeight,
      currentTime(v){if(v===undefined)return video.currentTime;video.currentTime=v;},
      duration(){return video.duration;},
      paused(){return video.paused;},
      playbackRate(v){if(v===undefined)return video.playbackRate;video.playbackRate=v;},
      play(){return video.play();},
      pause(){video.pause();},
      reset(){destroySource();},
      src(source){
        const src=typeof source==='string'?source:source?.src||'';
        const type=typeof source==='string'?'':(source?.type||'');
        setSource(src,type);
      },
      one(name,fn){const once=(e)=>{off(name,once);fn(e)};on(name,once);},
      on(name,fn){on(name,fn);return api;},
      off(name,fn){if(fn)off(name,fn);else{const clone=video.cloneNode(true);void clone;}},
      trigger(name){emit(name);},
      error(){return null;},
      userActive(){},
      qualityLevels(){return hls?hls.levels.map((l,i)=>({id:i,height:l.height,width:l.width,bitrate:l.bitrate})):[];},
      addRemoteTextTrack({src,label,srclang,default:makeDefault}={}){
        const track=document.createElement('track');
        track.kind='subtitles';track.label=label||'Subtítulos';track.srclang=srclang||'es';track.src=src;
        if(makeDefault)track.default=true;video.appendChild(track);return track;
      },
      removeRemoteTextTrack(track){const el=track?.track?track:track?.parentElement;el?.remove?.();},
      destroy(){destroySource();video.removeAttribute('src');video.load();},
      isHls:()=>!!hls,
      hls:()=>hls,
      source:()=>currentSrc
    };
    function destroyHls(){if(hls){try{hls.destroy()}catch(e){}hls=null;}}
    function destroySource(){destroyHls();video.pause();video.removeAttribute('src');video.load();currentSrc='';currentType='';}
    function setSource(src,type=''){
      destroyHls();video.pause();video.removeAttribute('src');video.load();
      currentSrc=src;currentType=type||inferType(src);
      if(!src)return;
      const isHls=/\.m3u8(?:$|[?#])/i.test(src);
      if(isHls && window.Hls && Hls.isSupported()){
        hls=new Hls({enableWorker:true,lowLatencyMode:false,backBufferLength:90});
        hls.on(Hls.Events.ERROR,(event,data)=>{
          if(data?.fatal){emit('error',{fatal:true,code:data.type,message:data.details||'Error HLS'});if(data.type==='networkError')hls.startLoad();else if(data.type==='mediaError')hls.recoverMediaError();}
        });
        hls.on(Hls.Events.MANIFEST_PARSED,()=>{emit('loadedmetadata');emit('qualitychange',api.qualityLevels())});
        hls.on(Hls.Events.LEVEL_SWITCHED,()=>emit('qualitychange',api.qualityLevels()));
        hls.loadSource(src);hls.attachMedia(video);
      }else{
        video.src=src;video.load();
        if(isHls&&!video.canPlayType('application/vnd.apple.mpegurl'))emit('error',{fatal:true,code:4,message:'Este navegador no soporta HLS nativo.'});
      }
    }
    function inferType(src){if(/\.m3u8/i.test(src))return'application/x-mpegURL';if(/\.webm/i.test(src))return'video/webm';if(/\.mpd/i.test(src))return'application/dash+xml';return'video/mp4'}
    ['loadedmetadata','playing','pause','waiting','stalled','ended','timeupdate','durationchange','canplay','seeking','seeked'].forEach(name=>on(name,e=>emit(name,e)));on('error',()=>emit('error',{fatal:true,code:video.error?.code||4,message:video.error?.message||'Error HTML5'}));
    root?.querySelector('#playerPlayToggle')?.addEventListener('click',()=>video.paused?video.play():video.pause());
    root?.querySelector('#playerMuteToggle')?.addEventListener('click',()=>{video.muted=!video.muted;updateMuteLabel()});
    root?.querySelector('#playerProgress')?.addEventListener('input',e=>{if(Number.isFinite(video.duration))video.currentTime=video.duration*(Number(e.target.value)/1000)});
    root?.querySelector('#playerVolume')?.addEventListener('input',e=>{video.volume=Math.max(0,Math.min(1,Number(e.target.value)/100))});
    root?.querySelector('#playerCenterPlay')?.addEventListener('click',()=>video.paused?video.play():video.pause());
    root?.querySelector('#playerNativeFullscreen')?.addEventListener('click',()=>toggleFullscreen());
    on('play',()=>updateUi());on('pause',()=>updateUi());on('timeupdate',()=>updateUi());on('volumechange',()=>updateMuteLabel());
    function updateMuteLabel(){const b=root?.querySelector('#playerMuteToggle');if(b)b.textContent=video.muted||video.volume===0?'🔇':'🔊'}
    function updateUi(){const p=root?.querySelector('#playerPlayToggle'),c=root?.querySelector('#playerCenterPlay');if(p)p.textContent=video.paused?'▶':'❚❚';if(c){c.textContent=video.paused?'▶':'❚❚';c.classList.toggle('is-playing',!video.paused)}const range=root?.querySelector('#playerProgress');if(range&&Number.isFinite(video.duration)&&video.duration>0)range.value=Math.round(video.currentTime/video.duration*1000);const cur=root?.querySelector('#playerCurrentTime'),dur=root?.querySelector('#playerDuration');if(cur)cur.textContent=format(video.currentTime);if(dur)dur.textContent=format(video.duration);}
    function format(v){if(!Number.isFinite(v)||v<0)return'00:00';const s=Math.floor(v),h=Math.floor(s/3600),m=Math.floor(s%3600/60),sec=s%60;return(h?String(h).padStart(2,'0')+':':'')+String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0')}
    async function toggleFullscreen(){const target=document.querySelector('#playerShell');if(!document.fullscreenElement){try{await target.requestFullscreen?.({navigationUI:'hide'})}catch(e){target?.classList.toggle('fake-player-fullscreen')}}else await document.exitFullscreen?.();}
    updateUi();updateMuteLabel();return api;
  }
  window.MiAnimePlayerV2={create};
})();