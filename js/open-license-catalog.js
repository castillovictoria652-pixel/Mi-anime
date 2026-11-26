const API = 'https://archive.org';
const LICENSE_CATALOG_QUERY = 'mediatype:movies AND (licenseurl:http*creativecommons.org* OR rights:"Public Domain")';

export function initOpenLicenseCatalog() {
  const section = document.getElementById('openCatalogSection');
  const search = document.getElementById('openCatalogSearch');
  const kind = document.getElementById('openCatalogKind');
  const button = document.getElementById('openCatalogSearchButton');
  const status = document.getElementById('openCatalogStatus');
  const grid = document.getElementById('openCatalogGrid');
  if (!section || !search || !kind || !button || !status || !grid) return;

  let requestController = null;
  const setStatus = (message, error = false) => {
    status.textContent = message;
    status.classList.toggle('error', error);
  };
  const safeText = value => String(value || '').replace(/\s+/g, ' ').trim();
  const licenseInfo = metadata => {
    const url = safeText(metadata?.licenseurl);
    const rights = safeText(metadata?.rights);
    const normalized = url.toLowerCase();
    const allowed = normalized.includes('creativecommons.org/publicdomain/') ||
      /creativecommons\.org\/licenses\/by(?:-sa|-nc|-nd|-nc-sa|-nc-nd)?\//.test(normalized) ||
      /public domain/i.test(rights);
    if (!allowed) return null;
    let label = 'Licencia abierta';
    if (normalized.includes('/publicdomain/')) label = 'Dominio público';
    else if (normalized.includes('/licenses/')) {
      const match = normalized.match(/\/licenses\/(by(?:-[a-z-]+)?)(?:\/|$)/);
      if (match) label = 'Creative Commons ' + match[1].toUpperCase();
    } else if (/public domain/i.test(rights)) label = 'Dominio público (declarado)';
    return { url: url || 'https://creativecommons.org/publicdomain/mark/1.0/', label };
  };
  const playableFile = files => {
    const candidates = (Array.isArray(files) ? files : []).filter(file => {
      const name = safeText(file?.name);
      return /\.(mp4|m4v|webm|ogv)$/i.test(name) &&
        !/(thumb|sample|torrent|_meta|_files)/i.test(name) &&
        !file?.source?.toLowerCase?.().includes('metadata');
    });
    const rank = name => /\.mp4$/i.test(name) ? 0 : /\.webm$/i.test(name) ? 1 : /\.m4v$/i.test(name) ? 2 : 3;
    candidates.sort((a, b) => rank(a.name) - rank(b.name));
    return candidates[0] || null;
  };
  async function mapLimit(items, limit, task) {
    const output = new Array(items.length);
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        try { output[index] = await task(items[index]); } catch (_) { output[index] = null; }
      }
    }));
    return output;
  }
  async function resolveItem(doc, signal) {
    const response = await fetch(API + '/metadata/' + encodeURIComponent(doc.identifier), {
      signal, headers: { accept: 'application/json' }
    });
    if (!response.ok) return null;
    const payload = await response.json();
    const metadata = payload?.metadata || {};
    const license = licenseInfo(metadata);
    const file = playableFile(payload?.files);
    if (!license || !file) return null;
    return {
      id: doc.identifier,
      title: safeText(metadata.title || doc.title || doc.identifier),
      description: safeText(metadata.description || doc.description || ''),
      year: safeText(metadata.year || doc.year || ''),
      poster: API + '/services/img/' + encodeURIComponent(doc.identifier),
      license,
      video: API + '/download/' + encodeURIComponent(doc.identifier) + '/' + encodeURIComponent(file.name),
      fileName: file.name
    };
  }
  function render(items) {
    grid.replaceChildren();
    if (!items.length) {
      setStatus('No encontramos títulos con licencia abierta y un archivo de vídeo compatible. Prueba otra búsqueda.');
      return;
    }
    const fragment = document.createDocumentFragment();
    items.forEach(item => {
      const card = document.createElement('article');
      card.className = 'open-catalog-card';
      const poster = document.createElement('img');
      poster.loading = 'lazy';
      poster.alt = '';
      poster.src = item.poster;
      poster.onerror = () => { poster.hidden = true; };
      const body = document.createElement('div');
      body.className = 'open-catalog-card-body';
      const title = document.createElement('h3');
      title.textContent = item.title;
      const meta = document.createElement('p');
      meta.className = 'muted';
      meta.textContent = [item.year, kind.value === 'tv' ? 'TV clásica' : 'Película'].filter(Boolean).join(' · ');
      const description = document.createElement('p');
      description.className = 'open-catalog-description';
      description.textContent = item.description.slice(0, 230) || 'Sin descripción disponible.';
      const license = document.createElement('a');
      license.href = item.license.url;
      license.target = '_blank';
      license.rel = 'noopener noreferrer';
      license.className = 'open-catalog-license';
      license.textContent = item.license.label + ' · ver licencia';
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'primary';
      play.textContent = '▶ Reproducir vídeo';
      play.addEventListener('click', () => {
        window.dispatchEvent(new CustomEvent('mi-anime:play-provider-source', {
          detail: { title: item.title, url: item.video }
        }));
      });
      body.append(title, meta, description, license, play);
      card.append(poster, body);
      fragment.append(card);
    });
    grid.append(fragment);
    setStatus(items.length + ' títulos con vídeo compatible encontrados. La licencia se muestra en cada ficha.');
  }
  async function searchCatalog() {
    requestController?.abort();
    requestController = new AbortController();
    const signal = requestController.signal;
    const term = safeText(search.value).slice(0, 100);
    const selectedKind = kind.value;
    button.disabled = true;
    grid.replaceChildren();
    setStatus('Buscando títulos abiertos y comprobando sus archivos de vídeo…');
    try {
      let query = LICENSE_CATALOG_QUERY;
      if (selectedKind === 'tv') query += ' AND (subject:television OR subject:tv OR subject:series OR collection:classic_tv)';
      if (term) {
        const phrase = term.replace(/[+\-!(){}\[\]^"~*?:\\/]/g, '\\$&');
        query += ' AND (title:"' + phrase + '" OR description:"' + phrase + '" OR subject:"' + phrase + '")';
      }
      const params = new URLSearchParams();
      params.set('q', query);
      ['identifier', 'title', 'description', 'year'].forEach(field => params.append('fl[]', field));
      params.set('rows', '24');
      params.set('page', '1');
      params.set('output', 'json');
      params.append('sort[]', 'downloads desc');
      const response = await fetch(API + '/advancedsearch.php?' + params.toString(), {
        signal, headers: { accept: 'application/json' }
      });
      if (!response.ok) throw new Error('Internet Archive respondió HTTP ' + response.status);
      const payload = await response.json();
      const docs = payload?.response?.docs || [];
      const checked = await mapLimit(docs, 4, doc => resolveItem(doc, signal));
      if (signal.aborted) return;
      render(checked.filter(Boolean).slice(0, 12));
    } catch (error) {
      if (!signal.aborted) setStatus('No se pudo consultar el catálogo: ' + error.message, true);
    } finally {
      if (requestController?.signal === signal) {
        requestController = null;
        button.disabled = false;
      }
    }
  }
  button.addEventListener('click', searchCatalog);
  search.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); searchCatalog(); }
  });
  kind.addEventListener('change', searchCatalog);
  searchCatalog();
}
