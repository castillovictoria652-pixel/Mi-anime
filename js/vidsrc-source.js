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
    const value = cleanId(id);
    return value ? VIDSRC + '/embed/movie/' + encodeURIComponent(value) : '';
  }

  function tv(id, season, episode) {
    const value = cleanId(id);
    if (!value) return '';
    if (season && episode) return VIDSRC + '/embed/tv/' + encodeURIComponent(value) + '/' + encodeURIComponent(season) + '/' + encodeURIComponent(episode);
    return VIDSRC + '/embed/tv/' + encodeURIComponent(value);
  }

  function setSelected(statusEl, kind) {
    if (!statusEl) return;
    statusEl.textContent = 'VidSrc seleccionado como fuente de ' + (kind === 'movie' ? 'película' : 'episodio/serie') + '. Guarda el formulario para aplicar el enlace. La disponibilidad depende del catálogo externo.';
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
    const button = makeButton('▶ Usar VidSrc como fuente');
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
      setSelected(status, type === 'movie' || category === 'movie' ? 'movie' : 'tv');
    });
  }

  function addEpisodeControl() {
    const input = document.getElementById('episodeUrl');
    if (!input || document.getElementById('vidsrcEpisodeButton')) return;
    const wrap = document.createElement('div');
    wrap.className = 'vidsrc-admin-control';
    const button = makeButton('▶ Usar VidSrc como fuente del episodio');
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
      setSelected(status, 'tv');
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

  window.MiAnimeVidSrc = Object.freeze({ movie, tv, cleanId });
})();
