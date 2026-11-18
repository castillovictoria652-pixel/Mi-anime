/* Mi Anime Cinematic Effects Engine 3.0
 * Vanilla JavaScript: no framework, no remote dependency, WebView-safe.
 */
(() => {
  'use strict';
  if (window.__miAnimeVisualEffectsV2) return;
  window.__miAnimeVisualEffectsV2 = true;

  const root = document.documentElement;
  const body = document.body;
  const hero = document.getElementById('hero');
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const lowPower = reducedMotion ||
    (Number(navigator.hardwareConcurrency || 8) <= 4) ||
    (Number(navigator.deviceMemory || 8) <= 3) ||
    /^(slow-2g|2g)$/i.test(connection?.effectiveType || '') ||
    connection?.saveData === true;
  if (lowPower) body.classList.add('ma-low-power');
  root.dataset.visualEngine = 'cinematic-3.0';

  const hashHue = value => {
    let hash = 2166136261;
    for (const char of String(value || 'Mi Anime')) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash >>> 0) % 360;
  };

  let lastHeroImage = '';
  const syncHero = () => {
    if (!hero) return;
    const bg = hero.style.backgroundImage || '';
    const match = bg.match(/url\((['"]?)(.*?)\1\)/i);
    const imageUrl = match?.[2] || '';
    if (imageUrl && imageUrl !== lastHeroImage) {
      lastHeroImage = imageUrl;
      hero.style.setProperty('--ma-hero-art', 'url("' + imageUrl.replace(/["\\\\]/g, '') + '")');
      const hue = hashHue(document.getElementById('featuredTitle')?.textContent);
      hero.style.setProperty('--ma-ambient', 'hsla(' + hue + ',82%,66%,.25)');
      hero.style.setProperty('--ma-ambient-2', 'hsla(' + ((hue + 54) % 360) + ',78%,62%,.18)');
      if (!hero.querySelector('.ma-hero-ambient')) {
        const ambient = document.createElement('div');
        ambient.className = 'ma-hero-ambient';
        ambient.setAttribute('aria-hidden', 'true');
        hero.prepend(ambient);
      }
    } else if (!imageUrl) {
      lastHeroImage = '';
      hero.style.removeProperty('--ma-hero-art');
    }
  };

  const revealObserver = 'IntersectionObserver' in window && !lowPower
    ? new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('ma-reveal');
          revealObserver.unobserve(entry.target);
        }
      }, { rootMargin: '0px 0px 70px 0px', threshold: 0.04 })
    : null;

  const enhanceCards = scope => {
    if (!scope?.querySelectorAll) return;
    const cards = scope.matches?.('.anime-card') ? [scope] : scope.querySelectorAll('.anime-card');
    cards.forEach(card => {
      if (card.dataset.maVisualReady) return;
      card.dataset.maVisualReady = '1';
      if (revealObserver) revealObserver.observe(card);
      if (!lowPower && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        card.addEventListener('pointermove', event => {
          const rect = card.getBoundingClientRect();
          card.style.setProperty('--ma-pointer-x', ((event.clientX - rect.left) / rect.width * 100) + '%');
          card.style.setProperty('--ma-pointer-y', ((event.clientY - rect.top) / rect.height * 100) + '%');
          card.classList.add('ma-card-active');
        }, { passive: true });
        card.addEventListener('pointerleave', () => card.classList.remove('ma-card-active'), { passive: true });
      }
    });
  };

  let scheduled = false;
  const refresh = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      syncHero();
      enhanceCards(document.getElementById('homeShelves'));
      enhanceCards(document.getElementById('catalog'));
    });
  };

  const observer = new MutationObserver(records => {
    if (records.some(record => record.type === 'attributes' || record.addedNodes.length)) refresh();
  });
  if (hero) observer.observe(hero, { attributes: true, attributeFilter: ['style'] });
  const app = document.getElementById('appView');
  if (app) observer.observe(app, { childList: true, subtree: true });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  }, { passive: true });
  window.addEventListener('pageshow', refresh, { passive: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true });
  else refresh();

  window.MiAnimeVisualEffects = Object.freeze({
    version: '3.0.0',
    lowPower,
    refresh
  });
})();

/* Grand Update 3.0 — ambient pointer glow and adaptive page-depth signals. */
(() => {
  const root=document.documentElement;
  const fine=window.matchMedia?.('(hover:hover) and (pointer:fine)').matches;
  if(!fine || document.body.classList.contains('ma-low-power')) return;
  let raf=0;
  document.addEventListener('pointermove',e=>{
    if(raf)return;
    raf=requestAnimationFrame(()=>{
      raf=0;
      root.style.setProperty('--ma-pointer-global-x',(e.clientX/window.innerWidth*100)+'%');
      root.style.setProperty('--ma-pointer-global-y',(e.clientY/window.innerHeight*100)+'%');
    });
  },{passive:true});
})();
