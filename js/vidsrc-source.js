(() => {
  'use strict';
  const BASE = 'https://vidsrc.sh';

  function cleanId(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      const url = new URL(raw);
      const parts = url.pathname.split('/').filter(Boolean);
      const imdb = parts.find(part => /^tt\\d{7,9}$/i.test(part));
      if (imdb) return imdb;
      const numeric = parts.find(part => /^\\d{1,10}$/.test(part));
      if (numeric) return numeric;
      const queryId = url.searchParams.get('tmdb') || url.searchParams.get('imdb');
      if (queryId && /^(?:tt\\d{7,9}|\\d{1,10})$/i.test(queryId)) return queryId;
    } catch (_) {}
    return /^(?:tt\\d{7,9}|\\d{1,10})$/i.test(raw) ? raw : '';
  }

  function movie(id) {
    const value = cleanId(id);
    return value ? BASE + '/embed/movie/' + encodeURIComponent(value) : '';
  }

  function tv(id, season, episode) {
    const value = cleanId(id);
    if (!value) return '';
    if (season && episode) return BASE + '/embed/tv/' + encodeURIComponent(value) + '/' + encodeURIComponent(season) + '/' + encodeURIComponent(episode);
    return BASE + '/embed/tv/' + encodeURIComponent(value);
  }

  function field(labelText, control) {
    const label = document.createElement('label');
    label.className = 'vidsrc-source-field';
    label.append(document.createTextNode(labelText), control);
    return label;
  }

  function selectSource(id) {
    const select = document.createElement('select');
    select.id = id;
    select.innerHTML = '<option value="vidsrc">VidSrc</option><option value="external">Enlace externo/manual</option>';
    return select;
  }

  function idInput(id, placeholder) {
    const input = document.createElement('input');
    input.id = id;
    input.type = 'text';
    input.autocomplete = 'off';
    input.placeholder = placeholder;
    return input;
  }

  function wireContent() {
    const url = document.getElementById('contentVideo');
    if (!url || document.getElementById('contentSourceProvider')) return;
    const panel = document.createElement('div');
    panel.className = 'vidsrc-source-controls';
    const provider = selectSource('contentSourceProvider');
    const id = idInput('contentVidSrcId', 'ID IMDb (tt...) o TMDB');
    const status = document.createElement('p');
    status.className = 'notice';
    status.setAttribute('role', 'status');
    panel.append(field('Fuente de reproducción', provider), field('ID del título en VidSrc', id), status);
    url.parentElement.append(panel);

    const update = () => {
      const type = document.getElementById('contentType')?.value || 'series';
      const category = document.getElementById('contentCategory')?.value || 'anime';
      const isMovie = type === 'movie' || category === 'movie';
      const useVidSrc = provider.value === 'vidsrc';
      id.disabled = !useVidSrc;
      if (useVidSrc) {
        const link = isMovie ? movie(id.value) : tv(id.value);
        if (link) {
          url.value = link;
          status.textContent = 'VidSrc quedará guardado como fuente de reproducción del título.';
        } else {
          url.value = '';
          status.textContent = 'Introduce un ID IMDb o TMDB válido para generar el enlace.';
        }
      } else {
        status.textContent = 'Se conservará el enlace externo que introduzcas en el campo URL del vídeo.';
      }
    };
    provider.addEventListener('change', update);
    id.addEventListener('input', update);
    document.getElementById('contentType')?.addEventListener('change', update);
    document.getElementById('contentCategory')?.addEventListener('change', update);
    provider.value = url.value.startsWith(BASE + '/') ? 'vidsrc' : 'external';
    if (provider.value === 'vidsrc') {
      const match = url.value.match(/\\/(?:movie|tv)\\/(tt\\d{7,9}|\\d{1,10})/i);
      if (match) id.value = match[1];
    }
    update();
  }

  function wireEpisode() {
    const url = document.getElementById('episodeUrl');
    if (!url || document.getElementById('episodeSourceProvider')) return;
    const panel = document.createElement('div');
    panel.className = 'vidsrc-source-controls';
    const provider = selectSource('episodeSourceProvider');
    const id = idInput('episodeVidSrcId', 'ID IMDb (tt...) o TMDB de la serie/anime');
    const status = document.createElement('p');
    status.className = 'notice';
    status.setAttribute('role', 'status');
    panel.append(field('Fuente de reproducción', provider), field('ID de la serie en VidSrc', id), status);
    url.parentElement.append(panel);

    const update = () => {
      const seasonText = document.getElementById('episodeSeasonSelect')?.selectedOptions?.[0]?.textContent || '';
      const season = seasonText.match(/\\d+/)?.[0] || '';
      const episode = document.getElementById('episodeNumber')?.value || '';
      const useVidSrc = provider.value === 'vidsrc';
      id.disabled = !useVidSrc;
      if (useVidSrc) {
        const link = tv(id.value, season, episode);
        if (link && season && episode) {
          url.value = link;
          status.textContent = 'VidSrc quedará guardado para este episodio (' + season + 'x' + episode + ').';
        } else {
          url.value = '';
          status.textContent = 'Introduce el ID IMDb/TMDB y verifica la temporada y el episodio.';
        }
      } else {
        status.textContent = 'Se conservará el enlace externo que introduzcas en el campo URL del episodio.';
      }
    };
    provider.addEventListener('change', update);
    id.addEventListener('input', update);
    document.getElementById('episodeSeasonSelect')?.addEventListener('change', update);
    document.getElementById('episodeNumber')?.addEventListener('input', update);
    provider.value = url.value.startsWith(BASE + '/') ? 'vidsrc' : 'external';
    const match = url.value.match(/\\/tv\\/(tt\\d{7,9}|\\d{1,10})/i);
    if (match) id.value = match[1];
    update();
  }

  function init() {
    wireContent();
    wireEpisode();
    const observer = new MutationObserver(() => {
      wireContent();
      wireEpisode();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();

  window.MiAnimeVidSrc = Object.freeze({ movie, tv, cleanId });
})();
