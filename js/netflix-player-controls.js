/* Mi Anime — controles sincronizados con la instancia real de Video.js/HTML5. */
(() => {
  'use strict';
  function init() {
    const modal = document.getElementById('playerModal');
    const shell = document.getElementById('playerShell');
    const stage = document.getElementById('playerStage');
    const sourceVideo = document.getElementById('player');
    const iframe = document.getElementById('drivePlayer');
    if (!modal || !shell || !stage || !sourceVideo || stage.dataset.netflixControlsReady === '1') return;
    stage.dataset.netflixControlsReady = '1';

    const controls = document.createElement('div');
    controls.className = 'na-controls';
    controls.innerHTML = `
      <button class="na-center" type="button" aria-label="Reproducir">▶</button>
      <div class="na-timeline"><div class="na-progress-track"><span class="na-buffered"></span><input class="na-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="Progreso del vídeo"></div><div class="na-times"><span class="na-current">0:00</span><span class="na-duration">0:00</span></div></div>
      <div class="na-control-row"><button class="na-play" type="button" aria-label="Reproducir">▶</button><button class="na-back" type="button" aria-label="Retroceder 10 segundos">⏪</button><button class="na-forward" type="button" aria-label="Avanzar 10 segundos">⏩</button><button class="na-mute" type="button" aria-label="Silenciar">🔊</button><input class="na-volume" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volumen"><select class="na-speed" aria-label="Velocidad"><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select><button class="na-cc" type="button" aria-label="Subtítulos">CC</button><button class="na-full" type="button" aria-label="Pantalla completa">⛶</button></div>`;
    stage.appendChild(controls);
    const q = s => controls.querySelector(s);
    const buttons = [q('.na-play'), q('.na-center')];
    const seek = q('.na-seek'), volume = q('.na-volume'), speed = q('.na-speed');
    const currentLabel = q('.na-current'), durationLabel = q('.na-duration'), buffered = q('.na-buffered');
    let media = sourceVideo, boundMedia = null, idleTimer = 0, scrubbing = false, fakeFullscreen = false;

    function engine() {
      try { return window.videojs && window.videojs.getPlayer ? window.videojs.getPlayer('player') : null; } catch (_) { return null; }
    }
    function activeMedia() {
      const player = engine();
      const tech = player && player.el && player.el().querySelector('video.vjs-tech');
      return tech || stage.querySelector('video.vjs-tech') || sourceVideo;
    }
    function externalMode() {
      return !!(iframe && !iframe.classList.contains('hidden') && iframe.getAttribute('src'));
    }
    function syncMedia() {
      const next = activeMedia();
      if (next !== media) media = next;
      controls.classList.toggle('is-external', externalMode());
      controls.setAttribute('aria-hidden', externalMode() ? 'true' : 'false');
      controls.style.display = externalMode() ? 'none' : '';
      if (media !== boundMedia) bindMedia(media);
      fitVideo();
      updateAll();
    }
    function fmt(v) {
      if (!Number.isFinite(v) || v < 0) return '0:00';
      const n = Math.floor(v), h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), s = n % 60;
      return h ? h + ':' + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0') : m + ':' + String(s).padStart(2,'0');
    }
    function duration() { const d = Number(engine()?.duration?.()); return Number.isFinite(d) && d > 0 ? d : (Number.isFinite(media.duration) ? media.duration : 0); }
    function now() { const t = Number(engine()?.currentTime?.()); return Number.isFinite(t) ? t : (Number(media.currentTime) || 0); }
    function paused() { const p = engine(); return p && typeof p.paused === 'function' ? p.paused() : media.paused; }
    function setTime(v) { const p = engine(); if (p && typeof p.currentTime === 'function') p.currentTime(v); else media.currentTime = v; }
    function play() { const p = engine(); const result = p && typeof p.play === 'function' ? p.play() : media.play(); if (result?.catch) result.catch(showControls); }
    function pause() { const p = engine(); if (p && typeof p.pause === 'function') p.pause(); else media.pause(); }
    function togglePlay() { if (paused()) play(); else pause(); showControls(); }
    function updatePlay() {
      const isPaused = paused();
      buttons.forEach(b => { b.textContent = isPaused ? '▶' : 'Ⅱ'; b.setAttribute('aria-label', isPaused ? 'Reproducir' : 'Pausar'); });
      controls.classList.toggle('is-paused', isPaused);
    }
    function updateTime() {
      const d = duration(), t = now();
      if (!scrubbing) seek.value = d > 0 ? String(Math.round(t / d * 1000)) : '0';
      currentLabel.textContent = fmt(t); durationLabel.textContent = fmt(d);
      seek.style.setProperty('--na-progress', Number(seek.value) / 10 + '%');
      let end = 0;
      try { if (media.buffered?.length) end = media.buffered.end(media.buffered.length - 1); } catch (_) {}
      buffered.style.width = d > 0 ? Math.min(100, end / d * 100) + '%' : '0%';
    }
    function updateVolume() {
      const p = engine(), muted = p && typeof p.muted === 'function' ? p.muted() : media.muted;
      const vol = p && typeof p.volume === 'function' ? p.volume() : media.volume;
      volume.value = String(muted ? 0 : vol);
      q('.na-mute').textContent = muted || vol === 0 ? '🔇' : '🔊';
      q('.na-mute').setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar');
    }
    function updateAll() { updatePlay(); updateTime(); updateVolume(); }
    function showControls() {
      if (externalMode()) return;
      controls.classList.add('visible'); clearTimeout(idleTimer);
      if (!paused()) idleTimer = setTimeout(() => controls.classList.remove('visible'), 2800);
    }
    function fitVideo() {
      const w = media.videoWidth || sourceVideo.videoWidth, h = media.videoHeight || sourceVideo.videoHeight;
      stage.classList.toggle('video-is-portrait', !!(w && h && h > w));
      stage.classList.toggle('video-is-landscape', !!(w && h && w >= h));
      [media, stage.querySelector('.vjs-tech')].filter(Boolean).forEach(el => {
        el.style.setProperty('object-fit', 'contain', 'important');
        el.style.setProperty('object-position', 'center center', 'important');
      });
    }
    function bindMedia(el) {
      if (!el) return;
      boundMedia = el;
      ['play','pause','loadedmetadata','durationchange','timeupdate','progress','seeking','seeked','ended','volumechange','playing'].forEach(name => {
        el.addEventListener(name, () => { updateAll(); if (name === 'loadedmetadata' || name === 'durationchange') fitVideo(); if (name === 'play' || name === 'playing') showControls(); });
      });
    }
    function syncFullscreen() {
      const enabled = modal.classList.contains('fake-player-fullscreen') || document.fullscreenElement === shell || document.webkitFullscreenElement === shell;
      fakeFullscreen = enabled; shell.classList.toggle('na-fullscreen', enabled);
      q('.na-full').setAttribute('aria-label', enabled ? 'Salir de pantalla completa' : 'Pantalla completa');
      requestAnimationFrame(fitVideo);
    }
    function toggleFullscreen() {
      const oldButton = document.getElementById('fullscreenButton');
      if (oldButton) oldButton.click();
      else {
        fakeFullscreen = !modal.classList.contains('fake-player-fullscreen');
        modal.classList.toggle('fake-player-fullscreen', fakeFullscreen);
        document.body.classList.toggle('fake-player-open', fakeFullscreen);
      }
      requestAnimationFrame(syncFullscreen); showControls();
    }
    buttons.forEach(b => b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); togglePlay(); }));
    q('.na-back').addEventListener('click', () => { setTime(Math.max(0, now() - 10)); showControls(); });
    q('.na-forward').addEventListener('click', () => { setTime(Math.min(duration() || Infinity, now() + 10)); showControls(); });
    q('.na-mute').addEventListener('click', () => {
      const p = engine(), value = !(p && typeof p.muted === 'function' ? p.muted() : media.muted);
      if (p?.muted) p.muted(value); else media.muted = value;
      updateVolume(); showControls();
    });
    volume.addEventListener('input', e => {
      const p = engine(), v = Number(e.target.value);
      if (p?.volume) { p.volume(v); p.muted(v === 0); } else { media.volume = v; media.muted = v === 0; }
      updateVolume(); showControls();
    });
    speed.addEventListener('change', e => {
      const p = engine(), v = Number(e.target.value) || 1;
      if (p?.playbackRate) p.playbackRate(v); else media.playbackRate = v;
      showControls();
    });
    q('.na-cc').addEventListener('click', () => { document.getElementById('subtitleMenuButton')?.click(); showControls(); });
    q('.na-full').addEventListener('click', toggleFullscreen);
    seek.addEventListener('pointerdown', () => { scrubbing = true; showControls(); });
    seek.addEventListener('input', () => {
      const d = duration(); currentLabel.textContent = fmt(d * Number(seek.value) / 1000);
      seek.style.setProperty('--na-progress', Number(seek.value) / 10 + '%');
    });
    const commitSeek = () => { const d = duration(); if (d > 0) setTime(d * Number(seek.value) / 1000); scrubbing = false; updateTime(); };
    seek.addEventListener('change', commitSeek); seek.addEventListener('pointerup', commitSeek);
    seek.addEventListener('pointercancel', () => { scrubbing = false; });
    stage.addEventListener('click', e => {
      if (e.target.closest('.na-controls')) return;
      if (externalMode()) return;
      if (!controls.classList.contains('visible')) showControls();
      else if (!paused()) controls.classList.remove('visible');
      else showControls();
    });
    stage.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') showControls(); });
    modal.querySelector('[data-close="playerModal"]')?.addEventListener('click', () => {
      if (fakeFullscreen || modal.classList.contains('fake-player-fullscreen')) document.getElementById('fullscreenButton')?.click();
    });
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    document.addEventListener('keydown', e => {
      if (!modal.classList.contains('open') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.code === 'Space' || e.key.toLowerCase() === 'k') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowLeft') { setTime(Math.max(0, now() - 10)); showControls(); }
      else if (e.key === 'ArrowRight') { setTime(Math.min(duration() || Infinity, now() + 10)); showControls(); }
      else if (e.key.toLowerCase() === 'f') toggleFullscreen();
      else if (e.key.toLowerCase() === 'm') q('.na-mute').click();
      else if (e.key === 'Escape' && fakeFullscreen) toggleFullscreen();
    });
    const observer = new MutationObserver(() => {
      syncMedia();
      if (modal.classList.contains('open')) showControls();
      else if (fakeFullscreen) { fakeFullscreen = false; shell.classList.remove('na-fullscreen'); document.body.classList.remove('fake-player-open'); }
    });
    observer.observe(modal, { attributes: true, attributeFilter: ['class'] });
    observer.observe(stage, { childList: true, subtree: true, attributes: true, attributeFilter: ['class','src'] });
    syncMedia();
    updateAll();
    setInterval(() => { if (modal.classList.contains('open')) { syncMedia(); updateTime(); } }, 500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();