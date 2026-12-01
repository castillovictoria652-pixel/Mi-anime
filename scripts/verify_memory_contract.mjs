import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = path => fs.readFileSync(path, 'utf8');
const visual = read('js/visual-effects.js');
const css = read('css/experience.css');
const html = read('index.html');
const app = read('js/app.js');
const worker = read('cloudflare/worker.js');
const sw = read('sw.js');

assert.match(visual, /MAX_DEVICE_MEMORY_GIB\s*=\s*4/);
assert.match(visual, /PAGE_MEMORY_BUDGET_MIB\s*=\s*200/);
assert.match(visual, /HEAP_SOFT_LIMIT_MIB\s*=\s*128/);
assert.match(visual, /HEAP_HARD_LIMIT_MIB\s*=\s*160/);
assert.match(visual, /performance\?\.memory/);
assert.match(visual, /ma-memory-pressure/);
assert.match(css, /body\.ma-low-power/);
assert.match(css, /backdrop-filter:\s*none\s*!important/);
assert.match(css, /will-change:\s*auto\s*!important/);

// Playback contract: the HTML5 native engine receives internal video proxy routes directly.
assert.match(html, /<video[^>]*preload="auto"/i);
assert.doesNotMatch(html, /<video[^>]*\bcrossorigin\s*=/i);
assert.match(app, /createNativePlayer\(\$\('player'\)\)/);
assert.match(read('js/native-player.js'), /window\.videojs/);
assert.match(app, /isPcloudStream\s*=\s*u=>/);
assert.match(app, /\/api\/(?:media-proxy|anime\/play|pcloud-stream)\?/);
const pcloudNativeRoute = app.indexOf("kind:parsed.pathname==='/api/pcloud-stream'?'pcloud-proxy':'provider-proxy'");
const directControls = app.indexOf("const directControls=source.mode==='video'");
assert.ok(pcloudNativeRoute >= 0 && directControls > pcloudNativeRoute, 'pCloud proxy URLs must reach the native video controls');
assert.match(app, /isPcloudSource\?3:1/, 'pCloud retains its bounded three-attempt recovery');
assert.match(worker, /url\.pathname === "\/api\/pcloud-stream"/);

// Preserve sequential pCloud host fallback; parallel races previously caused regressions.
assert.match(worker, /for\s*\(const candidate of candidates\)[\s\S]*?for\s*\(const host of candidate\.hosts\)/);
assert.doesNotMatch(worker, /Promise\.any\s*\(/);
assert.doesNotMatch(sw, /api\/pcloud-stream/);
assert.match(sw, /mi-anime-shell-v\d+/);

console.log('Memory and playback regression contracts: PASS');
