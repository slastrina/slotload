//! "Open with": what kind of content a disc or card holds (an audio CD, a DVD or Blu-ray
//! film, a camera's photos) and the app it opens in, chosen per kind in Settings: the system's
//! own default, an app Slotload found installed, or any app the user picked.
//!
//! Opening only happens from the card's button, or straight after the insert when the user
//! turned "Open automatically" on for that kind.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// The kinds of content that can have an app, with their names in Settings.
pub const KINDS: [(&str, &str); 4] = [("audio-cd", "Audio CDs"), ("dvd-video", "DVD films"), ("bd-video", "Blu-ray films"), ("photos", "Camera cards (photos)")];

/// What's on a volume, by its files and filesystem.
pub fn content(fs: &str, root: &Path) -> Option<&'static str> {
    let has = |rel: &str| crate::packs::exists_ci(root, rel);
    let fsl = fs.to_lowercase();
    if fsl == "cddafs" || only_tracks(root) {
        Some("audio-cd")
    } else if has("VIDEO_TS") {
        Some("dvd-video")
    } else if has("BDMV") {
        Some("bd-video")
    } else if has("DCIM") {
        Some("photos")
    } else {
        None
    }
}

/// An audio CD as Windows and some Linux desktops show it: nothing but track files.
fn only_tracks(root: &Path) -> bool {
    let Ok(rd) = std::fs::read_dir(root) else { return false };
    let names: Vec<String> = rd.flatten().map(|e| e.file_name().to_string_lossy().to_lowercase()).filter(|n| !n.starts_with('.')).collect();
    !names.is_empty() && names.iter().all(|n| n.ends_with(".cda") || n.ends_with(".aiff") || n.ends_with(".aif"))
}

/// An app that can open content, for Settings' choices.
#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct App {
    pub name: String,
    pub path: String,
}

/// The system's own app for a kind of content, where there's a well-known one.
pub fn system_app(content: &str) -> Option<App> {
    if cfg!(target_os = "macos") {
        let (name, paths): (&str, &[&str]) = match content {
            "audio-cd" => ("Music", &["/System/Applications/Music.app"]),
            "dvd-video" => ("DVD Player", &["/System/Library/CoreServices/Applications/DVD Player.app", "/Applications/DVD Player.app"]),
            "photos" => ("Photos", &["/System/Applications/Photos.app"]),
            _ => return None,
        };
        return paths.iter().find(|p| Path::new(p).exists()).map(|p| App { name: name.into(), path: p.to_string() });
    }
    None
}

/// Media players and photo apps found on this computer, offered in Settings.
pub fn installed() -> Vec<App> {
    let mut out = Vec::new();
    if cfg!(target_os = "macos") {
        let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default();
        for name in ["VLC", "IINA", "Infuse 7", "Infuse", "Elmedia Player", "Movist Pro", "Swinsian", "Doppler", "Lightroom Classic", "Image Capture"] {
            for dir in [PathBuf::from("/Applications"), home.join("Applications"), PathBuf::from("/System/Applications")] {
                let p = dir.join(format!("{name}.app"));
                if p.exists() {
                    out.push(App { name: name.into(), path: p.to_string_lossy().into() });
                    break;
                }
            }
        }
        for c in ["audio-cd", "dvd-video", "photos"] {
            if let Some(a) = system_app(c) {
                if !out.contains(&a) {
                    out.push(a);
                }
            }
        }
    } else if cfg!(windows) {
        for (name, rel) in [("VLC", "VideoLAN\\VLC\\vlc.exe"), ("MPC-HC", "MPC-HC\\mpc-hc64.exe"), ("PotPlayer", "DAUM\\PotPlayer\\PotPlayerMini64.exe"), ("foobar2000", "foobar2000\\foobar2000.exe")] {
            for var in ["ProgramFiles", "ProgramFiles(x86)"] {
                if let Some(base) = std::env::var_os(var) {
                    let p = PathBuf::from(base).join(rel);
                    if p.is_file() {
                        out.push(App { name: name.into(), path: p.to_string_lossy().into() });
                        break;
                    }
                }
            }
        }
    } else {
        let dirs: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
        for (name, exe) in [("VLC", "vlc"), ("mpv", "mpv"), ("Celluloid", "celluloid"), ("Rhythmbox", "rhythmbox"), ("Shotwell", "shotwell"), ("digiKam", "digikam")] {
            if let Some(p) = dirs.iter().map(|d| d.join(exe)).find(|p| p.is_file()) {
                out.push(App { name: name.into(), path: p.to_string_lossy().into() });
            }
        }
    }
    out
}

