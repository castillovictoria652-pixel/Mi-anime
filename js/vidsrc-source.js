(() => {
  'use strict';

  const VIDSRC = 'https://vidsrc.sh';

  function cleanId(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      const url = new URL(raw);
      const parts = url.pathname.split('/').filter(Boolean);
      const imdb = parts.find(p => /^tt\d{7,9}$/i.test(p));
      if (imdb) return imdb;
      const tmdb = parts.find(p => /^\d{1,10}$/.test(p));
      if (tmdb) return tmdb;
      const queryId = url.searchParams.get('tmdb') || url.searchParams.get('imdb');
      if (queryId && /^(?:tt\d{7,9}|\d{1,10})$/i.test(queryId)) return queryId;
    } catch (_) {}
    return /^(?:tt\d{7,9}|\d{1,10})$/i.test(raw) ? raw : '';
  }

  function movie(id) {
    return VIDSRC + '/embed/movie/' + encodeURIComponent(cleanId(id));
  }

  function tv(id, season, episode) {
    const value = cleanId(id);
    if (!value) return '';
    if (season && episode) return VIDSRC + '/embed/tv/' + encodeURIComponent(value) + '/' + encodeURIComponent(season) + '/' + encodeURIComponent(episode);
    return VIDSRC + '/embed/tv/' + encodeURIComponent(value);
  }

  async function check(url, kind, statusEl) {
    if (!url || !statusEl) return;
    statusEl.textContent = 'Comprobando disponibilidad de VidSrc…';
    try {
      const u = new URL(url);
      const parts = u.pathname.split('/').filter(Boolean);
      const type = parts[1] === 'movie' ? 'movie' : 'tv';
      const id = parts[2] || '';
      if (!id) throw new Error('No se encontró un ID IMDb/TMDB válido.');
      let endpoint = VIDSRC + '/info/' + type + '/' + encodeURIComponent(id) + '.json';
      if (type === 'tv' && parts.length >= 5) {
        endpoint += '/' + encodeURIComponent(parts[3]) + '/' + encodeURIComponent(parts[4]) + '.json';
      }
      const response = await fetch(endpoint, { headers: { accept: 'application/json' } });
      if (!response.ok) throw new Error(response.status === 404 ? 'Título/episodio no disponible en VidSrc.' : 'VidSrc respondió HTTP ' + response.status + '.');
      const data = await response.json();
      statusEl.textContent = 'VidSrc disponible' + (data?.quality ? ' · calidad: ' + data.quality : '') + '. Guarda el formulario para registrar esta fuente.';
    } catch (error) {
      statusEl.textContent = 'No se pudo comprobar VidSrc: ' + (error?.message || 'error desconocido');
    }
  }

  function makeButton(label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.textContent = label;
    button.style.marginTop = '6px';
    return button;
  }

  function addContentControl() {
    const input = document.getElementById('contentVideo');
    if (!input || document.getElementById('vidsrcContentButton')) return;
    const wrap = document.createElement('div');
    wrap.className = 'vidsrc-admin-control';
    const button = makeButton('▶ Generar fuente VidSrc');
    button.id = 'vidsrcContentButton';
    const status = document.createElement('p');
    status.className = 'notice';
    status.id = 'vidsrcContentStatus';
    status.setAttribute('role', 'status');
    wrap.append(button, status);
    input.parentElement.appendChild(wrap);

    button.addEventListener('click', async () => {
      const type = document.getElementById('contentType')?.value || 'movie';
      const category = document.getElementById('contentCategory')?.value || 'movie';
      const id = window.prompt('Introduce el ID IMDb (tt...) o TMDB (número) del título:');
      if (!id) return;
      const url = type === 'movie' || category === 'movie' ? movie(id) : tv(id);
      if (!url) {
        status.textContent = 'ID IMDb/TMDB no válido.';
        return;
      }
      input.value = url;
      await check(url, type, status);
    });
  }

  function addEpisodeControl() {
    const input = document.getElementById('episodeUrl');
    if (!input || document.getElementById('vidsrcEpisodeButton')) return;
    const wrap = document.createElement('div');
    wrap.className = 'vidsrc-admin-control';
    const button = makeButton('▶ Generar VidSrc para este episodio');
    button.id = 'vidsrcEpisodeButton';
    const status = document.createElement('p');
    status.className = 'notice';
    status.id = 'vidsrcEpisodeStatus';
    status.setAttribute('role', 'status');
    wrap.append(button, status);
    input.parentElement.appendChild(wrap);

    button.addEventListener('click', async () => {
      const id = window.prompt('Introduce el ID IMDb (tt...) o TMDB (número) de la serie/anime:');
      if (!id) return;
      const season = document.getElementById('episodeSeasonSelect')?.selectedOptions?.[0]?.textContent?.match(/\d+/)?.[0]
        || window.prompt('Número de temporada:');
      const episode = document.getElementById('episodeNumber')?.value || '';
      if (!season || !episode) {
        status.textContent = 'Falta temporada o episodio.';
        return;
      }
      const url = tv(id, season, episode);
      if (!url) {
        status.textContent = 'ID IMDb/TMDB no válido.';
        return;
      }
      input.value = url;
      await check(url, 'tv', status);
    });
  }

  function init() {
    addContentControl();
    addEpisodeControl();
    const observer = new MutationObserver(() => {
      addContentControl();
      addEpisodeControl();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();

  window.MiAnimeVidSrc = Object.freeze({ movie, tv, cleanId, check });
})();
