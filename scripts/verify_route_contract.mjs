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
assert.doesNotMatch(app, /signInWithPassword|\.auth\.signUp\(|resetPasswordForEmail|signOut\(/, 'Login, registration, password recovery and logout UI must stay removed.');
assert.equal(map.pages.find(page => page.id === 'anime')?.view, 'anime');
assert.equal(map.pages.find(page => page.id === 'series')?.view, 'series');
assert.match(app, /media_category/);
const worker = fs.readFileSync(new URL('../cloudflare/worker.js', import.meta.url), 'utf8');
const discovery = fs.readFileSync(new URL('../js/catalog-discovery.js', import.meta.url), 'utf8');
for (const provider of ['AllmangaProvider','AnimeParadiseProvider','AnikotoProvider','MegaPlayProvider','GogoanimeProvider']) {
  assert.ok(worker.includes('new ' + provider + '(sdkHttp)'), `Missing episode source: ${provider}`);
}
assert.ok(discovery.includes("providerIds=['allmanga','animeparadise','anikoto','megaplay','gogoanime']"));
assert.ok(discovery.includes("provider==='auto'"), 'Automatic multi-source discovery must be available');

assert.ok(app.includes("state.view==='anime'"));
assert.ok(app.includes("state.view==='series'"));
console.log(`Mi Anime route contract OK: ${map.pages.length} routes; login and account UI removed; existing admin session check retained.`);
