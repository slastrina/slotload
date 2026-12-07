//! What a mounted volume is, and what the overlay should show for it.
//!
//! In order:
//! 1. A Slotload label: `SLOTLOAD.JSON` or a `*.slotload` file at the root (written by Label
//!    Studio). It names the media kind, the label design and an optional launch command.
//! 2. A device pack whose match rules fit (see packs.rs).
//! 3. A PSP UMD shared by psp-umd-streamer: `UMD9660.ISO` plus `EXTRAS/metadata.json`.
//! 4. Otherwise by filesystem and size: an optical filesystem is a CD, a volume of 3 MB or less
//!    is a floppy, and anything else is a USB drive.
//!
//! Small images (label art, ICON0/PIC1) travel inside the event as data URLs, so the overlay
//! never needs file access.

use crate::volumes::Volume;
use base64::Engine;
use serde::Serialize;
use serde_json::{json, Value};
use std::fs;
use std::path::Path;

const MAX_IMAGE: u64 = 2 * 1024 * 1024;

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Media {
    /// "floppy" | "cd" | "usb" | "umd", or a pack id
    pub kind: String,
    /// The device pack drawing it, when one matched
    pub pack: Option<String>,
    pub mount: String,
    /// Volume label as shown ("STARFALL")
    pub vol: String,
    /// "3.5\" floppy", "CD-ROM", "USB drive", "UMD"
    pub kind_label: String,
    /// The app or title it's about ("Starfall", a game's title), may be empty
    pub app: String,
    pub accent: String,
    /// The label design, in the shape the overlay's media renderer takes:
    /// { body, labelBg, lined, items: [...] }
    pub label: Value,
    /// Launch command for this platform, or empty
    pub run: String,
    pub ask_before_launch: bool,
    /// Whether the label carries a signature (verification is not implemented yet)
    pub signed: bool,
    /// "none" | "trusted" (signed by you or a key you trust) | "unknown" (a valid signature by
    /// a key you don't know) | "invalid" (changed after signing)
    pub signature: String,
    /// Who signed it, when trusted ("you", or the name you gave their key)
    pub signer: String,
    /// The signing key, when the signature is valid (filled in by the app; not sent)
    #[serde(skip)]
    pub signer_key: Option<String>,
    /// Whether there's a Slotload label on it (so the card can offer to make one)
    pub has_manifest: bool,
    /// Filesystem ("msdos", "exfat", ...)
    pub fs: String,
    /// Who this drive is across visits (see Volume::device_id), for "Don't show for this drive"
    pub device_id: String,
    /// What's on it, where it has an "Open with" app: "audio-cd", "dvd-video", "bd-video", "photos"
    pub content: Option<String>,
    /// A file or app on the drive the label opens when it goes in (relative to the root)
    pub open_file: Option<String>,
    /// The app it opens in ("Music", "VLC"), and whether straight after the insert (set by the app)
    pub open_with: Option<String>,
    pub auto_open: bool,
    /// The volume as the system reported it, to read it again after Label Studio writes
    #[serde(skip)]
    pub volume: Option<Volume>,
    pub insert_sound: bool,
    /// "Label and launch manifest found", ...
    pub caption: String,
    /// A few entries at the root, for the files card: [name, size]
    pub files: Vec<(String, u64)>,
    /// PSP UMD details, when it's one
    pub umd: Option<Value>,
    pub size: u64,
    /// An emulator that can play it (PPSSPP for a UMD), when one is installed
    pub emulator: Option<String>,
    /// The built-in drive a `base` pack plays in
    #[serde(skip_serializing_if = "Option::is_none")]
    pub look: Option<String>,
}

