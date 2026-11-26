function createHtml5Fallback(video){
 let hls=null,dash=null,lastError=null;
 const listeners=new Map();
 const emit=(name,detail)=>video.dispatchEvent(new CustomEvent(name,{detail}));
 const clearEngines=()=>{if(hls){try{hls.destroy()}catch{}hls=null}if(dash){try{dash.reset()}catch{}dash=null}};
 const on=(name,fn)=>{if(typeof fn!=='function')return api;const wrapped=fn.bind(api),list=listeners.get(name)||[];list.push({fn,wrapped});listeners.set(name,list);video.addEventListener(name,wrapped);return api};
 const off=(name,fn)=>{const list=listeners.get(name)||[];for(const item of [...list])if(!fn||item.fn===fn){video.removeEventListener(name,item.wrapped);list.splice(list.indexOf(item),1)}return api};
 const one=(name,fn)=>{const once=event=>{off(name,once);fn.call(api,event)};return on(name,once)};
 const qualityLevels=()=>{
  if(hls?.levels)return hls.levels.map((level,index)=>({height:Number(level.height)||0,bitrate:Number(level.bitrate)||0,get enabled(){return hls?.currentLevel===index},set enabled(value){if(value&&hls)hls.currentLevel=index}}));
  if(dash?.getBitrateInfoListFor)return (dash.getBitrateInfoListFor('video')||[]).map((level,index)=>({height:Number(level.height)||0,bitrate:Number(level.bitrate)||0,get enabled(){try{return dash?.getQualityFor('video')===index}catch{return false}},set enabled(value){if(value&&dash)dash.setQualityFor('video',index,true)}}));
  return [];
 };
 const api={
  el:()=>video,on,off,one,trigger:name=>emit(name),
  reset(){clearEngines();lastError=null;video.pause();video.removeAttribute('src');video.querySelectorAll('source').forEach(x=>x.remove());video.load();return api},
  src(source){
   clearEngines();lastError=null;
   const url=typeof source==='string'?source:source?.src,type=typeof source==='object'?source.type:'';
   if(!url)throw new TypeError('La fuente de vídeo está vacía.');
   const isHls=type==='application/x-mpegURL'||type==='application/vnd.apple.mpegurl'||/\.m3u8(?:$|[?#])/i.test(url);
   const isDash=type==='application/dash+xml'||/\.mpd(?:$|[?#])/i.test(url);
   if(isHls&&window.Hls?.isSupported?.()){
    hls=new window.Hls({enableWorker:true,lowLatencyMode:false,capLevelToPlayerSize:true,backBufferLength:30,maxBufferLength:30});
    hls.on(window.Hls.Events.ERROR,(_event,data)=>{if(data?.fatal){lastError={code:data.type==='networkError'?2:3,message:data.details||'Error HLS'};emit('error')}});
    hls.attachMedia(video);hls.on(window.Hls.Events.MEDIA_ATTACHED,()=>hls?.loadSource(url));
   }else if(isDash&&window.dashjs?.MediaPlayer){
    dash=window.dashjs.MediaPlayer().create();
    dash.initialize(video,url,false);
    dash.on(window.dashjs.MediaPlayer.events.ERROR,event=>{lastError={code:2,message:event?.error?.message||event?.event?.message||'Error DASH'};emit('error')});
   }else{video.src=url;video.load()}
   return api;
  },
  play:()=>video.play(),pause:()=>video.pause(),paused:()=>video.paused,
  currentTime(value){if(value===undefined)return video.currentTime;video.currentTime=Math.max(0,Number(value)||0);return video.currentTime},
  duration:()=>Number.isFinite(video.duration)?video.duration:0,
  playbackRate(value){if(value===undefined)return video.playbackRate;video.playbackRate=Number(value)||1;return video.playbackRate},
  volume(value){if(value===undefined)return video.volume;video.volume=Math.max(0,Math.min(1,Number(value)||0));return video.volume},
  muted(value){if(value===undefined)return video.muted;video.muted=!!value;return video.muted},
  videoWidth:()=>video.videoWidth,videoHeight:()=>video.videoHeight,error:()=>lastError||video.error,
  qualityLevels,
  setQuality(value){
   if(hls){if(value==='auto')hls.currentLevel=-1;else hls.currentLevel=Number(value)}
   else if(dash){if(value==='auto')dash.updateSettings({streaming:{abr:{autoSwitchBitrate:{video:true}}}});else{dash.updateSettings({streaming:{abr:{autoSwitchBitrate:{video:false}}}});dash.setQualityFor('video',Number(value),true)}}
   return api;
  },
  userActive:()=>api,
  addRemoteTextTrack(options){const track=document.createElement('track');track.kind=options.kind||'subtitles';track.label=options.label||'Subtítulos';track.srclang=options.srclang||'es';track.src=options.src;if(options.default)track.default=true;video.appendChild(track);return track},
  removeRemoteTextTrack(track){(track?.track?track:track)?.remove?.();return api},
  dispose(){api.reset();for(const name of [...listeners.keys()])off(name);return api}
 };
 return api;
}

export function createNativePlayer(video){
 if(!(video instanceof HTMLVideoElement))throw new TypeError('Se necesita un elemento video HTML5.');
 if(typeof window.videojs!=='function')return createHtml5Fallback(video);
 const player=window.videojs(video,{controls:true,fluid:false,responsive:true,playbackRates:[0.5,0.75,1,1.25,1.5,2],controlBar:{pictureInPictureToggle:true},html5:{vhs:{overrideNative:true,enableLowInitialPlaylist:true,smoothQualityChange:true},nativeAudioTracks:false,nativeVideoTracks:false}});
 let dash=null,lastError=null;
 const listeners=new Map();
 const clearDash=()=>{if(dash){try{dash.reset()}catch{}dash=null}};
 const api={
  el:()=>player.el(),
  on(name,fn){if(typeof fn!=='function')return api;player.on(name,fn);const list=listeners.get(name)||[];list.push(fn);listeners.set(name,list);return api},
  off(name,fn){const list=listeners.get(name)||[];for(const callback of [...list])if(!fn||callback===fn){player.off(name,callback);list.splice(list.indexOf(callback),1)}return api},
  one:(name,fn)=>(player.one(name,fn),api),
  trigger:name=>player.trigger(name),
  reset(){clearDash();lastError=null;player.pause();player.reset();return api},
  src(source){
   clearDash();lastError=null;
   const src=typeof source==='string'?source:source?.src,type=typeof source==='object'?source.type:'';
   if(!src)throw new TypeError('La fuente de vídeo está vacía.');
   if((type==='application/dash+xml'||/\.mpd(?:$|[?#])/i.test(src))&&window.dashjs?.MediaPlayer){
    dash=window.dashjs.MediaPlayer().create();dash.initialize(player.tech(true).el(),src,false);
    dash.on(window.dashjs.MediaPlayer.events.ERROR,event=>{lastError={code:2,message:event?.error?.message||event?.event?.message||'Error DASH'};player.error(lastError);player.trigger('error')});
   }else player.src({src,type:type||undefined});
   return api;
  },
  play:()=>player.play(),pause:()=>player.pause(),paused:()=>player.paused(),
  currentTime(value){if(value===undefined)return player.currentTime();player.currentTime(Math.max(0,Number(value)||0));return player.currentTime()},
  duration:()=>Number.isFinite(player.duration())?player.duration():0,
  playbackRate(value){if(value===undefined)return player.playbackRate();player.playbackRate(Number(value)||1);return player.playbackRate()},
  volume(value){if(value===undefined)return player.volume();player.volume(Math.max(0,Math.min(1,Number(value)||0)));return player.volume()},
  muted(value){if(value===undefined)return player.muted();player.muted(!!value);return player.muted()},
  videoWidth:()=>player.videoWidth(),videoHeight:()=>player.videoHeight(),
  error:()=>lastError||player.error(),
  qualityLevels(){
   if(dash?.getBitrateInfoListFor)return (dash.getBitrateInfoListFor('video')||[]).map((level,index)=>({height:Number(level.height)||0,bitrate:Number(level.bitrate)||0,get enabled(){try{return dash?.getQualityFor('video')===index}catch{return false}},set enabled(value){if(value&&dash)dash.setQualityFor('video',index,true)}}));
   const list=player.qualityLevels?.();if(list?.length)return Array.from({length:list.length},(_,i)=>list[i]);
   const reps=player.tech(true)?.vhs?.representations?.()||[];
   return reps.map(r=>({height:r.height,bitrate:r.bandwidth,get enabled(){return r.enabled()},set enabled(value){r.enabled(!!value)}}));
  },
  setQuality(value){
   if(dash){if(value==='auto')dash.updateSettings({streaming:{abr:{autoSwitchBitrate:{video:true}}}});else{dash.updateSettings({streaming:{abr:{autoSwitchBitrate:{video:false}}}});dash.setQualityFor('video',Number(value),true)}return api}
   if(value==='auto'){const list=player.qualityLevels?.();if(list){for(let i=0;i<list.length;i++)list[i].enabled=true}else for(const r of player.tech(true)?.vhs?.representations?.()||[])r.enabled(true);return api}
   const list=player.qualityLevels?.();if(list?.length){for(let i=0;i<list.length;i++)list[i].enabled=i===Number(value)}else{const reps=player.tech(true)?.vhs?.representations?.()||[];for(let i=0;i<reps.length;i++)reps[i].enabled(i===Number(value))}
   return api;
  },
  userActive:value=>{if(value===undefined)return player.userActive();player.userActive(!!value);return api},
  addRemoteTextTrack:options=>player.addRemoteTextTrack(options,false),
  removeRemoteTextTrack:track=>{try{player.removeRemoteTextTrack(track)}catch{}return api},
  dispose(){clearDash();player.dispose();for(const [name,list] of listeners)for(const fn of list)player.off(name,fn);listeners.clear()}
 };
 player.on('error',()=>{const error=player.error();if(error)lastError=error});
 return api;
}
