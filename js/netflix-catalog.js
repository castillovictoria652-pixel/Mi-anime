const $ = id => document.getElementById(id);

export function initNetflixCatalogDiscovery({ canSearch = () => false, getAccessToken = async () => '' } = {}) {
  const search = $("netflixSearch");
  const region = $("netflixRegion");
  const type = $("netflixType");
  const searchButton = $("netflixSearchButton");
  const browseButton = $("netflixBrowseButton");
  const status = $("netflixStatus");
  const results = $("netflixResults");
  const loadMoreButton = $("netflixLoadMoreButton");
  if (!search || !region || !type || !searchButton || !browseButton || !status || !results || !loadMoreButton) return;

  let controller = null;
  let currentPage = 1;
  const setStatus = (message, error = false) => {
    status.textContent = message;
    status.classList.toggle("error", error);
  };
  const safeUrl = value => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" ? url.href : "https://www.netflix.com/";
    } catch { return "https://www.netflix.com/"; }
  };
  function render(items, append = false) {
    if (!append) results.replaceChildren();
    if (!items.length) {
      setStatus("No encontramos títulos de Netflix para esos criterios en este país.");
      return;
    }
    const fragment = document.createDocumentFragment();
    items.forEach(item => {
      const card = document.createElement("article");
      card.className = "netflix-catalog-card";
      if (item.poster) {
        const image = document.createElement("img");
        image.loading = "lazy";
        image.alt = "";
        image.src = safeUrl(item.poster);
        image.onerror = () => { image.hidden = true; };
        card.append(image);
      }
      const body = document.createElement("div");
      body.className = "netflix-catalog-card-body";
      const heading = document.createElement("h4");
      heading.textContent = item.title;
      const meta = document.createElement("p");
      meta.className = "muted";
      meta.textContent = [item.year, item.type === "movie" ? "Película" : item.type === "tv" ? "Serie" : "Contenido", item.region].filter(Boolean).join(" · ");
      const description = document.createElement("p");
      description.textContent = String(item.overview || "Sin sinopsis disponible.").slice(0, 260);
      const link = document.createElement("a");
      link.className = "primary netflix-open-link";
      link.href = safeUrl(item.netflixUrl);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Ver en Netflix ↗";
      body.append(heading, meta, description, link);
      card.append(body);
      fragment.append(card);
    });
    results.append(fragment);
    loadMoreButton.classList.toggle("hidden", items.length < 20);
    setStatus((append ? "Se añadieron " : "") + items.length + " títulos. La disponibilidad corresponde a " + region.value + ".");
  }
  async function requestCatalog(mode, append = false) {
    if (!canSearch()) {
      setStatus("Inicia sesión como administrador para consultar esta fuente.", true);
      return;
    }
    const query = search.value.trim();
    if (mode === "search" && query.length < 2) {
      setStatus("Escribe al menos dos caracteres para buscar.", true);
      search.focus();
      return;
    }
    if (!append) currentPage = 1;
    else currentPage += 1;
    controller?.abort();
    controller = new AbortController();
    const active = controller;
    searchButton.disabled = true;
    browseButton.disabled = true;
    if (!append) { results.replaceChildren(); loadMoreButton.classList.add("hidden"); }
    setStatus(mode === "browse" ? "Cargando el catálogo de Netflix…" : "Buscando títulos y verificando su disponibilidad en Netflix…");
    try {
      const params = new URLSearchParams({ mode, region: region.value, type: type.value, page: String(currentPage) });
      if (mode === "search") params.set("q", query);
      const accessToken = await getAccessToken();
      if (!accessToken) throw new Error("Tu sesión de administrador ha expirado. Inicia sesión nuevamente.");
      const response = await fetch("/api/netflix-catalog?" + params.toString(), {
        signal: active.signal,
        headers: { Accept: "application/json", Authorization: "Bearer " + accessToken }
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "HTTP " + response.status);
      if (controller !== active) return;
      render(payload.results || [], append);
    } catch (error) {
      if (error.name !== "AbortError" && controller === active) setStatus(error.message || "No se pudo cargar Netflix.", true);
    } finally {
      if (controller === active) {
        controller = null;
        searchButton.disabled = false;
        browseButton.disabled = false;
      }
    }
  }
  searchButton.addEventListener("click", () => requestCatalog("search"));
  browseButton.addEventListener("click", () => requestCatalog("browse"));
  loadMoreButton.addEventListener("click", () => requestCatalog("browse", true));
  search.addEventListener("keydown", event => {
    if (event.key === "Enter") { event.preventDefault(); requestCatalog("search"); }
  });
  region.addEventListener("change", () => { results.replaceChildren(); loadMoreButton.classList.add("hidden"); currentPage = 1; });
  type.addEventListener("change", () => { results.replaceChildren(); loadMoreButton.classList.add("hidden"); currentPage = 1; });
}
