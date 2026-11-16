use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn engine_version() -> String {
    "Mi Anime Rust/WASM 0.3.0".to_string()
}

#[wasm_bindgen]
pub fn normalize_search_query(input: &str) -> String {
    input.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

fn path_without_suffix(value: &str) -> &str {
    value.split(['?', '#']).next().unwrap_or(value)
}

#[wasm_bindgen]
pub fn classify_media_url(input: &str) -> String {
    let value = input.trim().to_lowercase();
    if value.is_empty() { return "empty".into(); }
    if value.starts_with("blob:") { return "blob".into(); }
    if value.starts_with("data:") { return "data".into(); }
    if value.contains("stream.mux.com/") { return "mux-hls".into(); }
    if value.contains("youtube.com/") || value.contains("youtu.be/") { return "youtube".into(); }
    if value.contains("youtu.be/") { return "youtube".into(); }
    if value.contains("vimeo.com/") { return "vimeo".into(); }
    if value.contains("dailymotion.com/") || value.contains("dai.ly/") { return "dailymotion".into(); }
    if value.contains("drive.google.com/") { return "google-drive".into(); }
    if value.contains("mega.nz/") || value.contains("mega.co.nz/") { return "mega".into(); }
    if value.contains("dropbox.com/") || value.contains("dropboxusercontent.com/") { return "dropbox".into(); }
    if value.contains("pcloud.com/") || value.contains("pcloud.link/") { return "pcloud".into(); }
    if value.contains("res.cloudinary.com/") { return "cloudinary".into(); }
    let path = path_without_suffix(&value);
    if path.ends_with(".m3u8") { return "hls".into(); }
    if path.ends_with(".mpd") { return "dash".into(); }
    if path.ends_with(".mp4") || path.ends_with(".m4v") || path.ends_with(".mov") { return "mp4".into(); }
    if path.ends_with(".webm") { return "webm".into(); }
    if path.ends_with(".ogv") || path.ends_with(".ogg") { return "ogg".into(); }
    if value.starts_with("https://") || value.starts_with("http://") { return "web-url".into(); }
    "unknown".into()
}

fn attr_value<'a>(attrs: &'a str, key: &str) -> Option<&'a str> {
    let needle = format!("{}=", key);
    let bytes = attrs.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let start = i;
        let mut quoted = false;
        while i < bytes.len() {
            match bytes[i] {
                b'"' => quoted = !quoted,
                b',' if !quoted => break,
                _ => {}
            }
            i += 1;
        }
        let part = attrs[start..i].trim();
        if let Some(value) = part.strip_prefix(&needle) {
            return Some(value.trim().trim_matches('"'));
        }
        i += 1;
    }
    None
}

fn json_escape(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);
    for ch in value.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