pub fn classify(v: &Volume, packs: &[crate::packs::Pack]) -> Media {
    let root = v.mount.as_path();
    let mut m = Media {
        kind: base_kind(v),
        pack: None,
        mount: v.mount.to_string_lossy().to_string(),
        vol: v.name.clone(),
        kind_label: String::new(),
        app: String::new(),
        accent: "#9aa0aa".into(),
        label: json!({}),
        run: String::new(),
        ask_before_launch: true,
        signed: false,
        signature: "none".into(),
        signer: String::new(),
        signer_key: None,
        has_manifest: false,
        fs: v.fs.clone(),
        device_id: v.device_id(),
        content: crate::openwith::content(&v.fs, Path::new(&v.mount)).map(str::to_string),
        open_file: None,
        open_with: None,
        auto_open: false,
        volume: Some(v.clone()),
        insert_sound: true,
        caption: String::new(),
        files: list_root(root, 6),
        umd: None,
        size: v.total,
        emulator: None,
        look: None,
    };

    let manifest = read_manifest(root);
    if let Some(pack) = crate::packs::matching(packs, v, root) {
        m.kind = pack.id.clone();
        m.pack = Some(pack.id.clone());
        m.kind_label = pack.name.clone();
        m.accent = pack.accent.clone();
        if let Some(c) = pack.manifest.get("caption").and_then(Value::as_str) {
            m.caption = c.into();
        }
        // A pack's label template: "{vol}" becomes the volume name, and a text item with
        // "fitWidth" shrinks to fit that many pixels.
        if let Some(label) = pack.manifest.get("label").filter(|l| l.get("items").is_some()) {
            let mut l = label.clone();
            fill_template(&mut l, &m.vol);
            m.label = l;
        }
        m.look = pack.base.clone();
    } else if manifest.is_none() {
        if let Some(umd) = read_umd(root) {
            apply_umd(&mut m, umd);
        }
    }

    if let Some(man) = manifest {
        apply_manifest(&mut m, &man, root);
    }

    if m.kind_label.is_empty() {
        m.kind_label = kind_label(&m.kind).into();
    }
    if m.label.get("items").is_none() {
        m.label = default_label(&m);
    }
    if m.caption.is_empty() {
        m.caption = match m.content.as_deref() {
            Some("audio-cd") => "Audio CD".into(),
            Some("dvd-video") => "Film (VIDEO_TS)".into(),
            Some("bd-video") => "Film (BDMV)".into(),
            _ => String::new(),
        };
    }
    if m.caption.is_empty() {
        m.caption = if m.kind == "umd" {
            "Disc metadata found, mounts as USB storage".into()
        } else if !m.run.is_empty() {
            "Label and launch manifest found".into()
        } else if m.label.get("custom").and_then(Value::as_bool).unwrap_or(false) {
            "Label found, no launch manifest".into()
        } else {
            "No label on this one".into()
        };
    }
    m
}

const MB: u64 = 1024 * 1024;
const GB: u64 = 1024 * MB;

/// The drive a volume plays in, from what the system says about it.
pub fn base_kind(v: &Volume) -> String {
    let media = v.media_name.to_lowercase();
    let portable_name = regex::Regex::new(r"(?i)\b(ssd|hdd|portable|passport|expansion|elements|backup|t5|t7|t9|shield|rugged|external)\b").unwrap();
    let sd_name = regex::Regex::new(r"(?i)(^|[^a-z])(sd|sdhc|sdxc|micro ?sd|mmc|card reader|sd/mmc)([^a-z]|$)").unwrap();
    if v.is_optical() {
        // A CD holds at most ~900 MB and a DVD 8.5 GB; anything bigger is a Blu-ray
        if v.total > 9 * GB {
            "bd"
        } else if v.total > 900 * MB {
            "dvd"
        } else {
            "cd"
        }
    } else if v.total > 0 && v.total <= 3 * MB {
        "floppy"
    } else if media.contains("zip") || (v.total > 90 * MB && v.total <= 100 * MB) || (v.total > 225 * MB && v.total <= 240 * MB && media.contains("iomega")) {
        // Iomega Zip 100 (96 MB) and Zip 250 (239 MB)
        "zip"
    } else if v.protocol == "Secure Digital" || sd_name.is_match(&v.media_name) {
        "sd"
    } else if v.total > 32 * GB && (v.fixed || (v.total > 200 * GB && portable_name.is_match(&v.media_name))) {
        // A portable hard drive or SSD: the platform calls it fixed, or it's big and named like one
        "hdd"
    } else {
        "usb"
    }
    .into()
}

