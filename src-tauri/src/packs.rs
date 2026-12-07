//! Device packs: custom media and drives with their own artwork, animations and sounds.
//!
//! A pack is a folder holding `pack.json` (see docs/PACKS.md). Packs load from two places:
//! the ones bundled with the app, and the user's own folder (`<app data>/packs`), which wins
//! when both have the same id. Packs are read at start and again from the tray ("Reload
//! packs"), so authors can iterate without restarting.
//!
//! Matching happens here; drawing and animating happen in the overlay, which receives each
//! pack's manifest with its asset files inlined as data URLs.

use crate::volumes::Volume;
use regex::Regex;
use serde::Serialize;
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pack {
    pub id: String,
    pub name: String,
    pub accent: String,
    #[serde(skip)]
    #[allow(dead_code)]
    pub dir: PathBuf,
    #[serde(skip)]
    rules: Rules,
    /// pack.json with every asset path replaced by a data URL, for the overlay
    pub manifest: Value,
    /// Where it came from: "bundled" | "user"
    pub source: String,
    /// The built-in drive it reuses ("usb", "sd", ...), if it's a `base` pack
    pub base: Option<String>,
    /// Higher is checked first, so a specific pack (GoPro) beats a general one (camera card)
    pub priority: i64,
}

#[derive(Clone, Debug, Default)]
struct Rules {
    volume_name: Option<Regex>,
    media_name: Option<Regex>,
    files: Vec<String>,
    fs: Vec<String>,
    min_size: Option<u64>,
    max_size: Option<u64>,
}

impl Rules {
    fn empty(&self) -> bool {
        self.volume_name.is_none() && self.media_name.is_none() && self.files.is_empty() && self.fs.is_empty() && self.min_size.is_none() && self.max_size.is_none()
    }

    /// Every rule given must hold; a pack with no rules never matches on its own (it can still
    /// be picked by name from a Slotload label).
    fn fits(&self, v: &Volume, root: &Path) -> bool {
        if self.empty() {
            return false;
        }
        if let Some(r) = &self.volume_name {
            if !r.is_match(&v.name) {
                return false;
            }
        }
        if let Some(r) = &self.media_name {
            if !r.is_match(&v.media_name) {
                return false;
            }
        }
        if !self.fs.is_empty() && !self.fs.iter().any(|f| f.eq_ignore_ascii_case(&v.fs)) {
            return false;
        }
        if self.min_size.is_some_and(|n| v.total < n) || self.max_size.is_some_and(|n| v.total > n) {
            return false;
        }
        self.files.iter().all(|f| exists_ci(root, f))
    }
}

/// Whether a relative path exists, ignoring case (FAT volumes upper-case names).
pub(crate) fn exists_ci(root: &Path, rel: &str) -> bool {
    let mut dir = root.to_path_buf();
    for part in rel.split('/').filter(|p| !p.is_empty()) {
        let Ok(rd) = fs::read_dir(&dir) else { return false };
        match rd.flatten().find(|e| e.file_name().to_string_lossy().eq_ignore_ascii_case(part)) {
            Some(e) => dir = e.path(),
            None => return false,
        }
    }
    true
}

pub fn matching<'a>(packs: &'a [Pack], v: &Volume, root: &Path) -> Option<&'a Pack> {
    packs.iter().find(|p| p.rules.fits(v, root))
}

/// Loads every pack: bundled first, then the user's, which replace bundled ones by id.
pub fn load(bundled: Option<&Path>, user: &Path) -> (Vec<Pack>, Vec<String>) {
    let mut packs: Vec<Pack> = Vec::new();
    let mut errors = Vec::new();
    for (dir, source) in bundled.into_iter().map(|d| (d.to_path_buf(), "bundled")).chain(std::iter::once((user.to_path_buf(), "user"))) {
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        let mut entries: Vec<_> = rd.flatten().filter(|e| e.path().join("pack.json").is_file()).collect();
        entries.sort_by_key(|e| e.file_name());
        for e in entries {
            match load_one(&e.path(), source) {
                Ok(p) => {
                    packs.retain(|q| q.id != p.id);
                    packs.push(p);
                }
                Err(msg) => errors.push(format!("{}: {msg}", e.path().display())),
            }
        }
    }
    packs.sort_by_key(|p| -p.priority);
    (packs, errors)
}

/// The built-in kinds; pack ids can't take these names.
pub const BUILT_IN: [&str; 23] = [
    "floppy", "cd", "dvd", "bd", "usb", "umd", "zip", "sd", "player", "reader", "phone", "hdd", "mic", "cam", "deck", "wheel", "pedals", "stick", "pad", "audio", "gadget", "keyboard", "mouse",
];

