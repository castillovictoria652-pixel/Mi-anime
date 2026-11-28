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
        <div class="na-progress-track"><span class="na-buffered"></span><input class="na-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="Progreso del vídeo"></div>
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
        <button class="na-fit" type="button" aria-label="Cambiar ajuste del vídeo" hidden>Ajustado</button>
        <button class="na-full" type="button" aria-label="Pantalla completa">⛶</button>
      </div>`;
    stage.appendChild(controls);
    const q = selector => controls.querySelector(selector);
    const playButtons = [q('.na-play'), q('.na-center')];
    const seek = q('.na-seek'), volume = q('.na-volume'), speed = q('.na-speed'), buffered = q('.na-buffered');
    const timeNow = q('.na-current'), timeEnd = q('.na-duration');
    let idleTimer = 0, scrubbing = false, fakeFullscreen = false, fitMode = 'contain';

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
      const end = video.buffered && video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0;
      buffered.style.width = d > 0 ? Math.min(100, end / d * 100) + '%' : '0%';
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
    const fitButton = q('.na-fit');
    function syncFitButton() {
      const landscape = window.matchMedia?.('(orientation: landscape)').matches || (isFull() && window.innerWidth > window.innerHeight);
      const landscapeVideo = video.videoWidth > video.videoHeight;
      const available = !!(landscape && (landscapeVideo || isFull()));
      fitButton.hidden = !available;
      fitButton.textContent = fitMode === 'cover' ? 'Pantalla completa' : 'Ajustado';
      fitButton.setAttribute('aria-pressed', String(fitMode === 'cover'));
      stage.classList.toggle('na-video-cover', fitMode === 'cover' && available);
    }
    function applyFitMode() {
      const portrait = video.videoWidth > 0 && video.videoHeight > video.videoWidth;
      const effective = portrait ? 'contain' : fitMode;
      video.style.setProperty('object-fit', effective, 'important');
      video.style.setProperty('object-position', 'center center', 'important');
      const tech = stage.querySelector('.vjs-tech');
      if (tech) {
        tech.style.setProperty('object-fit', effective, 'important');
        tech.style.setProperty('object-position', 'center center', 'important');
      }
      syncFitButton();
    }
    function syncFullscreenState() {
      const enabled = modal.classList.contains('fake-player-fullscreen') || document.fullscreenElement === shell || document.webkitFullscreenElement === shell;
      fakeFullscreen = enabled;
      shell.classList.toggle('na-fullscreen', enabled);
      q('.na-full').setAttribute('aria-label', enabled ? 'Salir de pantalla completa' : 'Pantalla completa');
      requestAnimationFrame(() => { fitVideo(); applyFitMode(); });
    }
    function toggleFullscreen() {
      const oldButton = document.getElementById('fullscreenButton');
      // Reutiliza el fullscreen integrado de Mi Anime: orientación y modo inmersivo Android.
      if (oldButton && typeof oldButton.onclick === 'function') {
        oldButton.click();
        requestAnimationFrame(syncFullscreenState);
      } else {
        fakeFullscreen = !modal.classList.contains('fake-player-fullscreen');
        modal.classList.toggle('fake-player-fullscreen', fakeFullscreen);
        document.body.classList.toggle('fake-player-open', fakeFullscreen);
        syncFullscreenState();
      }
      showControls();
    }
    function fitVideo() {
      const w = video.videoWidth, h = video.videoHeight;
      stage.classList.toggle('video-is-portrait', !!(w && h && h > w));
      stage.classList.toggle('video-is-landscape', !!(w && h && w >= h));
      // La etiqueta <video> puede estar dentro del wrapper creado por Video.js.
      applyFitMode();
    }
    playButtons.forEach(button => button.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); togglePlay(); }));
    q('.na-back').addEventListener('click', () => { video.currentTime = Math.max(0, (video.currentTime || 0) - 10); showControls(); });
    q('.na-forward').addEventListener('click', () => { video.currentTime = Math.min(Number.isFinite(video.duration) ? video.duration : Infinity, (video.currentTime || 0) + 10); showControls(); });
    q('.na-mute').addEventListener('click', () => { video.muted = !video.muted; updateVolume(); showControls(); });
    volume.addEventListener('input', event => { video.volume = Number(event.target.value); video.muted = video.volume === 0; updateVolume(); showControls(); });
    speed.addEventListener('change', event => { video.playbackRate = Number(event.target.value) || 1; showControls(); });
    q('.na-cc').addEventListener('click', () => { document.getElementById('subtitleMenuButton')?.click(); showControls(); });
    q('.na-full').addEventListener('click', toggleFullscreen);
    fitButton.addEventListener('click', () => {
      fitMode = fitMode === 'contain' ? 'cover' : 'contain';
      applyFitMode();
      showControls();
    });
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
    video.addEventListener('click', event => { showControls(); if (!video.classList.contains('video-js') && event.detail < 2) togglePlay(); });
    stage.addEventListener('click', event => {
      if (event.target.closest('.na-controls')) return;
      if (!controls.classList.contains('visible')) showControls();
      else if (!video.paused) controls.classList.remove('visible');
      else showControls();
    });
    stage.addEventListener('pointermove', event => { if (event.pointerType === 'mouse') showControls(); });
    modal.querySelector('[data-close="playerModal"]')?.addEventListener('click', () => { if (isFull()) toggleFullscreen(); });
    document.addEventListener('fullscreenchange', syncFullscreenState);
    document.addEventListener('webkitfullscreenchange', syncFullscreenState);
    window.addEventListener('resize', () => { fitVideo(); applyFitMode(); });
    window.addEventListener('orientationchange', () => setTimeout(() => { fitVideo(); applyFitMode(); }, 150));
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
      else if (event.key === 'Escape' && fakeFullscreen) toggleFullscreen();
    });
    const observer = new MutationObserver(() => {
      if (modal.classList.contains('open')) { showControls(); fitVideo(); updatePlay(); updateTime(); }
      else if (fakeFullscreen) { fakeFullscreen = false; shell.classList.remove('na-fullscreen'); document.body.classList.remove('fake-player-open'); }
    });
    observer.observe(modal, { attributes: true, attributeFilter: ['class'] });
    updatePlay(); updateTime(); updateVolume(); fitVideo(); applyFitMode();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