pub fn kind_label(kind: &str) -> &'static str {
    match kind {
        "floppy" => "3.5\" floppy",
        "cd" => "CD-ROM",
        "dvd" => "DVD",
        "bd" => "Blu-ray disc",
        "umd" => "UMD",
        "zip" => "Zip disk",
        "sd" => "SD card",
        "player" => "Music player",
        "reader" => "E-reader",
        "phone" => "Phone",
        "hdd" => "Portable drive",
        "mic" => "Microphone",
        "cam" => "Webcam",
        "deck" => "Stream controller",
        "wheel" => "Racing wheel",
        "pedals" => "Pedals",
        "stick" => "Flight stick",
        "pad" => "Controller",
        "audio" => "Audio device",
        "gadget" => "USB device",
        "keyboard" => "Keyboard",
        "mouse" => "Mouse",
        _ => "USB drive",
    }
}

fn accent_for(kind: &str) -> &'static str {
    match kind {
        "floppy" => "#7b93ff",
        "cd" => "#ff5fa2",
        "dvd" => "#c58cff",
        "bd" => "#4fa3ff",
        "umd" => "#ffd166",
        "zip" => "#5ad1c4",
        "sd" => "#7fe3ff",
        "player" => "#d6d9df",
        "reader" => "#ffb547",
        "phone" => "#9fb0ff",
        "hdd" => "#8fb4ff",
        "mic" => "#ff8a65",
        "cam" => "#5ad1c4",
        "deck" => "#7b93ff",
        "wheel" => "#ff5f6d",
        "pedals" => "#ff9f43",
        "stick" => "#c58cff",
        "pad" => "#7fe3ff",
        "audio" => "#ffd166",
        "gadget" => "#a8b3c7",
        "keyboard" => "#9fb0ff",
        "mouse" => "#5ad1c4",
        _ => "#ffb547",
    }
}

pub(crate) fn fill_template(v: &mut Value, vol: &str) {
    match v {
        Value::String(s) if s.contains("{vol}") => *s = s.replace("{vol}", vol),
        Value::Array(a) => a.iter_mut().for_each(|x| fill_template(x, vol)),
        Value::Object(o) => {
            o.values_mut().for_each(|x| fill_template(x, vol));
            if let (Some(w), Some(text)) = (o.get("fitWidth").and_then(Value::as_f64), o.get("text").and_then(Value::as_str)) {
                let max = o.get("size").and_then(Value::as_f64).unwrap_or(16.0);
                let size = fit_size(text, w, max, 7.0);
                o.insert("size".into(), json!(size));
            }
        }
        _ => {}
    }
}

// ---------------------------------------------------------------- manifest

/// SLOTLOAD.JSON, else the first *.slotload at the root.
fn read_manifest(root: &Path) -> Option<Value> {
    let entries: Vec<_> = fs::read_dir(root).ok()?.flatten().collect();
    let pick = entries
        .iter()
        .find(|e| e.file_name().to_string_lossy().eq_ignore_ascii_case("SLOTLOAD.JSON"))
        .or_else(|| entries.iter().find(|e| e.file_name().to_string_lossy().to_lowercase().ends_with(".slotload")))?;
    let text = fs::read_to_string(pick.path()).ok()?;
    let v: Value = serde_json::from_str(&text).ok()?;
    (v.get("slotload").is_some()).then_some(v)
}

