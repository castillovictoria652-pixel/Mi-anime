/* Mi Anime — cinematic hero preview engine.
 * Uses only explicit short-preview/trailer fields; never treats episode/source URLs as trailers.
 */
(() => {
  'use strict';
  if (window.__miAnimeHeroCinema) return;
  window.__miAnimeHeroCinema = true;
  const hero = document.getElementById('hero');
  if (!hero) return;
  const lowPower = document.body.classList.contains('ma-low-power') ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
    Number(navigator.deviceMemory || 8) <= 3 ||
    /^(slow-2g|2g)$/i.test(navigator.connection?.effectiveType || '');
  const fields = ['preview_url','trailer_url','teaser_url','clip_url','preview_video_url','trailer_video_url','video_preview_url'];
  let clips = [], current = '', timer = 0, video = null, shade = null, index = 0, observer = null;
  const safeUrl = value => {
    try {
      const url = new URL(String(value || ''), location.href);
      return /^https?:$/.test(url.protocol) ? url.href : '';
    } catch { return ''; }
  };
  const getClip = item => {
    for (const key of fields) {
      const url = safeUrl(item?.[key]);
      if (url && !/pcloud-stream|publink\/show/i.test(url)) return url;
    }
    return '';
  };
  const ensureVideo = () => {
    if (video) return;
    video = document.createElement('video');
    video.className = 'ma-hero-video';
    video.autoplay = true; video.muted = true; video.loop = false;
    video.playsInline = true; video.preload = 'none';
    video.setAttribute('aria-hidden','true');
    video.tabIndex = -1;
    shade = document.createElement('div');
    shade.className = 'ma-hero-video-shade';
    shade.setAttribute('aria-hidden','true');
    hero.prepend(video, shade);
    video.addEventListener('timeupdate', () => {
      if (video.currentTime >= 12) next();
    });
    video.addEventListener('ended', next);
    video.addEventListener('error', () => {
      hero.classList.remove('ma-has-preview');
      clearTimeout(timer);
      timer = window.setTimeout(next, 1200);
    });
  };
  const stop = () => {
    clearTimeout(timer);
    if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
    hero.classList.remove('ma-has-preview');
    current = '';
  };
  const play = () => {
    if (lowPower || document.hidden || !clips.length) { stop(); return; }
    ensureVideo();
    let candidate = clips[index % clips.length];
    index = (index + 1) % clips.length;
    if (candidate.url === current && clips.length > 1) {
      candidate = clips[index % clips.length]; index = (index + 1) % clips.length;
    }
    current = candidate.url;
    video.src = candidate.url;
    video.load();
    const promise = video.play();
    if (promise?.then) promise.then(() => hero.classList.add('ma-has-preview')).catch(() => {
      hero.classList.remove('ma-has-preview');
      timer = window.setTimeout(next, 8000);
    });
    else hero.classList.add('ma-has-preview');
  };
  function next() {
    if (!clips.length || lowPower || document.hidden) return;
    play();
  }
  const setItems = items => {
    const nextClips = (Array.isArray(items) ? items : [])
      .map(item => ({ title: String(item?.name || 'Anime'), url: getClip(item) }))
      .filter(item => item.url);
    const signature = nextClips.map(item => item.url).join('|');
    if (signature === clips.map(item => item.url).join('|')) return;
    clips = nextClips;
    index = 0;
    if (!clips.length) { stop(); return; }
    if (!lowPower) play();
  };
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(entries => {
      if (!entries[0]?.isIntersecting) stop();
      else if (clips.length && !current && !lowPower) play();
    }, { threshold: 0.05 });
    observer.observe(hero);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (clips.length && !lowPower) play();
  });
  window.addEventListener('pagehide', stop);
  window.MiAnimeHeroCinema = Object.freeze({ setItems, version: '1.0.0', supported: !lowPower });
})();
