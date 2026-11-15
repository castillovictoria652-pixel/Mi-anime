
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// Configuración del proyecto Supabase.
const SUPABASE_URL = 'https://bwtpanqpjioneorjsnxw.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_aP98H4hFuo7qZiPQbKeKIg_0-SJnu7-';
const BUCKET = 'mi-anime';
const ADMIN_EMAIL = 'castillovictoria652@gmail.com';
const ADMIN_NAME = 'Eris';
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = id => document.getElementById(id);
let series = [], selectedId = null, authMode = 'login', currentUser = null, isAdmin = false, realtimeChannel = null;

function applyRole(user) {
  currentUser = user || null;
  isAdmin = !!user && String(user.email || '').toLowerCase() === ADMIN_EMAIL;
  $('adminOpen').classList.toggle('hidden', !isAdmin);
  $('newSeries').classList.toggle('hidden', !isAdmin);
  $('newMovie').classList.toggle('hidden', !isAdmin);
  $('adminEmail').textContent = isAdmin ? `${ADMIN_NAME} · ${user.email}` : '';
}
function requireAdmin() {
  if (!isAdmin) { alert('Esta función está reservada para la cuenta administradora.'); return false; }
  return true;
}
function setAuthMode(mode) {
  authMode = mode;
  $('authHeading').textContent = mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta';
  $('authSubtitle').textContent = mode === 'login' ? 'Entra para acceder a tu biblioteca desde cualquiera de tus dispositivos.' : 'Regístrate para crear tu cuenta y guardar tu biblioteca en la nube.';
  $('authSubmit').textContent = mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta';
  $('authSwitchText').textContent = mode === 'login' ? '¿No tienes cuenta?' : '¿Ya tienes cuenta?';
  $('authSwitch').textContent = mode === 'login' ? 'Crear cuenta' : 'Iniciar sesión';
  $('authPassword').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  $('loginError').textContent = '';
}
$('authSwitch').onclick = () => setAuthMode(authMode === 'login' ? 'register' : 'login');
$('authForm').addEventListener('submit', async e => {
  e.preventDefault(); $('authSubmit').disabled = true; $('loginError').textContent = 'Procesando…';
  try {
    const email = $('authEmail').value.trim(), password = $('authPassword').value;
    if (authMode === 'register') {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) throw error;
      if (!data.session) $('loginError').textContent = 'Cuenta creada. Revisa tu correo y confirma la dirección antes de iniciar sesión.';
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (err) {
    const msg = String(err.message || '');
    $('loginError').textContent = /already registered|already exists/i.test(msg) ? 'Ese correo ya tiene una cuenta. Inicia sesión.' : /Invalid login credentials/i.test(msg) ? 'Correo o contraseña incorrectos.' : msg || 'No se pudo completar el acceso.';
  } finally { $('authSubmit').disabled = false; }
});
function modal(id, on = true) { $(id).classList.toggle('open', on); }
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => modal(b.dataset.close, false));
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) modal(m.id, false); }));
function cleanText(v, max = 500) { return String(v ?? '').trim().slice(0, max); }
function showApp() {
  $('loginView').classList.add('hidden'); $('appView').classList.remove('hidden');
  applyRole(currentUser); connectSupabase();
}
$('logout').onclick = async () => {
  if (realtimeChannel) { await supabase.removeChannel(realtimeChannel); realtimeChannel = null; }
  await supabase.auth.signOut(); $('appView').classList.add('hidden'); $('loginView').classList.remove('hidden'); $('authPassword').value = '';
};
async function uploadMedia(file, folder) {
  if (!file || !file.type.startsWith('video/')) throw new Error('Selecciona un archivo de vídeo válido.');
  const safeName = file.name.replace(/[^\w.-]/g, '_');
  const path = `${folder}/${crypto.randomUUID()}_${safeName}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}
async function playableUrl(path) {
  if (!path) return '';
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}
async function hydrateItem(item) {
  const copy = { ...item, id: item.id, type: item.type || 'series', createdAt: item.created_at };
  copy.play_url = copy.storage_path ? await playableUrl(copy.storage_path) : (copy.url || '');
  copy.episodes = await Promise.all((item.episodes || []).map(async ep => ({ ...ep, play_url: ep.storage_path ? await playableUrl(ep.storage_path) : (ep.url || '') })));
  return copy;
}
async function loadCatalog() {
  const { data, error } = await supabase.from('series').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  series = await Promise.all((data || []).map(hydrateItem));
  $('cloudStatus').textContent = 'Supabase conectado'; render();
}
async function connectSupabase() {
  $('cloudStatus').textContent = 'Conectando…';
  try {
    await loadCatalog();
    if (realtimeChannel) await supabase.removeChannel(realtimeChannel);
    realtimeChannel = supabase.channel('mi-anime-series-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'series' }, () => loadCatalog().catch(console.error))
      .subscribe(status => { if (status === 'CHANNEL_ERROR') $('cloudStatus').textContent = 'Sin tiempo real: revisa Realtime en Supabase'; });
  } catch (err) { $('cloudStatus').textContent = 'Error de Supabase'; console.error(err); $('loginError').textContent = err.message || 'No se pudo cargar la biblioteca.'; }
}
function makeCard(s) {
  const card = document.createElement('article'); card.className = 'tile';
  const poster = document.createElement('div'); poster.className = 'poster';
  if (s.poster) { const img = document.createElement('img'); img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.src = s.poster; img.alt = 'Portada de ' + s.name; img.onerror = () => { img.remove(); poster.textContent = '▶'; }; poster.append(img); } else poster.textContent = '▶';
  const body = document.createElement('div'); body.className = 'tilebody';
  const h = document.createElement('h3'); h.textContent = s.name;
  const p = document.createElement('p'); p.textContent = s.type === 'movie' ? 'Película' : (s.episodes || []).length + ' episodio(s) · Serie';
  const btn = document.createElement('button'); btn.textContent = s.type === 'movie' ? '▶ Reproducir' : 'Ver episodios';
  btn.onclick = () => s.type === 'movie' ? playMovie(s) : openDetails(s.id);
  poster.style.cursor = 'pointer'; poster.onclick = btn.onclick;
  body.append(h,p,btn); card.append(poster,body); return card;
}
function render() {
  const q = $('search').value.trim().toLowerCase(), filter = $('contentFilter').value;
  const filtered = series.filter(s => (filter === 'all' || (s.type || 'series') === filter) && ((s.name + ' ' + (s.description || '')).toLowerCase().includes(q)));
  const catalog = $('catalog'); catalog.replaceChildren();
  $('count').textContent = `${filtered.length} título(s)`;
  $('empty').classList.toggle('hidden', filtered.length !== 0);
  const featured = filtered[0] || series[0] || null;
  $('featuredTitle').textContent = featured ? featured.name : 'Tu próximo anime favorito';
  $('featuredDescription').textContent = featured ? (featured.description || (featured.type === 'movie' ? 'Película disponible en tu biblioteca.' : 'Descubre temporadas y episodios.')) : 'Explora series y películas, descubre nuevas historias y continúa donde lo dejaste.';
  $('featuredPlay').disabled = !featured;
  $('featuredInfo').disabled = !featured;
  if (featured && featured.poster) {
    const safe = featured.poster.replace(/["\\\\]/g, '');
    $('inicio').style.backgroundImage = `linear-gradient(90deg,#080808 0%,rgba(8,8,8,.78) 42%,rgba(8,8,8,.18) 100%),linear-gradient(0deg,#080808 0%,transparent 48%),url("${safe}")`;
    $('inicio').style.backgroundPosition = 'center,center,center 28%';
    $('inicio').style.backgroundSize = 'cover';
  } else {
    $('inicio').style.backgroundImage = '';
  }
  $('featuredPlay').onclick = () => featured && (featured.type === 'movie' ? playMovie(featured) : openDetails(featured.id));
  $('featuredInfo').onclick = () => featured && (featured.type === 'movie' ? playMovie(featured) : openDetails(featured.id));
  const groups = [
    {title:'Series',items:filtered.filter(x=>(x.type||'series')==='series')},
    {title:'Películas',items:filtered.filter(x=>x.type==='movie')}
  ].filter(g=>g.items.length);
  for (const group of groups) {
    const section=document.createElement('section'); section.className='content-row';
    const heading=document.createElement('h2'); heading.className='row-heading'; heading.textContent=group.title;
    const track=document.createElement('div'); track.className='row-track';
    for(const item of group.items) track.append(makeCard(item));
    section.append(heading,track); catalog.append(section);
  }
  if (!groups.length && filtered.length===0) {
    const section=document.createElement('section'); section.className='content-row';
    const heading=document.createElement('h2'); heading.className='row-heading'; heading.textContent='Tu biblioteca está esperando';
    const note=document.createElement('p'); note.className='muted'; note.textContent='Cuando agregues contenido, aparecerá aquí.';
    section.append(heading,note); catalog.append(section);
  }
}