/// A friendly name for an app path ("/Applications/VLC.app" → "VLC").
pub fn app_name(path: &str) -> String {
    let p = Path::new(path);
    p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| path.to_string())
}

/// What a disc or card opens with: `app` is a path, or empty for the system default.
pub fn label(content: &str, app: &str) -> String {
    if !app.is_empty() {
        return app_name(app);
    }
    match system_app(content) {
        Some(a) => a.name,
        None => if cfg!(target_os = "macos") { "Finder".into() } else { "the default app".into() },
    }
}

/// What to hand the app: some players want the disc as a URL.
fn target(content: &str, app: &str, mount: &Path) -> String {
    let m = mount.to_string_lossy().to_string();
    let vlc = app_name(app).eq_ignore_ascii_case("vlc");
    match content {
        "dvd-video" if vlc => format!("dvd://{m}"),
        "bd-video" if vlc => format!("bluray://{m}"),
        "audio-cd" if vlc && !cfg!(target_os = "macos") => format!("cdda://{m}"),
        _ => m,
    }
}

/// Opens a volume's content: in `app` when given, else the system's way.
pub fn open(content: &str, app: &str, mount: &Path) -> Result<(), String> {
    let mut cmd = if !app.is_empty() {
        let t = target(content, app, mount);
        if cfg!(target_os = "macos") && app.ends_with(".app") {
            let mut c = Command::new("open");
            c.arg("-a").arg(app).arg(t);
            c
        } else {
            let mut c = Command::new(app);
            c.arg(t);
            c
        }
    } else if let Some(a) = system_app(content) {
        let mut c = Command::new("open");
        c.arg("-a").arg(a.path);
        // Music and DVD Player find the disc themselves; Photos imports from the card
        if content == "photos" {
            c.arg(mount);
        }
        c
    } else if cfg!(target_os = "macos") {
        let mut c = Command::new("open");
        c.arg(mount);
        c
    } else if cfg!(windows) {
        let mut c = Command::new("explorer");
        c.arg(mount);
        c
    } else {
        let mut c = Command::new("xdg-open");
        c.arg(mount);
        c
    };
    cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn content_kinds() {
        let d = std::env::temp_dir().join(format!("slotload-content-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(d.join("VIDEO_TS")).unwrap();
        assert_eq!(content("udf", &d), Some("dvd-video"));
        std::fs::remove_dir_all(d.join("VIDEO_TS")).unwrap();
        std::fs::write(d.join("Track01.cda"), b"").unwrap();
        assert_eq!(content("cdfs", &d), Some("audio-cd"));
        assert_eq!(content("cddafs", Path::new("/nonexistent")), Some("audio-cd"));
        std::fs::write(d.join("notes.txt"), b"").unwrap();
        assert_eq!(content("cdfs", &d), None);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn vlc_gets_disc_urls() {
        assert_eq!(target("dvd-video", "/Applications/VLC.app", Path::new("/Volumes/FILM")), "dvd:///Volumes/FILM");
        assert_eq!(target("dvd-video", "/Applications/IINA.app", Path::new("/Volumes/FILM")), "/Volumes/FILM");
        assert_eq!(app_name("/Applications/VLC.app"), "VLC");
    }
}
