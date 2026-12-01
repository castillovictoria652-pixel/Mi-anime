import assert from "node:assert/strict";
import fs from "node:fs";

const config = JSON.parse(fs.readFileSync("wrangler.jsonc", "utf8"));
const workflow = config.workflows?.find(item => item.name === "netflix-import");
assert.ok(workflow, "Netflix import Workflow binding must exist");
assert.equal(workflow.limits?.steps, 1024, "Workflow step limit must respect the account's 1024-step allowance");

const worker = fs.readFileSync("cloudflare/worker.js", "utf8");
const importRoutePosition = worker.indexOf('url.pathname === "/api/anime/import-job"');
const animeCatchAllPosition = worker.indexOf('url.pathname.startsWith("/api/anime/") || url.pathname.startsWith("/api/meta/")');
assert.ok(importRoutePosition >= 0 && animeCatchAllPosition > importRoutePosition, "Persistent POST import route must run before the GET-only anime catch-all");
assert.match(worker, /step\.do\("import-batch-"\+cursor/, "Episodes must be grouped into one durable step per batch");
assert.match(worker, /Promise\.all\(batch\.slice\(next\)\.map/, "Remaining batch writes must remain concurrent after season initialization");
assert.doesNotMatch(worker, /step\.do\("import-episode-"/, "Do not allocate one Workflow step per episode");
assert.match(worker, /while\(next<batch\.length&&!seasonReady\)/, "Initialize the season before parallel episode writes");

console.log("Workflow import capacity contract verified.");
