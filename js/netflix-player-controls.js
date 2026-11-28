/* Mi Anime · reproductor táctil estilo Netflix.
   Controles propios superpuestos; el motor de vídeo y las pistas de subtítulos existentes se conservan. */
(() => {
  const boot = () => {
    const modal = document.getElementById('playerModal');
    const shell = document.getElementById('playerShell');
    const stage = document.getElementById('playerStage');
    const video = document.getElementById('player');
    if (!modal || !shell || !stage || !video || stage.dataset.netflixControlsReady === '1') return;
    stage.dataset.netflixControlsReady = '1';

    const controls = document.createElement('div');
    controls.className = 'na-controls';
    controls.innerHTML = `
      <button class="na-play" type="button" aria-label="Reproducir">▶</button>
      <div class="na-timeline"><input class="na-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="Buscar posición"><div class="na-times"><span class="na-current">0:00</span><span class="na-duration">0:00</span></div></div>
      <button class="na-skip na-back" type="button" aria-label="Retroceder 10 segundos">↶10</button>
      <button class="na-skip na-forward" type="button" aria-label="Avanzar 10 segundos">10↷</button>
      <button class="na-cc" type="button" aria-label="Subtítulos">CC</button>
      <button class="na-full" type="button" aria-label="Pantalla completa">⛶</button>`;
    stage.appendChild(controls);
    const $ = s => controls.querySelector(s);
    const playBtn = $('.na-play'), seek = $('.na-seek'), current = $('.na-current'), duration = $('.na-duration');
    let hideTimer = 0, seeking = false, fallbackFullscreen = false;

    const fmt = n => {
      n = Math.max(0, Math.floor(Number(n) || 0));
      const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60;
      return h ? h + ':' + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0') : m + ':' + String(s).padStart(2,'0');
    };
    const isFullscreen = () => fallbackFullscreen || document.fullscreenElement === shell || document.webkitFullscreenElement === shell || modal.classList.contains('fake-player-fullscreen');
    const updateVolume = () => { $('.na-volume').textContent = video.muted || video.volume === 0 ? '×' : '◖))'; $('.na-volume-level').value = String(video.muted ? 0 : video.volume); $('.na-volume').setAttribute('aria-label', video.muted ? 'Activar sonido' : 'Silenciar'); };\n    const updatePlay = () => { const paused = video.paused; playBtn.textContent = paused ? '▶' : 'Ⅱ'; playBtn.setAttribute('aria-label', paused ? 'Reproducir' : 'Pausar'); controls.classList.toggle('is-paused', paused); };
    const updateTime = () => {
      const d = Number.isFinite(video.duration) ? video.duration : 0;
      if (!seeking) seek.value = d ? String(Math.round(video.currentTime / d * 1000)) : '0';
      current.textContent = fmt(video.currentTime); duration.textContent = fmt(d);
      seek.style.setProperty('--na-progress', (Number(seek.value) / 10) + '%');
    };
    const show = () => {
      controls.classList.add('visible');
      clearTimeout(hideTimer);
      if (!video.paused) hideTimer = setTimeout(() => controls.classList.remove('visible'), 3600);
    };
    const togglePlay = () => { if (video.paused) { const p = video.play(); if (p?.catch) p.catch(() => show()); } else video.pause(); show(); };
    const requestFull = async () => {
      try {
        if (isFullscreen()) {
          if (document.fullscreenElement || document.webkitFullscreenElement) await (document.exitFullscreen?.() || document.webkitExitFullscreen?.());
          else { fallbackFullscreen = false; modal.classList.remove('fake-player-fullscreen'); document.body.classList.remove('fake-player-open'); }
        } else if (shell.requestFullscreen) {
          await shell.requestFullscreen();
        } else if (shell.webkitRequestFullscreen) {
          shell.webkitRequestFullscreen();
        } else {
          fallbackFullscreen = true; modal.classList.add('fake-player-fullscreen'); document.body.classList.add('fake-player-open');
        }
      } catch {
        fallbackFullscreen = true; modal.classList.add('fake-player-fullscreen'); document.body.classList.add('fake-player-open');
      }
      updateFullscreen(); show();
    };
    const updateFullscreen = () => {
      const on = isFullscreen();
      $('.na-full').textContent = on ? '⛶' : '⛶';
      $('.na-full').setAttribute('aria-label', on ? 'Salir de pantalla completa' : 'Pantalla completa');
      shell.classList.toggle('na-fullscreen', on);
      requestAnimationFrame(() => { fitVideo(); show(); });
    };
    const fitVideo = () => {
      const w = video.videoWidth, h = video.videoHeight;
      stage.classList.toggle('video-is-portrait', !!(w && h && h > w));
      stage.classList.toggle('video-is-landscape', !!(w && h && w >= h));
      stage.classList.toggle('video-aspect-unknown', !(w && h));
      video.style.objectFit = 'contain';
    };

    playBtn.addEventListener('click', e => { e.stopPropagation(); togglePlay(); });
    video.addEventListener('click', show);
    video.addEventListener('dblclick', e => { e.preventDefault(); requestFull(); });
    $('.na-back').addEventListener('click', e => { e.stopPropagation(); video.currentTime = Math.max(0, video.currentTime - 10); show(); });
    $('.na-forward').addEventListener('click', e => { e.stopPropagation(); video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 10); show(); });
    $('.na-volume').addEventListener('click', e => { e.stopPropagation(); video.muted = !video.muted; updateVolume(); show(); });\n    $('.na-volume-level').addEventListener('input', e => { video.volume = Number(e.target.value); video.muted = video.volume === 0; updateVolume(); show(); });\n    $('.na-speed').addEventListener('change', e => { video.playbackRate = Number(e.target.value) || 1; show(); });\n    $('.na-cc').addEventListener('click', e => { e.stopPropagation(); document.getElementById('subtitleMenuButton')?.click(); show(); });
    $('.na-full').addEventListener('click', e => { e.stopPropagation(); requestFull(); });
    seek.addEventListener('pointerdown', () => { seeking = true; show(); });
    seek.addEventListener('input', () => {
      const d = Number.isFinite(video.duration) ? video.duration : 0;
      const target = d * Number(seek.value) / 1000;
      current.textContent = fmt(target); seek.style.setProperty('--na-progress', (Number(seek.value) / 10) + '%');
    });
    const finishSeek = () => { const d = Number.isFinite(video.duration) ? video.duration : 0; if (d) video.currentTime = d * Number(seek.value) / 1000; seeking = false; updateTime(); };
    seek.addEventListener('change', finishSeek); seek.addEventListener('pointerup', finishSeek); seek.addEventListener('pointercancel', () => { seeking = false; });
    stage.addEventListener('pointerdown', e => { if (!e.target.closest('.na-controls')) show(); });
    stage.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') show(); });
    shell.addEventListener('touchstart', show, {passive:true});
    ['play','pause','loadedmetadata','durationchange','timeupdate','seeking','seeked','ended','volumechange'].forEach(name => video.addEventListener(name, () => { updatePlay(); updateTime(); updateVolume(); if (name === 'loadedmetadata' || name === 'durationchange') fitVideo(); if (name === 'play') show(); }));
    document.addEventListener('fullscreenchange', updateFullscreen);
    document.addEventListener('webkitfullscreenchange', updateFullscreen);
    window.addEventListener('resize', fitVideo);
    document.addEventListener('keydown', e => {
      if (!modal.classList.contains('open') || e.target.matches('input,textarea,select')) return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      if (e.code === 'ArrowLeft') { video.currentTime = Math.max(0, video.currentTime - 10); show(); }
      if (e.code === 'ArrowRight') { video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 10); show(); }
      if (e.code === 'Escape' && fallbackFullscreen) { fallbackFullscreen = false; modal.classList.remove('fake-player-fullscreen'); document.body.classList.remove('fake-player-open'); updateFullscreen(); }
    });
    // Sustituye el manejador anterior del botón externo por el mismo fullscreen estable.
    const legacyFull = document.getElementById('fullscreenButton');
    legacyFull?.addEventListener('click', e => { e.preventDefault(); e.stopImmediatePropagation(); requestFull(); }, true);
    const close = modal.querySelector('[data-close="playerModal"]');
    close?.addEventListener('click', () => {
      if (isFullscreen()) {
        if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen?.() || document.webkitExitFullscreen?.());
        fallbackFullscreen = false; modal.classList.remove('fake-player-fullscreen'); document.body.classList.remove('fake-player-open');
      }
    }, true);
    const observer = new MutationObserver(() => { if (modal.classList.contains('open')) { show(); fitVideo(); } });
    observer.observe(modal, {attributes:true,attributeFilter:['class']});
    updatePlay(); updateTime(); updateVolume(); fitVideo();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true}); else boot();
})();
