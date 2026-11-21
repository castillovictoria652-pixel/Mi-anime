/* Mi Anime · controles de experiencia del reproductor */
(()=>{
 'use strict';
 if(window.__miaInteractivePlayer) return;
 window.__miaInteractivePlayer=true;
 const modal=()=>document.getElementById('playerModal');
 const active=()=>{const m=modal();return !!m&&(m.classList.contains('open')||m.classList.contains('is-open'))};
 const player=()=>{try{return window.videojs?.getPlayer?.('player')||null}catch{return null}};
 const editable=e=>e.target?.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName||'');
 const seek=(p,n)=>{const d=Number(p.duration())||Infinity;p.currentTime(Math.max(0,Math.min(d,(Number(p.currentTime())||0)+n)))};
 document.addEventListener('keydown',e=>{
  if(!active()||editable(e)||e.ctrlKey||e.metaKey||e.altKey) return;
  const p=player();if(!p||!p.readyState?.()) return;
  let used=true;
  switch(e.key){
   case ' ':case 'k':case 'K':p.paused()?p.play()?.catch?.(()=>{}):p.pause();break;
   case 'ArrowLeft':seek(p,-5);break;
   case 'ArrowRight':seek(p,5);break;
   case 'j':case 'J':seek(p,-10);break;
   case 'l':case 'L':seek(p,10);break;
   case 'ArrowUp':p.volume(Math.min(1,p.volume()+.1));break;
   case 'ArrowDown':p.volume(Math.max(0,p.volume()-.1));break;
   case 'm':case 'M':p.muted(!p.muted());break;
   case 'f':case 'F':document.getElementById('fullscreenButton')?.click();break;
   case '[':document.getElementById('subtitleSyncMinus')?.click();break;
   case ']':document.getElementById('subtitleSyncPlus')?.click();break;
   default:used=false;
  }
  if(used){e.preventDefault();e.stopPropagation()}
 },true);
 document.addEventListener('wheel',e=>{
  const row=e.target.closest?.('.poster-row,.netflix-row');
  if(row&&row.scrollWidth>row.clientWidth&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){
   row.scrollLeft+=e.deltaY;e.preventDefault();
  }
 },{passive:false});
})();