document.querySelectorAll('.nav-links [data-filter]').forEach(link => link.addEventListener('click', e => {
  e.preventDefault(); $('contentFilter').value = link.dataset.filter; $('search').value = ''; render();
  document.getElementById('inicio').scrollIntoView({behavior:'smooth'});
}));
$('search').addEventListener('input', render); $('contentFilter').addEventListener('change', render); $('refresh').onclick = () => loadCatalog().catch(err => alert(err.message));
$('adminOpen').onclick = () => { if (requireAdmin()) modal('adminModal'); };
$('adminAddSeries').onclick = () => { if (requireAdmin()) { modal('adminModal', false); modal('seriesModal'); } };
$('adminAddMovie').onclick = () => { if (requireAdmin()) { modal('adminModal', false); modal('movieModal'); } };
$('newSeries').onclick = () => { if (requireAdmin()) modal('seriesModal'); };
$('seriesForm').onsubmit = async e => {
  e.preventDefault(); if (!requireAdmin()) return;
  const item = { type: 'series', name: cleanText($('seriesName').value, 100), description: cleanText($('seriesDesc').value), poster: cleanText($('seriesPoster').value, 1000), episodes: [] };
  try { const { error } = await supabase.from('series').insert(item); if (error) throw error; e.target.reset(); modal('seriesModal', false); await loadCatalog(); }
  catch (err) { console.error(err); alert('No se pudo guardar: ' + (err.message || 'revisa las políticas SQL.')); }
};
$('newMovie').onclick = () => { if (requireAdmin()) modal('movieModal'); };
$('movieForm').onsubmit = async e => {
  e.preventDefault(); if (!requireAdmin()) return; const btn = $('saveMovie'); btn.disabled = true; let url = $('movieUrl').value.trim(), storage_path = null;
  try {
    const file = $('movieFile').files[0]; if (file) { $('movieUploadStatus').textContent = 'Subiendo vídeo…'; storage_path = await uploadMedia(file, 'movies'); url = ''; }
    if (!url && !storage_path) throw new Error('Añade un enlace o selecciona un vídeo.');
    const item = { type: 'movie', name: cleanText($('movieName').value, 120), description: cleanText($('movieDesc').value), poster: cleanText($('moviePoster').value, 1000), url, storage_path, episodes: [] };
    const { error } = await supabase.from('series').insert(item); if (error) throw error;
    e.target.reset(); $('movieUploadStatus').textContent = ''; modal('movieModal', false); await loadCatalog();
  } catch (err) { console.error(err); $('movieUploadStatus').textContent = err.message || 'No se pudo guardar la película.'; } finally { btn.disabled = false; }
};
function playMovie(movie) { $('playerTitle').textContent = movie.name; $('player').src = movie.play_url || ''; modal('playerModal'); }
function openDetails(id) {
  selectedId = id; const s = series.find(x => x.id === id); if (!s) return;
  $('detailTitle').textContent = s.name; $('detailDesc').textContent = s.description || ''; $('episodeList').replaceChildren();
  const eps = [...(s.episodes || [])].sort((a, b) => (a.season - b.season) || (a.number - b.number));
  for (const ep of eps) {
    const row = document.createElement('div'); row.className = 'episode'; const info = document.createElement('div'); info.className = 'grow';
    const title = document.createElement('b'); title.textContent = `T${ep.season} · E${ep.number} — ${ep.name}`;
    const sub = document.createElement('small'); sub.textContent = ep.play_url ? 'Disponible para reproducir' : 'Sin enlace de vídeo'; info.append(title, sub); row.append(info);
    if (ep.play_url) { const play = document.createElement('button'); play.textContent = 'Reproducir'; play.onclick = () => playEpisode(ep); row.append(play); }
    $('episodeList').append(row);
  }
  modal('detailModal');
}
$('addEpisode').onclick = () => { if (!requireAdmin()) return; modal('detailModal', false); modal('episodeModal'); };
$('deleteSeries').onclick = async () => {
  if (!requireAdmin()) return; if (!selectedId || !confirm('¿Eliminar este contenido y sus episodios?')) return;
  try { const { error } = await supabase.from('series').delete().eq('id', selectedId); if (error) throw error; modal('detailModal', false); await loadCatalog(); }
  catch (err) { console.error(err); alert('No se pudo eliminar: ' + err.message); }
};
$('episodeForm').onsubmit = async e => {
  e.preventDefault(); if (!requireAdmin()) return; const s = series.find(x => x.id === selectedId); if (!s || s.type === 'movie') return;
  let url = $('episodeUrl').value.trim(), storage_path = null, file = $('episodeFile').files[0]; $('saveEpisode').disabled = true;
  try {
    if (file) { $('uploadStatus').textContent = 'Subiendo vídeo…'; storage_path = await uploadMedia(file, `episodes/${selectedId}`); url = ''; }
    if (!url && !storage_path) throw new Error('Añade un enlace o selecciona un vídeo.');
    const episode = { id: crypto.randomUUID(), name: cleanText($('episodeName').value, 120), season: Number($('episodeSeason').value), number: Number($('episodeNumber').value), url, storage_path, createdAt: Date.now() };
    const rawEpisodes = [...(s.episodes || []).map(({ play_url, ...ep }) => ep), episode];
    const { error } = await supabase.from('series').update({ episodes: rawEpisodes }).eq('id', selectedId); if (error) throw error;
    e.target.reset(); $('uploadStatus').textContent = ''; modal('episodeModal', false); await loadCatalog(); openDetails(selectedId);
  } catch (err) { console.error(err); $('uploadStatus').textContent = err.message || 'No se pudo guardar el episodio.'; }
  finally { $('saveEpisode').disabled = false; }
};
function playEpisode(ep) { $('playerTitle').textContent = ep.name; $('player').src = ep.play_url || ''; modal('playerModal'); }
$('playerModal').addEventListener('click', e => { if (e.target === $('playerModal')) { $('player').pause(); $('player').removeAttribute('src'); $('player').load(); } });
document.querySelector('[data-close="playerModal"]').onclick = () => { $('player').pause(); $('player').removeAttribute('src'); $('player').load(); modal('playerModal', false); };
supabase.auth.onAuthStateChange((_event, session) => {
  const user = session?.user || null;
  setTimeout(() => {
    applyRole(user);
    if (user) showApp();
    else { $('appView').classList.add('hidden'); $('loginView').classList.remove('hidden'); series = []; render(); if (realtimeChannel) { supabase.removeChannel(realtimeChannel); realtimeChannel = null; } }
  }, 0);
});
