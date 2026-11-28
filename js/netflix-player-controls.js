/* Mi Anime — reproductor nuevo basado en el motor native-player.js.
 * La UI no crea otro reproductor ni cambia las fuentes: controla el mismo motor
 * que app.js utiliza para MP4, HLS y DASH.
 */
(() => {
  'use strict';

  function init() {
    const modal = document.getElementById('playerModal');
    const shell = document.getElementById('playerShell');
    const stage = document.getElementById('playerStage');
    const video = document.getElementById('player');
    if (!modal || !shell || !stage || !video || stage.dataset.mianimePlayerReady === '1') return;
    stage.dataset.mianimePlayerReady = '1';

    const controls = document.createElement('div');
    controls.className = 'na-controls';
    controls.innerHTML = `
      <button class="na-center" type="button" aria-label="Reproducir">▶</button>
      <div class="na-timeline">
        <div class="na-progress-track"><span class="na-buffered"></span><input class="na-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="Progreso"></div>
        <div class="na-times"><span class="na-current">0:00</span><span class="na-duration">0:00</span></div>
      </div>
      <div class="na-control-row">
        <button class="na-play" type="button" aria-label="Reproducir">▶</button>
        <button class="na-back" type="button" aria-label="Retroceder 10 segundos">−10</button>
        <button class="na-forward" type="button" aria-label="Avanzar 10 segundos">+10</button>
        <button class="na-mute" type="button" aria-label="Silenciar">🔊</button>
        <input class="na-volume" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volumen">
        <select class="na-speed" aria-label="Velocidad">
          <option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1" selected>1×</option>
          <option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option>
        </select>
        <button class="na-cc" type="button" aria-label="Subtítulos">CC</button>
        <button class="na-full" type="button" aria-label="Pantalla completa">⛶</button>
      </div>`;
    stage.appendChild(controls);

    const q = s => controls.querySelector(s);
    const engine = () => window.MiAnimePlayerEngine?.() || null;
    const media = () => engine()?.el?.() || video;
    const playButtons = [q('.na-play'), q('.na-center')];
    const seek = q('.na-seek'), volume = q('.na-volume'), speed = q('.na-speed');
    const current = q('.na-current'), duration = q('.na-duration'), buffered = q('.na-buffered');
    let idleTimer = 0, dragging = false;

    const fmt = value => {
      const n = Math.max(0, Math.floor(Number(value) || 0));
      const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60;
      return h ? `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}` : `${m}:${String(s).padStart(2,'0')}`;
    };
    const state = () => {
      const p = engine(), m = media();
      return {
        paused: p?.paused?.() ?? m.paused,
        time: Number(p?.currentTime?.() ?? m.currentTime) || 0,
        duration: Number(p?.duration?.() ?? m.duration) || 0,
        volume: Number(p?.volume?.() ?? m.volume) || 0,
        muted: !!(p?.muted?.() ?? m.muted)
      };
    };
    function update() {
      const s = state();
      playButtons.forEach(b => { b.textContent = s.paused ? '▶' : 'Ⅱ'; b.setAttribute('aria-label', s.paused ? 'Reproducir' : 'Pausar'); });
      controls.classList.toggle('is-paused', s.paused);
      if (!dragging) seek.value = s.duration > 0 ? String(Math.round(s.time / s.duration * 1000)) : '0';
      current.textContent = fmt(s.time); duration.textContent = fmt(s.duration);
      seek.style.setProperty('--na-progress', (Number(seek.value) / 10) + '%');
      volume.value = String(s.muted ? 0 : s.volume);
      q('.na-mute').textContent = s.muted || s.volume === 0 ? '🔇' : '🔊';
      const b = mBuffered(media());
      buffered.style.width = b + '%';
    }
    function mBuffered(m) {
      try {
        if (!m?.buffered?.length || !m.duration) return 0;
        return Math.min(100, m.buffered.end(m.buffered.length - 1) / m.duration * 100);
      } catch { return 0; }
    }
    function show() {
      controls.classList.add('visible'); clearTimeout(idleTimer);
      if (!state().paused) idleTimer = setTimeout(() => controls.classList.remove('visible'), 3000);
    }
    function togglePlay() {
      const p = engine(), m = media();
      if ((p?.paused?.() ?? m.paused)) Promise.resolve(p?.play?.() ?? m.play()).catch(() => {});
      else p?.pause?.() ?? m.pause();
      show();
    }
    function seekBy(delta) {
      const p = engine(), m = media(), t = Number(p?.currentTime?.() ?? m.currentTime) || 0;
      const d = Number(p?.duration?.() ?? m.duration) || 0;
      const next = Math.max(0, Math.min(d || Infinity, t + delta));
      if (p?.currentTime) p.currentTime(next); else m.currentTime = next;
      show();
    }
    function setFullscreen(enabled) {
      modal.classList.toggle('fake-player-fullscreen', enabled);
      document.body.classList.toggle('fake-player-open', enabled);
      q('.na-full').textContent = enabled ? '⛶' : '⛶';
      q('.na-full').setAttribute('aria-label', enabled ? 'Salir de pantalla completa' : 'Pantalla completa');
      try {
        window.MiAnimeAndroid?.setOrientation?.(enabled ? 'landscape' : 'auto');
        window.MiAnimeAndroid?.setImmersiveMode?.(!!enabled);
      } catch {}
      requestAnimationFrame(() => fit());
      show();
    }
    function fit() {
      const m = media();
      const w = Number(m?.videoWidth || video.videoWidth), h = Number(m?.videoHeight || video.videoHeight);
      stage.classList.toggle('video-is-portrait', !!(w && h && h > w));
      stage.classList.toggle('video-is-landscape', !!(w && h && w >= h));
      m?.style?.setProperty('object-fit', 'contain', 'important');
      m?.style?.setProperty('object-position', 'center center', 'important');
      video.style.setProperty('object-fit', 'contain', 'important');
      video.style.setProperty('object-position', 'center center', 'important');
    }

    playButtons.forEach(b => b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); togglePlay(); }));
    q('.na-back').addEventListener('click', () => seekBy(-10));
    q('.na-forward').addEventListener('click', () => seekBy(10));
    q('.na-mute').addEventListener('click', () => { const p=engine(),m=media(); const muted=!!(p?.muted?.() ?? m.muted); if(p?.muted)p.muted(!muted); else m.muted=!muted; update(); show(); });
    volume.addEventListener('input', e => { const v=Number(e.target.value); const p=engine(),m=media(); if(p?.volume)p.volume(v); else m.volume=v; if(v===0){if(p?.muted)p.muted(true);else m.muted=true;} else {if(p?.muted)p.muted(false);else m.muted=false;} update(); show(); });
    speed.addEventListener('change', e => { const p=engine(),m=media(); if(p?.playbackRate)p.playbackRate(Number(e.target.value)); else m.playbackRate=Number(e.target.value); show(); });
    q('.na-cc').addEventListener('click', () => document.getElementById('subtitleMenuButton')?.click());
    q('.na-full').addEventListener('click', () => setFullscreen(!modal.classList.contains('fake-player-fullscreen')));
    seek.addEventListener('pointerdown', () => { dragging=true; show(); });
    seek.addEventListener('input', () => { const s=state(); current.textContent=fmt(s.duration*Number(seek.value)/1000); seek.style.setProperty('--na-progress',(Number(seek.value)/10)+'%'); });
    const commit = () => { const s=state(); const t=s.duration*Number(seek.value)/1000; if(Number.isFinite(t)){const p=engine(),m=media(); if(p?.currentTime)p.currentTime(t);else m.currentTime=t;} dragging=false; update(); };
    seek.addEventListener('change', commit); seek.addEventListener('pointerup', commit); seek.addEventListener('pointercancel', () => {dragging=false;update();});

    stage.addEventListener('click', e => {
      if (e.target.closest('.na-controls') || e.target.closest('.player-top')) return;
      show();
      if (!state().paused) controls.classList.toggle('visible');
    });
    video.addEventListener('click', e => { if (!e.target.closest?.('.na-controls')) show(); });
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', () => setTimeout(fit, 120));
    ['play','playing','pause','loadedmetadata','durationchange','timeupdate','progress','seeking','seeked','ended','volumechange','waiting','stalled'].forEach(name => video.addEventListener(name, () => { update(); if(name==='loadedmetadata'||name==='durationchange')fit(); if(name==='playing')show(); }));
    document.addEventListener('keydown', e => {
      if (!modal.classList.contains('open') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.code==='Space'||e.key.toLowerCase()==='k'){e.preventDefault();togglePlay();}
      else if(e.key==='ArrowLeft'){seekBy(-10);}
      else if(e.key==='ArrowRight'){seekBy(10);}
      else if(e.key.toLowerCase()==='f'){setFullscreen(!modal.classList.contains('fake-player-fullscreen'));}
      else if(e.key.toLowerCase()==='m'){q('.na-mute').click();}
      else if(e.key==='Escape'&&modal.classList.contains('fake-player-fullscreen'))setFullscreen(false);
    });
    const observer = new MutationObserver(() => { if(modal.classList.contains('open')){show();update();fit();} });
    observer.observe(modal,{attributes:true,attributeFilter:['class']});
    update(); fit();
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();