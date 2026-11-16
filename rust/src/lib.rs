use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn engine_version() -> String {
    "Mi Anime Rust/WASM 0.2.0".to_string()
}


/// Normalize a user search query consistently across Web and Android.
#[wasm_bindgen]
pub fn normalize_search_query(input: &str) -> String {
    input.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

/// Return a stable media-source category for diagnostics and platform adapters.
#[wasm_bindgen]
pub fn classify_media_url(input: &str) -> String {
    let value = input.trim().to_lowercase();
    if value.is_empty() { return "empty".to_string(); }
    if value.contains("stream.mux.com/") { return "mux-hls".to_string(); }
    if value.contains("youtube.com/") || value.contains("youtu.be/") { return "youtube".to_string(); }
    if value.contains("drive.google.com/") { return "google-drive".to_string(); }
    if value.contains("mega.nz/") || value.contains("mega.co.nz/") { return "mega".to_string(); }
    if value.contains("dropbox.com/") { return "dropbox".to_string(); }
    if value.contains("pcloud.com/") || value.contains("pcloud.link/") { return "pcloud".to_string(); }
    if value.contains("res.cloudinary.com/") { return "cloudinary".to_string(); }
    if value.split('?').next().unwrap_or("").ends_with(".m3u8") { return "hls".to_string(); }
    if value.split('?').next().unwrap_or("").ends_with(".mpd") { return "dash".to_string(); }
    if value.split('?').next().unwrap_or("").ends_with(".mp4") { return "mp4".to_string(); }
    if value.starts_with("https://") || value.starts_with("http://") { return "web-url".to_string(); }
    "unknown".to_string()
}

#[wasm_bindgen]
pub fn analyze_hls_manifest(source: &str) -> String {
    let mut variants: Vec<(Option<u64>, Option<String>)> = Vec::new();
    let mut segment_count: usize = 0;
    let mut total_duration: f64 = 0.0;
    for raw in source.lines() {
        let line = raw.trim();
        if let Some(attrs) = line.strip_prefix("#EXT-X-STREAM-INF:") {
            let bandwidth = attrs.split(',').find_map(|p| p.trim().strip_prefix("BANDWIDTH=")).and_then(|n| n.parse::<u64>().ok());
            let resolution = attrs.split(',').find_map(|p| p.trim().strip_prefix("RESOLUTION=")).map(str::to_string);
            variants.push((bandwidth, resolution));
        } else if let Some(value) = line.strip_prefix("#EXTINF:") {
            let seconds = value.split(',').next().unwrap_or("").parse::<f64>().unwrap_or(0.0);
            if seconds.is_finite() && seconds > 0.0 { total_duration += seconds; }
            segment_count += 1;
        }
    }
    let variant_json = variants.iter().map(|(bandwidth, resolution)| {
        let bw = bandwidth.map(|n| n.to_string()).unwrap_or_else(|| "null".to_string());
        let res = resolution.as_ref().map(|s| format!("\"{}\"", s)).unwrap_or_else(|| "null".to_string());
        format!("{{\"bandwidth\":{},\"resolution\":{}}}", bw, res)
    }).collect::<Vec<_>>().join(",");
    format!("{{\"type\":\"hls\",\"is_master\":{},\"variant_count\":{},\"segment_count\":{},\"duration_seconds\":{:.3},\"variants\":[{}]}}",
        !variants.is_empty(), variants.len(), segment_count, total_duration, variant_json)
}