fn apply_manifest(m: &mut Media, man: &Value, root: &Path) {
    if let Some(kind) = man.get("media").and_then(Value::as_str) {
        if crate::packs::BUILT_IN.contains(&kind) && m.pack.is_none() {
            m.kind = kind.into();
        }
    }
    if let Some(vol) = man.get("volume").and_then(Value::as_str).filter(|s| !s.is_empty()) {
        m.vol = vol.into();
    }
    if let Some(app) = man.get("app").and_then(Value::as_str) {
        m.app = app.into();
    }
    if let Some(a) = man.get("accent").and_then(Value::as_str) {
        m.accent = a.into();
    }
    m.ask_before_launch = man.get("askBeforeLaunch").and_then(Value::as_bool).unwrap_or(true);
    m.insert_sound = man.get("insertSound").and_then(Value::as_bool).unwrap_or(true);
    m.has_manifest = true;
    // Whether the key is one we trust is the app's call (it knows your key and trusted list)
    match crate::signing::check(man) {
        crate::signing::Check::None => m.signature = "none".into(),
        crate::signing::Check::Invalid => m.signature = "invalid".into(),
        crate::signing::Check::Valid(k) => {
            m.signature = "unknown".into();
            m.signer_key = Some(k);
        }
    }

    // "Open a file or app on the drive": a path inside the drive, never outside it
    if let Some(p) = man.get("open").and_then(Value::as_str).map(|p| p.trim().trim_start_matches(['/', '\\']).replace('\\', "/")) {
        if !p.is_empty() && !p.split('/').any(|c| c == "..") && root.join(&p).exists() {
            if m.app.is_empty() {
                m.app = Path::new(&p).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            }
            m.open_file = Some(p);
        }
    }
    if let Some(launch) = man.get("launch").filter(|l| l.is_object()) {
        let os = if cfg!(target_os = "macos") { "macos" } else if cfg!(windows) { "windows" } else { "linux" };
        m.run = launch.get(os).or_else(|| launch.get("default")).and_then(Value::as_str).unwrap_or("").to_string();
        if m.app.is_empty() && !m.run.is_empty() {
            m.app = m.vol.chars().next().map(|c| c.to_uppercase().collect::<String>() + &m.vol[c.len_utf8()..].to_lowercase()).unwrap_or_default();
        }
    }

    // The label design: inline, or in the file it names.
    let label = man.get("label").cloned().unwrap_or(Value::Null);
    let mut design = if label.get("items").is_some() {
        label.clone()
    } else if let Some(file) = label.get("file").and_then(Value::as_str) {
        fs::read_to_string(root.join(file)).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()).unwrap_or(Value::Null)
    } else {
        Value::Null
    };
    if design.is_object() {
        if let Some(paper) = label.get("paper").and_then(Value::as_str) {
            design.as_object_mut().unwrap().entry("labelBg").or_insert(json!(paper));
        }
        inline_images(&mut design, root);
        design.as_object_mut().unwrap().insert("custom".into(), json!(true));
        m.label = design;
    } else if let Some(preview) = label.get("preview").and_then(Value::as_str) {
        if let Some(url) = data_url(&root.join(preview)) {
            m.label = json!({ "custom": true, "items": [ { "id": "p", "type": "image", "src": url, "x": 0, "y": 0, "w": 100 } ] });
        }
    }
}

/// Image items that point at files on the volume become data URLs.
fn inline_images(design: &mut Value, root: &Path) {
    let Some(items) = design.get_mut("items").and_then(Value::as_array_mut) else { return };
    for it in items {
        if it.get("type").and_then(Value::as_str) == Some("image") {
            if let Some(src) = it.get("src").and_then(Value::as_str).map(str::to_string) {
                if !src.starts_with("data:") {
                    match data_url(&root.join(&src)) {
                        Some(url) => it["src"] = json!(url),
                        None => it["src"] = json!(""),
                    }
                }
            }
        }
    }
}

// --------------------------------------------------------------------- UMD

