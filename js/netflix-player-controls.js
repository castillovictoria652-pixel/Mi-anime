/* Mi Anime: controles propios estilo Netflix para HTML5/Video.js. */
(() => {
  'use strict';
  function init() {
    const modal = document.getElementById('playerModal');
    const shell = document.getElementById('playerShell');
    const stage = document.getElementById('playerStage');
    const video = document.getElementById('player');
    if (!modal || !shell || !stage || !video || stage.dataset.netflixControlsReady === '1') return;
    stage.dataset.netflixControlsReady = '1';

    const controls = document.createElement('div');
    controls.className = 'na-controls';
    controls.innerHTML = `
      <button class="na-center" type="button" aria-label="Reproducir">▶</button>
      <div class="na-timeline">
        <input class="na-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="Progreso del vídeo">
        <div class="na-times"><span class="na-current">0:00</span><span class="na-duration">0:00</span></div>
      </div>
      <div class="na-control-row">
        <button class="na-play" type="button" aria-label="Reproducir">▶</button>
        <button class="na-back" type="button" aria-label="Retroceder 10 segundos">⏪</button>
        <button class="na-forward" type="button" aria-label="Avanzar 10 segundos">⏩</button>
        <button class="na-mute" type="button" aria-label="Silenciar">🔊</button>
        <input class="na-volume" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volumen">
        <select class="na-speed" aria-label="Velocidad"><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select>
        <button class="na-cc" type="button" aria-label="Subtítulos">CC</button>
        <button class="na-full" type="button" aria-label="Pantalla completa">⛶</button>
      </div>`;
    stage.appendChild(controls);
    const q = selector => controls.querySelector(selector);
    const playButtons = [q('.na-play'), q('.na-center')];
    const seek = q('.na-seek'), volume = q('.na-volume'), speed = q('.na-speed');
    const timeNow = q('.na-current'), timeEnd = q('.na-duration');
    let idleTimer = 0, scrubbing = false, fakeFullscreen = false;

    const fmt = value => {
      if (!Number.isFinite(value) || value < 0) return '0:00';
      const n = Math.floor(value), h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), s = n % 60;
      return h ? h + ':' + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0') : m + ':' + String(s).padStart(2,'0');
    };
    const isFull = () => fakeFullscreen || modal.classList.contains('fake-player-fullscreen') || document.fullscreenElement === shell || document.webkitFullscreenElement === shell;
    const updatePlay = () => {
      const paused = video.paused;
      playButtons.forEach(button => { button.textContent = paused ? '▶' : 'Ⅱ'; button.setAttribute('aria-label', paused ? 'Reproducir' : 'Pausar'); });
      controls.classList.toggle('is-paused', paused);
    };
    const updateTime = () => {
      const d = Number.isFinite(video.duration) ? video.duration : 0;
      if (!scrubbing) seek.value = d > 0 ? String(Math.round(video.currentTime / d * 1000)) : '0';
      timeNow.textContent = fmt(video.currentTime);
      timeEnd.textContent = fmt(d);
      seek.style.setProperty('--na-progress', (Number(seek.value) / 10) + '%');
    };
    const updateVolume = () => {
      volume.value = String(video.muted ? 0 : video.volume);
      q('.na-mute').textContent = video.muted || video.volume === 0 ? '🔇' : '🔊';
      q('.na-mute').setAttribute('aria-label', video.muted ? 'Activar sonido' : 'Silenciar');
    };
    function showControls() {
      controls.classList.add('visible');
      clearTimeout(idleTimer);
      if (!video.paused) idleTimer = setTimeout(() => controls.classList.remove('visible'), 2800);
    }
    function togglePlay() {
      if (video.paused) {
        const result = video.play();
        if (result && typeof result.catch === 'function') result.catch(() => showControls());
      } else video.pause();
      showControls();
    }
    function setFullscreen(enabled) {
      fakeFullscreen = enabled;
      modal.classList.toggle('fake-player-fullscreen', enabled);
      document.body.classList.toggle('fake-player-open', enabled);
      shell.classList.toggle('na-fullscreen', enabled);
      q('.na-full').setAttribute('aria-label', enabled ? 'Salir de pantalla completa' : 'Pantalla completa');
      const oldButton = document.getElementById('fullscreenButton');
      if (oldButton) oldButton.textContent = enabled ? '⛶ Salir de pantalla completa' : '⛶ Pantalla completa';
      showControls();
      requestAnimationFrame(fitVideo);
    }
    async function toggleFullscreen() {
      if (isFull()) {
        if (document.fullscreenElement || document.webkitFullscreenElement) {
          try { if (document.exitFullscreen) await document.exitFullscreen(); else if (document.webkitExitFullscreen) document.webkitExitFullscreen(); } catch (_) {}
        }
        setFullscreen(false);
        return;
      }
      // Android WebView suele no exponer Fullscreen API para contenedores.
      // El fallback ocupa el viewport completo y conserva todos los controles.
      if (shell.requestFullscreen) {
        try { await shell.requestFullscreen(); setFullscreen(true); return; } catch (_) {}
      } else if (shell.webkitRequestFullscreen) {
        try { shell.webkitRequestFullscreen(); setFullscreen(true); return; } catch (_) {}
      }
      setFullscreen(true);
    }
    function fitVideo() {
      const w = video.videoWidth, h = video.videoHeight;
      stage.classList.toggle('video-is-portrait', !!(w && h && h > w));
      stage.classList.toggle('video-is-landscape', !!(w && h && w >= h));
      // La etiqueta <video> puede estar dentro del wrapper creado por Video.js.
      video.style.setProperty('object-fit', 'contain', 'important');
      const tech = stage.querySelector('.vjs-tech');
      if (tech) tech.style.setProperty('object-fit', 'contain', 'important');
    }
    playButtons.forEach(button => button.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); togglePlay(); }));
    q('.na-back').addEventListener('click', () => { video.currentTime = Math.max(0, (video.currentTime || 0) - 10); showControls(); });
    q('.na-forward').addEventListener('click', () => { video.currentTime = Math.min(Number.isFinite(video.duration) ? video.duration : Infinity, (video.currentTime || 0) + 10); showControls(); });
    q('.na-mute').addEventListener('click', () => { video.muted = !video.muted; updateVolume(); showControls(); });
    volume.addEventListener('input', event => { video.volume = Number(event.target.value); video.muted = video.volume === 0; updateVolume(); showControls(); });
    speed.addEventListener('change', event => { video.playbackRate = Number(event.target.value) || 1; showControls(); });
    q('.na-cc').addEventListener('click', () => { document.getElementById('subtitleMenuButton')?.click(); showControls(); });
    q('.na-full').addEventListener('click', toggleFullscreen);
    seek.addEventListener('pointerdown', () => { scrubbing = true; showControls(); });
    seek.addEventListener('input', () => {
      const d = Number.isFinite(video.duration) ? video.duration : 0;
      timeNow.textContent = fmt(d * Number(seek.value) / 1000);
      seek.style.setProperty('--na-progress', (Number(seek.value) / 10) + '%');
    });
    const commitSeek = () => {
      const d = Number.isFinite(video.duration) ? video.duration : 0;
      if (d > 0) video.currentTime = d * Number(seek.value) / 1000;
      scrubbing = false; updateTime();
    };
    seek.addEventListener('change', commitSeek);
    seek.addEventListener('pointerup', commitSeek);
    seek.addEventListener('pointercancel', () => { scrubbing = false; });
    // Un toque en el vídeo muestra/oculta controles; los botones siguen recibiendo el toque.
    stage.addEventListener('click', event => {
      if (event.target.closest('.na-controls')) return;
      if (!controls.classList.contains('visible')) showControls();
      else if (!video.paused) controls.classList.remove('visible');
      else showControls();
    });
    stage.addEventListener('pointermove', event => { if (event.pointerType === 'mouse') showControls(); });
    modal.querySelector('[data-close="playerModal"]')?.addEventListener('click', () => { if (isFull()) setFullscreen(false); });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && !document.webkitFullscreenElement) setFullscreen(false); });
    document.addEventListener('webkitfullscreenchange', () => { if (!document.fullscreenElement && !document.webkitFullscreenElement) setFullscreen(false); });
    ['play','pause','loadedmetadata','durationchange','timeupdate','progress','seeking','seeked','ended','volumechange'].forEach(name => {
      video.addEventListener(name, () => { updatePlay(); updateTime(); updateVolume(); if (name === 'loadedmetadata' || name === 'durationchange') fitVideo(); if (name === 'play') showControls(); });
    });
    document.addEventListener('keydown', event => {
      if (!modal.classList.contains('open') || /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return;
      if (event.code === 'Space' || event.key.toLowerCase() === 'k') { event.preventDefault(); togglePlay(); }
      else if (event.key === 'ArrowLeft') { video.currentTime = Math.max(0, video.currentTime - 10); showControls(); }
      else if (event.key === 'ArrowRight') { video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 10); showControls(); }
      else if (event.key.toLowerCase() === 'f') toggleFullscreen();
      else if (event.key.toLowerCase() === 'm') { video.muted = !video.muted; updateVolume(); }
      else if (event.key === 'Escape' && fakeFullscreen) setFullscreen(false);
    });
    const observer = new MutationObserver(() => {
      if (modal.classList.contains('open')) { showControls(); fitVideo(); updatePlay(); updateTime(); }
      else if (fakeFullscreen) setFullscreen(false);
    });
    observer.observe(modal, { attributes: true, attributeFilter: ['class'] });
    updatePlay(); updateTime(); updateVolume(); fitVideo();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
