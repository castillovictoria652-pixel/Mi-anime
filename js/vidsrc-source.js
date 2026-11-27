(() => {
  'use strict';

  const BASE = 'https://vidsrc.sh';
  const $ = id => document.getElementById(id);

  function cleanId(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      const url = new URL(raw);
      const parts = url.pathname.split('/').filter(Boolean);
      const imdb = parts.find(part => /^tt\d{7,9}$/i.test(part));
      if (imdb) return imdb;
      const numeric = parts.find(part => /^\d{1,10}$/.test(part));
      if (numeric) return numeric;
      const queryId = url.searchParams.get('tmdb') || url.searchParams.get('imdb');
      if (queryId && /^(?:tt\d{7,9}|\d{1,10})$/i.test(queryId)) return queryId;
    } catch (_) {}
    return /^(?:tt\d{7,9}|\d{1,10})$/i.test(raw) ? raw : '';
  }

  function movie(id) {
    const value = cleanId(id);
    return value ? BASE + '/embed/movie/' + encodeURIComponent(value) : '';
  }

  function tv(id, season, episode) {
    const value = cleanId(id);
    if (!value) return '';
    return season && episode
      ? BASE + '/embed/tv/' + encodeURIComponent(value) + '/' + encodeURIComponent(season) + '/' + encodeURIComponent(episode)
      : BASE + '/embed/tv/' + encodeURIComponent(value);
  }

  function field(labelText, control) {
    const label = document.createElement('label');
    label.className = 'vidsrc-source-field';
    label.append(document.createTextNode(labelText), control);
    return label;
  }

  function makeProvider(id) {
    const select = document.createElement('select');
    select.id = id;
    for (const [value, label] of [['external', 'Enlace externo/manual'], ['vidsrc', 'VidSrc']]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      select.append(option);
    }
    return select;
  }

  function makeIdInput(id, placeholder) {
    const input = document.createElement('input');
    input.id = id;
    input.type = 'text';
    input.autocomplete = 'off';
    input.placeholder = placeholder;
    return input;
  }

  function parseVidSrc(url) {
    try {
      const parsed = new URL(url);
      if (parsed.hostname !== 'vidsrc.sh' && !parsed.hostname.endsWith('.vidsrc.sh')) return null;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const kind = parts[1];
      if (parts[0] !== 'embed' || !['movie', 'tv'].includes(kind)) return null;
      const id = cleanId(parts[2]);
      if (!id) return null;
      return { kind, id, season: parts[3] || '', episode: parts[4] || '' };
    } catch (_) {
      return null;
    }
  }

  function wireContent() {
    const url = $('contentVideo');
    if (!url || $('contentSourceProvider')) return;

    const panel = document.createElement('div');
    panel.className = 'vidsrc-source-controls';
    const provider = makeProvider('contentSourceProvider');
    const id = makeIdInput('contentVidSrcId', 'ID IMDb (tt...) o TMDB');
    const status = document.createElement('p');
    status.className = 'notice';
    status.setAttribute('role', 'status');
    panel.append(field('Fuente de reproducción', provider), field('ID IMDb/TMDB', id), status);
    url.parentElement.append(panel);

    const syncFromUrl = () => {
      const parsed = parseVidSrc(url.value);
      if (parsed) {
        provider.value = 'vidsrc';
        id.value = parsed.id;
      } else if (provider.value !== 'vidsrc') {
        provider.value = 'external';
      }
    };

    const update = () => {
      const type = $('contentType')?.value || 'series';
      const category = $('contentCategory')?.value || 'anime';
      const isMovie = type === 'movie' || category === 'movie';
      const useVidSrc = provider.value === 'vidsrc';
      id.disabled = !useVidSrc;
      if (!useVidSrc) {
        status.textContent = 'Se conservará el enlace externo/manual del campo URL del vídeo.';
        return;
      }
      const link = isMovie ? movie(id.value) : tv(id.value);
      if (!link) {
        status.textContent = 'Introduce un ID IMDb (tt...) o TMDB numérico válido.';
        return;
      }
      url.value = link;
      status.textContent = 'Enlace VidSrc generado. Se guardará con el contenido al pulsar Guardar.';
    };

    provider.addEventListener('change', update);
    id.addEventListener('input', update);
    $('contentType')?.addEventListener('change', update);
    $('contentCategory')?.addEventListener('change', update);
    url.addEventListener('input', syncFromUrl);
    document.addEventListener('focusin', event => {
      if (event.target === url || panel.contains(event.target)) {
        syncFromUrl();
        id.disabled = provider.value !== 'vidsrc';
      }
    });
    syncFromUrl();
    if (provider.value === 'external') status.textContent = 'Elige VidSrc para generar una fuente o conserva tu enlace externo.';
  }

  function wireEpisode() {
    const url = $('episodeUrl');
    if (!url || $('episodeSourceProvider')) return;

    const panel = document.createElement('div');
    panel.className = 'vidsrc-source-controls';
    const provider = makeProvider('episodeSourceProvider');
    const id = makeIdInput('episodeVidSrcId', 'ID IMDb (tt...) o TMDB de la serie/anime');
    const status = document.createElement('p');
    status.className = 'notice';
    status.setAttribute('role', 'status');
    panel.append(field('Fuente de reproducción', provider), field('ID de la serie en VidSrc', id), status);
    url.parentElement.append(panel);

    const seasonEpisode = () => {
      const seasonText = $('episodeSeasonSelect')?.selectedOptions?.[0]?.textContent || '';
      const season = seasonText.match(/\d+/)?.[0] || '';
      const episode = String($('episodeNumber')?.value || '').trim();
      return { season, episode };
    };

    const syncFromUrl = () => {
      const parsed = parseVidSrc(url.value);
      if (parsed?.kind === 'tv') {
        provider.value = 'vidsrc';
        id.value = parsed.id;
      } else if (provider.value !== 'vidsrc') {
        provider.value = 'external';
      }
    };

    const update = () => {
      const { season, episode } = seasonEpisode();
      const useVidSrc = provider.value === 'vidsrc';
      id.disabled = !useVidSrc;
      if (!useVidSrc) {
        status.textContent = 'Se conservará el enlace externo/manual del campo URL del episodio.';
        return;
      }
      const link = tv(id.value, season, episode);
      if (!link || !season || !episode) {
        status.textContent = 'Introduce un ID IMDb/TMDB y verifica la temporada y el número de episodio.';
        return;
      }
      url.value = link;
      status.textContent = 'Enlace VidSrc generado para el episodio ' + season + 'x' + episode + '. Se guardará al pulsar Guardar.';
    };

    provider.addEventListener('change', update);
    id.addEventListener('input', update);
    $('episodeSeasonSelect')?.addEventListener('change', update);
    $('episodeNumber')?.addEventListener('input', update);
    url.addEventListener('input', syncFromUrl);
    document.addEventListener('focusin', event => {
      if (event.target === url || panel.contains(event.target)) {
        syncFromUrl();
        id.disabled = provider.value !== 'vidsrc';
      }
    });
    syncFromUrl();
    if (provider.value === 'external') status.textContent = 'Elige VidSrc para generar una fuente o conserva tu enlace externo.';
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  window.MiAnimeVidSrc = Object.freeze({ movie, tv, cleanId });
})();