/// psp-umd-streamer's metadata (schema psp-umd-streamer/metadata, or psp-umd-dumper/metadata
/// from v0.6), with ICON0 and PIC1 as data URLs.
fn read_umd(root: &Path) -> Option<Value> {
    let meta_path = root.join("EXTRAS").join("metadata.json");
    let mut meta: Value = serde_json::from_str(&fs::read_to_string(&meta_path).ok()?).ok()?;
    let schema = meta.get("schema").and_then(Value::as_str).unwrap_or("");
    if !schema.ends_with("/metadata") || meta.get("media").and_then(Value::as_str) != Some("umd") {
        return None;
    }
    for (role, key) in [("icon", "iconUrl"), ("background", "backgroundUrl")] {
        if let Some(p) = meta.pointer(&format!("/assets/{role}")).and_then(Value::as_str) {
            if let Some(url) = data_url(&root.join(p)) {
                meta[key] = json!(url);
            }
        }
    }
    Some(meta)
}

fn apply_umd(m: &mut Media, meta: Value) {
    m.kind = "umd".into();
    let title = meta.get("title").and_then(Value::as_str).unwrap_or("").to_string();
    let code = meta.get("product_code").and_then(Value::as_str).unwrap_or("").to_string();
    m.app = if title.is_empty() { code.clone() } else { title.clone() };
    if !code.is_empty() {
        m.vol = code.clone();
    }
    m.accent = "#ffd166".into();
    let sfo = meta.get("param_sfo").cloned().unwrap_or(json!({}));
    let s = |k: &str| sfo.get(k).map(|v| v.as_str().map(str::to_string).unwrap_or_else(|| v.to_string())).unwrap_or_default();
    let bytes = meta.pointer("/disc/size_bytes").and_then(Value::as_u64).unwrap_or(0);
    let files: Vec<String> = meta
        .get("files")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(|f| f.get("path").and_then(Value::as_str)).map(|p| p.rsplit('/').next().unwrap_or(p).to_string()).collect())
        .unwrap_or_default();
    let category = match meta.get("umd_type").and_then(Value::as_str) {
        Some("video") => "UMD VIDEO",
        Some("audio") => "UMD AUDIO",
        _ => "UMD GAME",
    };
    m.umd = Some(json!({
        "title": title,
        "discId": code,
        "region": meta.get("region").and_then(Value::as_str).unwrap_or("Unknown"),
        "size": human(bytes),
        "discVersion": s("DISC_VERSION"),
        "firmware": if s("PSP_SYSTEM_VER").is_empty() { String::new() } else { format!("{} or later", s("PSP_SYSTEM_VER")) },
        "parental": if s("PARENTAL_LEVEL").is_empty() { String::new() } else { format!("Level {}", s("PARENTAL_LEVEL")) },
        "category": category,
        "files": files,
        "iconUrl": meta.get("iconUrl"),
        "backgroundUrl": meta.get("backgroundUrl"),
    }));
    // The disc's own icon on the label, with the title under it.
    let mut items = vec![];
    if let Some(icon) = meta.get("iconUrl").and_then(Value::as_str) {
        items.push(json!({ "id": "icon", "type": "image", "src": icon, "x": 18, "y": 16, "w": 64 }));
    }
    items.push(json!({ "id": "t1", "type": "text", "text": if title.is_empty() { code.clone() } else { title.clone() }, "font": "grotesk", "weight": 700, "size": 15, "color": "#e8f4ff", "x": 8, "y": 70, "w": 84, "align": "center" }));
    items.push(json!({ "id": "t2", "type": "text", "text": format!("UMD · {}", if category == "UMD GAME" { "GAME" } else { &category[4..] }), "font": "mono", "size": 8, "color": "#9fd0ff", "x": 8, "y": 82, "w": 84, "align": "center", "ls": "0.14em" }));
    m.label = json!({ "body": "#e6e7ea", "labelBg": "#0d1b2a", "lined": false, "items": items, "custom": true });
}

// ------------------------------------------------------------------ helpers

