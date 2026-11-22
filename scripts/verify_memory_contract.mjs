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

// Playback contract: the new native HTML5 engine keeps Android-compatible MP4 and avoids Video.js wrappers.
assert.match(html, /<video[^>]*preload="auto"/i);
assert.doesNotMatch(html, /<video[^>]*\bcrossorigin\s*=/i);
assert.match(app, /createNativePlayer\(\$\('player'\)\)/);
assert.doesNotMatch(app, /overrideNative|window\.videojs|state\.videojs/);
assert.match(app, /isPcloudStream\s*=\s*u=>/);
assert.match(app, /rustKind==='pcloud'.*mode:'pcloud'/);
const pcloudConversion = app.indexOf("if(source.mode==='pcloud')");
const directControls = app.indexOf('const directControls=source.mode');
assert.ok(pcloudConversion >= 0 && directControls > pcloudConversion, 'pCloud must be converted to native video before player controls are selected');

// Preserve sequential pCloud host fallback; parallel races previously caused regressions.
assert.match(worker, /for\s*\(const candidate of candidates\)[\s\S]*?for\s*\(const host of candidate\.hosts\)/);
assert.doesNotMatch(worker, /Promise\.any\s*\(/);
assert.doesNotMatch(sw, /api\/pcloud-stream/);
assert.match(sw, /mi-anime-shell-v\d+/);

console.log('Memory and playback regression contracts: PASS');