#[wasm_bindgen]
pub fn analyze_hls_manifest(source: &str) -> String {
    let mut variants: Vec<(Option<u64>, Option<String>, Option<String>, Option<u32>)> = Vec::new();
    let mut segment_count: usize = 0;
    let mut total_duration: f64 = 0.0;
    let mut target_duration: Option<u64> = None;
    let mut media_sequence: Option<u64> = None;
    let mut playlist_type: Option<String> = None;
    let mut has_endlist = false;

    for raw in source.lines() {
        let line = raw.trim();
        if let Some(attrs) = line.strip_prefix("#EXT-X-STREAM-INF:") {
            let bandwidth = attr_value(attrs, "BANDWIDTH").and_then(|n| n.parse::<u64>().ok());
            let resolution = attr_value(attrs, "RESOLUTION").map(str::to_string);
            let codecs = attr_value(attrs, "CODECS").map(str::to_string);
            let frame_rate = attr_value(attrs, "FRAME-RATE").and_then(|n| n.parse::<f32>().ok())
                .filter(|n| n.is_finite()).map(|n| (n * 100.0).round() as u32);
            variants.push((bandwidth, resolution, codecs, frame_rate));
        } else if let Some(value) = line.strip_prefix("#EXTINF:") {
            let seconds = value.split(',').next().unwrap_or("").parse::<f64>().unwrap_or(0.0);
            if seconds.is_finite() && seconds > 0.0 { total_duration += seconds; }
            segment_count += 1;
        } else if let Some(value) = line.strip_prefix("#EXT-X-TARGETDURATION:") {
            target_duration = value.parse::<u64>().ok();
        } else if let Some(value) = line.strip_prefix("#EXT-X-MEDIA-SEQUENCE:") {
            media_sequence = value.parse::<u64>().ok();
        } else if let Some(value) = line.strip_prefix("#EXT-X-PLAYLIST-TYPE:") {
            playlist_type = Some(value.trim().to_string());
        } else if line == "#EXT-X-ENDLIST" {
            has_endlist = true;
        }
    }

    let variant_json = variants.iter().map(|(bandwidth, resolution, codecs, frame_rate)| {
        let bw = bandwidth.map(|n| n.to_string()).unwrap_or_else(|| "null".into());
        let res = resolution.as_ref().map(|s| format!("\"{}\"", json_escape(s))).unwrap_or_else(|| "null".into());
        let codec = codecs.as_ref().map(|s| format!("\"{}\"", json_escape(s))).unwrap_or_else(|| "null".into());
        let fps = frame_rate.map(|n| format!("{:.2}", n as f64 / 100.0)).unwrap_or_else(|| "null".into());
        format!("{{\"bandwidth\":{},\"resolution\":{},\"codecs\":{},\"frame_rate\":{}}}", bw, res, codec, fps)
    }).collect::<Vec<_>>().join(",");

    let target = target_duration.map(|n| n.to_string()).unwrap_or_else(|| "null".into());
    let sequence = media_sequence.map(|n| n.to_string()).unwrap_or_else(|| "null".into());
    let kind = playlist_type.as_ref().map(|s| format!("\"{}\"", json_escape(s))).unwrap_or_else(|| "null".into());
    format!(
        "{{\"type\":\"hls\",\"is_master\":{},\"variant_count\":{},\"segment_count\":{},\"duration_seconds\":{:.3},\"target_duration\":{},\"media_sequence\":{},\"playlist_type\":{},\"has_endlist\":{},\"variants\":[{}]}}",
        !variants.is_empty(), variants.len(), segment_count, total_duration, target, sequence, kind, has_endlist, variant_json
    )
}

#[wasm_bindgen]
pub fn inspect_media_url(input: &str) -> String {
    let kind = classify_media_url(input);
    let safe = input.trim();
    let is_http = safe.starts_with("https://") || safe.starts_with("http://");
    format!("{{\"kind\":\"{}\",\"is_http\":{},\"is_embedded\":{},\"requires_manifest\":{}}}",
        json_escape(&kind), is_http,
        ["youtube", "vimeo", "dailymotion", "google-drive", "mega"].contains(&kind.as_str()),
        ["hls", "mux-hls", "dash"].contains(&kind.as_str()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_media_urls_with_query_strings() {
        assert_eq!(classify_media_url("https://cdn.example/video.m3u8?token=abc"), "hls");
        assert_eq!(classify_media_url("https://cdn.example/video.mp4#t=10"), "mp4");
        assert_eq!(classify_media_url("https://stream.mux.com/abc.m3u8"), "mux-hls");
        assert_eq!(classify_media_url("blob:https://example.com/id"), "blob");
    }

    #[test]
    fn normalizes_search_queries() {
        assert_eq!(normalize_search_query("  ONE   Piece  "), "one piece");
    }

    #[test]
    fn parses_hls_master_attributes_with_quoted_commas() {
        let manifest = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1920x1080,CODECS=\"avc1.640028,mp4a.40.2\",FRAME-RATE=23.976\n1080/index.m3u8\n";
        let result = analyze_hls_manifest(manifest);
        assert!(result.contains("\"variant_count\":1"));
        assert!(result.contains("\"resolution\":\"1920x1080\""));
        assert!(result.contains("avc1.640028,mp4a.40.2"));
        assert!(result.contains("\"frame_rate\":23.98"));
    }

    #[test]
    fn parses_hls_media_playlist_metadata() {
        let manifest = "#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-MEDIA-SEQUENCE:42\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:5.5,\nseg1.ts\n#EXTINF:4.5,\nseg2.ts\n#EXT-X-ENDLIST\n";
        let result = analyze_hls_manifest(manifest);
        assert!(result.contains("\"segment_count\":2"));
        assert!(result.contains("\"duration_seconds\":10.000"));
        assert!(result.contains("\"target_duration\":6"));
        assert!(result.contains("\"media_sequence\":42"));
        assert!(result.contains("\"has_endlist\":true"));
    }
}