/// Stick colours for unlabelled USB drives, picked by name so a drive keeps its colour and
/// several in the hub look different.
const STICKS: [&str; 6] = ["#3a6df0", "#f06a2a", "#2fbf71", "#7c4dff", "#1f2329", "#e8b31e"];

fn name_hash(s: &str) -> usize {
    s.bytes().fold(5381usize, |h, b| h.wrapping_mul(33) ^ b as usize)
}

/// Font size that fits `text` across a label `width_px` wide (roughly 0.62em per glyph for
/// Space Grotesk bold capitals), between `min` and `max`.
fn fit_size(text: &str, width_px: f64, max: f64, min: f64) -> f64 {
    let n = text.chars().count().max(1) as f64;
    (width_px / (n * 0.62)).clamp(min, max).floor()
}

fn default_label(m: &Media) -> Value {
    // A `base` pack without its own label looks like its drive's media
    let k = m.look.as_deref().unwrap_or(&m.kind);
    let stick = STICKS[name_hash(&m.vol) % STICKS.len()];
    let (body, bg, color) = match k {
        "floppy" => ("#2b2c30", "#f1efe8", "#2b2b2b"),
        "cd" | "dvd" | "bd" => ("#c9ced4", "#f4f5f7", "#1b1c1f"),
        "umd" => ("#e6e7ea", "#0d1b2a", "#e8f4ff"),
        "zip" => ("#2a3550", "#f4f1e8", "#1f2a44"),
        "sd" => ("#1d1f24", "#2f6fed", "#ffffff"),
        "player" => ("#e8e8e4", "#dfe6ee", "#16181c"),
        "reader" => ("#2b2c30", "#e9e6dc", "#2b2b2b"),
        "phone" => ("#1d1f24", "#2a3b6b", "#ffffff"),
        "hdd" => ("#2a2d33", "#3a3f48", "#e8eaee"),
        "mic" | "cam" | "deck" | "wheel" | "pedals" | "stick" | "pad" | "audio" | "gadget" | "keyboard" | "mouse" => ("#24262b", "#16181c", "#e8eaee"),
        _ => (stick, "#ffffff", "#16181c"),
    };
    let font = if k == "floppy" || k == "zip" { "marker" } else { "grotesk" };
    // Where the name goes, and how wide the label is there (px), so long names shrink to fit
    let (x, y, w, align, width, max) = match k {
        "floppy" => (8, 24, 84, "left", 150.0, 20.0),
        "zip" => (8, 22, 84, "left", 150.0, 20.0),
        "usb" => (4, 40, 92, "center", 84.0, 15.0),
        "sd" => (6, 30, 88, "center", 88.0, 15.0),
        "player" => (5, 38, 90, "center", 108.0, 15.0),
        "reader" => (8, 40, 84, "center", 110.0, 18.0),
        "phone" => (6, 30, 88, "center", 112.0, 16.0),
        "hdd" => (6, 34, 88, "center", 120.0, 16.0),
        "mic" | "cam" | "deck" | "wheel" | "pedals" | "stick" | "pad" | "audio" | "gadget" | "keyboard" | "mouse" => (4, 22, 92, "center", 120.0, 14.0),
        _ => (10, 66, 80, "center", 190.0, 20.0),
    };
    let size = fit_size(&m.vol, width, max, 8.0);
    json!({
        "body": body, "labelBg": bg, "lined": k == "floppy",
        "items": [ { "id": "t1", "type": "text", "text": m.vol, "font": font, "weight": 700, "size": size, "color": color, "x": x, "y": y, "w": w, "align": align, "rot": if k == "floppy" || k == "zip" { -3 } else { 0 } } ]
    })
}