fn load_one(dir: &Path, source: &str) -> Result<Pack, String> {
    let text = fs::read_to_string(dir.join("pack.json")).map_err(|e| e.to_string())?;
    let mut man: Value = serde_json::from_str(&text).map_err(|e| format!("pack.json: {e}"))?;
    let id = man.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()).ok_or("missing \"id\"")?.to_string();
    if !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err(format!("id \"{id}\": use letters, digits, - and _"));
    }
    if BUILT_IN.contains(&id.as_str()) {
        return Err(format!("id \"{id}\" is a built-in kind"));
    }
    let name = man.get("name").and_then(Value::as_str).unwrap_or(&id).to_string();
    let accent = man.get("accent").and_then(Value::as_str).unwrap_or("#7b93ff").to_string();

    let m = man.get("match").cloned().unwrap_or(json!({}));
    let re = |k: &str| -> Result<Option<Regex>, String> {
        m.get(k).and_then(Value::as_str).map(|s| Regex::new(s).map_err(|e| format!("match.{k}: {e}"))).transpose()
    };
    let strs = |k: &str| -> Vec<String> { m.get(k).and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).map(str::to_string).collect()).unwrap_or_default() };
    let rules = Rules {
        volume_name: re("volumeName")?,
        media_name: re("mediaName")?,
        files: strs("files"),
        fs: strs("fs"),
        min_size: m.get("minSize").and_then(Value::as_u64),
        max_size: m.get("maxSize").and_then(Value::as_u64),
    };

    inline_assets(&mut man, dir);
    // An advanced pack's script travels as text; the overlay runs it in a sandboxed frame.
    if let Some(script) = man.get("script").and_then(Value::as_str).map(str::to_string) {
        let p = dir.join(&script);
        if p.starts_with(dir) {
            man["scriptSource"] = json!(fs::read_to_string(&p).map_err(|e| format!("script {script}: {e}"))?);
        }
    }
    let base = man.get("base").and_then(Value::as_str).filter(|b| BUILT_IN.contains(b)).map(str::to_string);
    let priority = man.get("priority").and_then(Value::as_i64).unwrap_or(0);
    Ok(Pack { id, name, accent, dir: dir.into(), rules, manifest: man, source: source.into(), base, priority })
}

/// Any string value naming a file inside the pack (an image or a sound) becomes a data URL.
/// Paths that try to leave the pack folder are left alone.
fn inline_assets(v: &mut Value, dir: &Path) {
    match v {
        Value::String(s) => {
            let looks_like_file = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".wav", ".ogg", ".mp3"].iter().any(|ext| s.to_lowercase().ends_with(ext));
            if looks_like_file && !s.starts_with("data:") && !s.contains("..") {
                if let Some(url) = crate::media::data_url(&dir.join(&*s)) {
                    *s = url;
                }
            }
        }
        Value::Array(a) => a.iter_mut().for_each(|x| inline_assets(x, dir)),
        Value::Object(o) => o.iter_mut().filter(|(k, _)| k.as_str() != "match").for_each(|(_, x)| inline_assets(x, dir)),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("slotload-packs-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn loads_and_matches() {
        let packs_dir = tmp("p");
        let p = packs_dir.join("cart");
        fs::create_dir_all(&p).unwrap();
        fs::write(p.join("pack.json"), r#"{"id":"cart","name":"Cartridge","match":{"volumeName":"^CART","files":["rom/game.bin"]}}"#).unwrap();
        let bad = packs_dir.join("bad");
        fs::create_dir_all(&bad).unwrap();
        fs::write(bad.join("pack.json"), r#"{"id":"usb"}"#).unwrap();

        let (packs, errors) = load(None, &packs_dir);
        assert_eq!(packs.len(), 1);
        assert_eq!(errors.len(), 1, "a built-in id is refused: {errors:?}");

        let vol_dir = tmp("v");
        fs::create_dir_all(vol_dir.join("ROM")).unwrap();
        fs::write(vol_dir.join("ROM/GAME.BIN"), b"x").unwrap();
        let v = Volume { mount: vol_dir.clone(), name: "CART_01".into(), fs: "msdos".into(), total: 1, free: 0, media_name: String::new(), protocol: String::new(), uuid: String::new(), fixed: false };
        assert_eq!(matching(&packs, &v, &vol_dir).map(|p| p.id.as_str()), Some("cart"), "case-insensitive file match");
        let other = Volume { name: "OTHER".into(), ..v.clone() };
        assert!(matching(&packs, &other, &vol_dir).is_none());
    }
}
