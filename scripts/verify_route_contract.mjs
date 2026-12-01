import fs from 'node:fs';
import assert from 'node:assert/strict';

const app = fs.readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const map = JSON.parse(fs.readFileSync(new URL('../config/subwebs.json', import.meta.url), 'utf8'));
const expected = ['/','/anime','/series','/peliculas','/mi-lista','/historial','/anime/:id','/series/:id','/peliculas/:id','/episodios/:seriesId','/watch/:episodeId','/watch/movie/:movieId','/admin'];
for (const route of expected) assert.ok(map.pages.some(page => page.path === route), `Missing route: ${route}`);
for (const token of ['function navigateAppView','function restoreAppRoute','function appRouteFromLocation','function navigateToWatch','supabase.auth.getSession()']) {
  assert.ok(app.includes(token), `Missing application contract: ${token}`);
}
assert.equal(map.subdomainsEnabled, false, 'Subdomains must stay disabled until domain and shared auth are configured');
assert.match(app, /supabase\.auth\.onAuthStateChange/);
assert.match(app, /signInWithPassword/, 'Email/password login must remain available.');
assert.match(app, /supabase\.auth\.signOut\(/, 'Logout must remain available.');
assert.equal(map.pages.find(page => page.id === 'anime')?.view, 'anime');
assert.equal(map.pages.find(page => page.id === 'series')?.view, 'series');
assert.match(app, /media_category/);
assert.match(app, /navigateToWatch\('\/watch\/movie\/'\+encodeURIComponent\(String\(t\.id\)\)\)/, 'Movie playback must use its dedicated in-app watch route.');
assert.match(app, /source\.kind==='google-drive'\?'Reproduciendo desde Google Drive dentro de Mi Anime\.'/);

const worker = fs.readFileSync(new URL('../cloudflare/worker.js', import.meta.url), 'utf8');
const discovery = fs.readFileSync(new URL('../js/catalog-discovery.js', import.meta.url), 'utf8');
for (const provider of ['AllmangaProvider','AnimeParadiseProvider','AnikotoProvider','MegaPlayProvider','GogoanimeProvider']) {
  assert.ok(worker.includes('new ' + provider + '(sdkHttp)'), `Missing episode source: ${provider}`);
}
assert.ok(discovery.includes("providerIds=['animes','allmanga','animeparadise','anikoto','megaplay','gogoanime']"));
assert.ok(discovery.includes("selected==='auto'"), 'Automatic multi-source discovery must be available');

assert.ok(app.includes("state.view==='anime'"));
assert.ok(app.includes("state.view==='series'"));
console.log(`Mi Anime route contract OK: ${map.pages.length} routes; authentication and admin session contracts retained.`);