fn list_root(root: &Path, n: usize) -> Vec<(String, u64)> {
    let Ok(rd) = fs::read_dir(root) else { return vec![] };
    let mut v: Vec<(String, u64)> = rd
        .flatten()
        .filter(|e| !e.file_name().to_string_lossy().starts_with('.'))
        .map(|e| (e.file_name().to_string_lossy().to_string(), e.metadata().map(|m| if m.is_dir() { u64::MAX } else { m.len() }).unwrap_or(0)))
        .collect();
    v.sort_by(|a, b| a.0.to_lowercase().cmp(&b.0.to_lowercase()));
    v.truncate(n);
    v
}

pub fn data_url(p: &Path) -> Option<String> {
    let meta = fs::metadata(p).ok()?;
    if !meta.is_file() || meta.len() > MAX_IMAGE {
        return None;
    }
    let mime = match p.extension()?.to_string_lossy().to_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "mp3" => "audio/mpeg",
        _ => return None,
    };
    let bytes = fs::read(p).ok()?;
    Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

pub fn human(bytes: u64) -> String {
    let b = bytes as f64;
    if b >= 1e9 {
        format!("{:.2} GB", b / 1e9)
    } else if b >= 1e6 {
        format!("{:.1} MB", b / 1e6)
    } else if b >= 1e3 {
        format!("{:.0} KB", b / 1e3)
    } else {
        format!("{bytes} B")
    }
}

/// Fills in the accent from the kind when nothing set one.
/// A phone or tablet on USB: no drive, so no files, label or launch; just its name.
/// A USB device that doesn't mount (see usbdev.rs): a phone, a microphone, a racing wheel, ...
pub fn device(kind: &str, label: &str, name: &str, id: &str) -> Media {
    let mut m = Media {
        kind: kind.into(),
        mount: format!("usb:{id}"),
        vol: name.to_string(),
        kind_label: label.into(),
        accent: accent_for(kind).into(),
        caption: "Connected over USB".into(),
        device_id: format!("usb:{id}"),
        insert_sound: true,
        ask_before_launch: true,
        signature: "none".into(),
        ..Default::default()
    };
    m.label = default_label(&m);
    m
}

