use serde::Serialize;
use wasm_bindgen::prelude::*;

#[derive(Serialize)]
struct Cue {
    start: f64,
    end: f64,
    text: String,
}

fn timestamp(value: &str) -> Option<f64> {
    let value = value.trim().replace(',', ".");
    let parts: Vec<&str> = value.split(':').collect();
    let seconds = match parts.as_slice() {
        [minutes, seconds] => minutes.parse::<f64>().ok()? * 60.0 + seconds.parse::<f64>().ok()?,
        [hours, minutes, seconds] => {
            hours.parse::<f64>().ok()? * 3600.0
                + minutes.parse::<f64>().ok()? * 60.0
                + seconds.parse::<f64>().ok()?
        }
        _ => return None,
    };
    if seconds.is_finite() && seconds >= 0.0 { Some(seconds) } else { None }
}

fn clean_text(input: &str) -> String {
    let mut output = String::with_capacity(input.len());
    let mut inside_tag = false;
    for ch in input.chars() {
        match ch {
            '<' => inside_tag = true,
            '>' => inside_tag = false,
            _ if !inside_tag => output.push(ch),
            _ => {}
        }
    }
    output.replace("&nbsp;", " ")
        .replace("&NBSP;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .trim()
        .to_string()
}

#[wasm_bindgen]
pub fn parse_vtt(source: &str) -> String {
    let normalized = source.trim_start_matches('\u{feff}').replace('\r', "");
    let lines: Vec<&str> = normalized.lines().collect();
    let mut cues: Vec<Cue> = Vec::new();

    for (index, line) in lines.iter().enumerate() {
        if !line.contains("-->") { continue; }
        let mut parts = line.splitn(2, "-->");
        let start_text = parts.next().unwrap_or("").split_whitespace().next().unwrap_or("");
        let end_text = parts.next().unwrap_or("").split_whitespace().next().unwrap_or("");
        let (Some(start), Some(end)) = (timestamp(start_text), timestamp(end_text)) else { continue; };
        if end <= start { continue; }

        let mut text_lines = Vec::new();
        for next in lines.iter().skip(index + 1) {
            if next.trim().is_empty() || next.contains("-->") { break; }
            text_lines.push(clean_text(next));
        }
        let text = text_lines.join("\n").trim().to_string();
        if !text.is_empty() {
            cues.push(Cue { start, end, text });
        }
    }

    cues.sort_by(|a, b| a.start.partial_cmp(&b.start).unwrap_or(std::cmp::Ordering::Equal));
    serde_json::to_string(&cues).unwrap_or_else(|_| "[]".to_string())
}

#[wasm_bindgen]
pub fn engine_version() -> String {
    "Mi Anime Rust/WASM 0.1.0".to_string()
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
