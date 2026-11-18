#!/usr/bin/env python3
"""Static integration checks for Mi Anime's cross-language boundaries."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]

def read(path: str) -> str:
    target = ROOT / path
    if not target.is_file():
        raise AssertionError(f"Missing required integration file: {path}")
    return target.read_text(encoding="utf-8")

def require(condition: bool, message: str) -> None:
    if not condition:
        raise AssertionError(message)

app = read("js/app.js")
contracts_ts = read("src/platform-contracts.ts")
contracts_js = read("js/platform-contracts.js")
kotlin = read("android/app/src/main/java/com/mianime/app/MainActivity.kt")
gradle = read("android/app/build.gradle")
rust = read("rust/src/lib.rs")
rust_loader = read("js/rust-engine.js")
wasm_js = read("wasm/mi_anime_rust.js")
wasm_bin = ROOT / "wasm/mi_anime_rust_bg.wasm"
migration = read("database/migration-v2.sql")
worker = read("cloudflare/worker.js")
ignore = read(".assetsignore")

require("readNativePlatform" in app and "buildIntegrationStatus" in app,
        "JavaScript must consume the compiled TypeScript integration contracts.")
require("export function readNativePlatform" in contracts_ts and "export function buildIntegrationStatus" in contracts_ts,
        "TypeScript must define both platform and runtime contracts.")
require("export function readNativePlatform" in contracts_js and "export function buildIntegrationStatus" in contracts_js,
        "The compiled TypeScript runtime module is missing.")
require('BRIDGE_VERSION = "1.5.0"' in kotlin and "versionName '1.5.0'" in gradle,
        "Android bridge and APK versions must match.")
for method in ("getPlatformInfo", "setKeepScreenOn", "setOrientation", "setImmersiveMode"):
    require(f"fun {method}" in kotlin, f"Kotlin bridge method missing: {method}")
require("initRustEngine" in app and "mi_anime_rust.js" in rust_loader,
        "JavaScript must initialize the Rust/WASM engine with its fallback.")
require("pub fn analyze_hls_manifest" in rust and "pub fn analyze_dash_manifest" in rust,
        "Rust must expose the heavy HLS and DASH manifest analyzers.")
require(wasm_bin.is_file() and "mi_anime_rust_bg.wasm" in wasm_js,
        "Generated Rust/WebAssembly runtime assets are missing.")
require("createClient(SUPABASE_URL,SUPABASE_KEY)" in app and "create table if not exists public.anime_episodes" in migration,
        "Supabase client and relational episode migration must remain connected.")
require("ASSETS" in worker and '"name": "netflix"' in read("wrangler.jsonc"),
        "Cloudflare Worker and static asset binding must remain configured.")
require("MiAnimeIntegrationStatus" in app and "MiAnimeDiagnostics" in app,
        "Integrated runtime diagnostics must be exposed.")
require(not re.search(r"generate_subtitles|captions_", migration + app, re.I),
        "Automatic subtitle generation must not be reintroduced.")
require("subtitle_url" in app and "/api/pcloud-subtitle" in worker,
        "External pCloud subtitle tracks must be stored on episodes and served through the Worker.")
require("/android/" in ignore and "/rust/" in ignore and "/database/" in ignore and "/src/" in ignore and "/scripts/" in ignore and "/tsconfig.json" in ignore and "/native/" in ignore and "/tools/" in ignore,
        "Native, Rust and database sources must stay excluded from public static assets.")

require("mi_anime_is_safe_media_url" in read("native/c/media_guard.c"), "C media URL guard is missing.")
require("choose_rendition" in read("native/cpp/quality_planner.cpp"), "C++ rendition planner is missing.")
require("Go deployment contract check" in read("tools/go/contractcheck/main.go"), "Go deployment checker is missing.")
require("C# release contract check" in read("tools/dotnet/MiAnime.ReleaseCheck/Program.cs"), "C# release checker is missing.")
require("css/experience.css" in read("index.html") and "js/visual-effects.js" in read("index.html") and re.search(r"mi-anime-shell-v\\d+", read("sw.js")) and "css/redesign.css" in read("index.html") and "/css/redesign.css" in read("sw.js"), "Visual system, effects engine or cache version is not wired into the app.")

print("Mi Anime cross-language integration contracts: OK")
print("JavaScript + TypeScript + Kotlin + Rust/WASM + SQL/Supabase + Python CI + HTML/CSS + Cloudflare")