pub fn finish(mut m: Media) -> Media {
    if m.accent == "#9aa0aa" && m.pack.is_none() {
        m.accent = accent_for(&m.kind).into();
    }
    m
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn tmpdir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("slotload-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn vol(mount: &Path, fs_: &str, total: u64) -> Volume {
        Volume { mount: mount.into(), name: "TEST".into(), fs: fs_.into(), total, free: 0, media_name: String::new(), protocol: String::new(), uuid: String::new(), fixed: false }
    }

    #[test]
    fn kinds_by_fs_and_size() {
        let d = tmpdir("kinds");
        assert_eq!(classify(&vol(&d, "cd9660", 700_000_000), &[]).kind, "cd");
        assert_eq!(classify(&vol(&d, "msdos", 1_474_560), &[]).kind, "floppy");
        assert_eq!(classify(&vol(&d, "exfat", 32_000_000_000), &[]).kind, "usb");
    }

    #[test]
    fn bundled_packs_recognise_drives() {
        let bundled = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../packs");
        let (packs, errors) = crate::packs::load(Some(&bundled), Path::new("/nonexistent"));
        assert!(errors.is_empty(), "{errors:?}");
        let d = tmpdir("gopro");
        fs::create_dir_all(d.join("DCIM/100GOPRO")).unwrap();
        let mut v = vol(&d, "exfat", 64 * GB);
        v.name = "GOPRO_HERO11_CARD".into();
        let m = finish(classify(&v, &packs));
        assert_eq!(m.pack.as_deref(), Some("gopro"), "the specific pack wins over camera-card");
        assert_eq!(m.label["items"][1]["text"], "GOPRO_HERO11_CARD");
        assert!(m.label["items"][1]["size"].as_f64().unwrap() < 13.0, "long name shrinks");
        let c = tmpdir("camera");
        fs::create_dir_all(c.join("dcim")).unwrap();
        assert_eq!(finish(classify(&vol(&c, "exfat", 64 * GB), &packs)).pack.as_deref(), Some("camera-card"));
        let u = tmpdir("uf2");
        fs::write(u.join("INFO_UF2.TXT"), "UF2 Bootloader").unwrap();
        assert_eq!(finish(classify(&vol(&u, "msdos", 128 * MB), &packs)).pack.as_deref(), Some("uf2-board"));
        for d in [d, c, u] {
            let _ = fs::remove_dir_all(d);
        }
    }

    #[test]
    fn new_kinds() {
        let mut v = vol(Path::new("/x"), "udf", 4 * GB);
        assert_eq!(base_kind(&v), "dvd");
        v.total = 23 * GB;
        assert_eq!(base_kind(&v), "bd");
        v.total = 650 * MB;
        assert_eq!(base_kind(&v), "cd");
        let mut z = vol(Path::new("/x"), "msdos", 96 * MB);
        assert_eq!(base_kind(&z), "zip");
        z.total = 32 * GB;
        z.media_name = "APPLE SD Card Reader Media".into();
        assert_eq!(base_kind(&z), "sd");
        z.media_name = "SanDisk Cruzer Media".into();
        assert_eq!(base_kind(&z), "usb");
        z.media_name = "Generic- SD/MMC Media".into();
        assert_eq!(base_kind(&z), "sd");
        z.media_name = String::new();
        z.protocol = "Secure Digital".into();
        assert_eq!(base_kind(&z), "sd");
    }

    #[test]
    fn long_names_shrink_to_fit() {
        assert_eq!(fit_size("USB", 84.0, 15.0, 8.0), 15.0);
        assert!(fit_size("SAMSUNG_T7", 84.0, 15.0, 8.0) < 15.0);
        assert_eq!(fit_size("A_VERY_LONG_VOLUME_NAME_INDEED", 84.0, 15.0, 8.0), 8.0);
    }

    #[test]
    fn manifest_with_launch_and_label() {
        let d = tmpdir("manifest");
        fs::write(
            d.join("starfall.slotload"),
            r##"{"slotload":1,"media":"floppy","volume":"STARFALL","label":{"items":[{"id":"t","type":"text","text":"STARFALL"}],"paper":"#fbf8ef"},
                "launch":{"default":"./starfall","macos":"open Starfall.app"},"askBeforeLaunch":true}"##,
        )
        .unwrap();
        let m = finish(classify(&vol(&d, "exfat", 32_000_000_000), &[]));
        assert_eq!(m.kind, "floppy", "the manifest names the media");
        assert_eq!(m.vol, "STARFALL");
        assert!(!m.run.is_empty());
        assert_eq!(m.label["labelBg"], "#fbf8ef");
        assert_eq!(m.caption, "Label and launch manifest found");
    }

    #[test]
    fn psp_umd_streamer_volume() {
        let d = tmpdir("umd");
        fs::create_dir_all(d.join("EXTRAS")).unwrap();
        fs::write(
            d.join("EXTRAS/metadata.json"),
            r#"{"schema":"psp-umd-streamer/metadata","version":1,"media":"umd","umd_type":"game","volume":"DEMO-00001",
                "product_code":"DEMO-00001","title":"Demo Disc","region":"North America","assets":{},
                "disc":{"size_bytes":943718400},"param_sfo":{"DISC_VERSION":"1.00","PSP_SYSTEM_VER":"6.60","PARENTAL_LEVEL":1},
                "files":[{"path":"UMD9660.ISO","size":1},{"path":"EXTRAS/PARAM.SFO","size":2}]}"#,
        )
        .unwrap();
        let m = classify(&vol(&d, "msdos", 2_000_000_000), &[]);
        assert_eq!(m.kind, "umd");
        assert_eq!(m.app, "Demo Disc");
        let u = m.umd.unwrap();
        assert_eq!(u["discId"], "DEMO-00001");
        assert_eq!(u["firmware"], "6.60 or later");
        assert_eq!(u["parental"], "Level 1");
        assert_eq!(u["files"][1], "PARAM.SFO");
    }
}
