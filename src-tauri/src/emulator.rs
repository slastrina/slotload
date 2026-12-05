//! Finds PPSSPP on this computer, so a PSP UMD's card can offer "Play in PPSSPP" and start it
//! straight on the disc image (UMD9660.ISO on the streamer's volume).
//!
//! Where it looks:
//! - macOS: Spotlight by bundle id (org.ppsspp.ppsspp, so PPSSPP.app and PPSSPPSDL.app both
//!   count, wherever they are), then /Applications and ~/Applications
//! - Windows: the installer's folders and PATH
//! - Linux: PATH (ppsspp, PPSSPPSDL, PPSSPPQt), then the Flatpak

use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Clone, Debug, PartialEq)]
pub struct Emulator {
    /// Shown on the button ("PPSSPP")
    pub name: String,
    /// What to run, with the ISO path appended
    pub program: PathBuf,
    pub args: Vec<String>,
}

pub fn find() -> Option<Emulator> {
    let program = find_program()?;
    let (program, args) = program;
    Some(Emulator { name: "PPSSPP".into(), program, args })
}

#[cfg(target_os = "macos")]
fn find_program() -> Option<(PathBuf, Vec<String>)> {
    let mut apps: Vec<PathBuf> = Command::new("mdfind")
        .arg("kMDItemCFBundleIdentifier == 'org.ppsspp.ppsspp'")
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).lines().map(PathBuf::from).collect())
        .unwrap_or_default();
    let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default();
    for dir in [PathBuf::from("/Applications"), home.join("Applications")] {
        for name in ["PPSSPP.app", "PPSSPPSDL.app"] {
            apps.push(dir.join(name));
        }
    }
    // The binary inside the bundle, so the disc path arrives as an argument even when PPSSPP
    // isn't running yet (`open -a` drops arguments for an app that's already open).
    apps.iter().filter(|a| a.is_dir()).find_map(|a| bundle_exec(a)).map(|p| (p, vec![]))
}

#[cfg(target_os = "macos")]
fn bundle_exec(app: &Path) -> Option<PathBuf> {
    let plist = std::fs::read_to_string(app.join("Contents/Info.plist")).ok();
    let named = plist.as_deref().and_then(|p| crate::volumes::plist_string(p, "CFBundleExecutable"));
    if let Some(n) = named {
        let p = app.join("Contents/MacOS").join(n);
        if p.is_file() {
            return Some(p);
        }
    }
    std::fs::read_dir(app.join("Contents/MacOS")).ok()?.flatten().map(|e| e.path()).find(|p| {
        p.is_file() && p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.to_ascii_lowercase().starts_with("ppsspp"))
    })
}

#[cfg(windows)]
fn find_program() -> Option<(PathBuf, Vec<String>)> {
    let mut dirs: Vec<PathBuf> = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]
        .iter()
        .filter_map(|v| std::env::var_os(v).map(PathBuf::from))
        .flat_map(|d| [d.join("PPSSPP"), d.join("Programs").join("PPSSPP")])
        .collect();
    dirs.extend(path_dirs());
    for d in dirs {
        for exe in ["PPSSPPWindows64.exe", "PPSSPPWindows.exe", "PPSSPPWindowsARM64.exe"] {
            let p = d.join(exe);
            if p.is_file() {
                return Some((p, vec![]));
            }
        }
    }
    None
}

#[cfg(all(unix, not(target_os = "macos")))]
fn find_program() -> Option<(PathBuf, Vec<String>)> {
    for d in path_dirs() {
        for exe in ["ppsspp", "PPSSPPSDL", "PPSSPPQt"] {
            let p = d.join(exe);
            if p.is_file() {
                return Some((p, vec![]));
            }
        }
    }
    let flatpak = Command::new("flatpak").args(["info", "org.ppsspp.PPSSPP"]).output().ok()?;
    flatpak.status.success().then(|| (PathBuf::from("flatpak"), vec!["run".into(), "org.ppsspp.PPSSPP".into()]))
}

#[cfg(not(target_os = "macos"))]
fn path_dirs() -> Vec<PathBuf> {
    std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default()
}

/// The disc image on a streamer volume (UMD9660.ISO, any case).
pub fn disc_image(mount: &Path) -> Option<PathBuf> {
    std::fs::read_dir(mount).ok()?.flatten().map(|e| e.path()).find(|p| {
        p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("iso"))
    })
}

pub fn play(emu: &Emulator, iso: &Path) -> Result<(), String> {
    // Its own process with no ties to Slotload's output, so it keeps running whatever Slotload does.
    use std::process::Stdio;
    Command::new(&emu.program)
        .args(&emu.args)
        .arg(iso)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_disc_image_any_case() {
        let dir = std::env::temp_dir().join(format!("slotload-emu-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("umd9660.iso"), b"").unwrap();
        assert_eq!(disc_image(&dir).unwrap().file_name().unwrap(), "umd9660.iso");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// Prints what this machine has: `cargo test emulator -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn show_installed() {
        println!("{:?}", find());
    }
}
