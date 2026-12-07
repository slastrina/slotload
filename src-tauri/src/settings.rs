//! The user's choices, kept as JSON in the app config folder.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Play the synthesised drive sounds
    pub sound: bool,
    /// Ask before running a label's launch command (a label can't turn this off)
    pub ask_before_launch: bool,
    /// While focused, in a call or presenting: "hold" (skip the animation), "mute" (play it
    /// silently) or "ignore" (play as usual)
    pub quiet_mode: String,
    /// A call or a slideshow counts as being focused
    pub calls_count: bool,
    /// Animations paused from the tray
    pub paused: bool,
    /// Start Slotload when you log in (a LaunchAgent on macOS, the Run key on Windows,
    /// an autostart entry on Linux)
    pub launch_login: bool,
    /// Recently inserted media, newest first
    pub recent: Vec<Recent>,
    /// Check GitHub for a newer release once a day
    pub update_check: bool,
    /// What the last check found (version without "v", its page) and when (ms since epoch)
    pub update_latest: String,
    pub update_url: String,
    pub update_last_check: u64,
    /// Public keys (base64) whose label signatures count as trusted, besides your own
    pub trusted_keys: Vec<TrustedKey>,
    /// Drives whose animations are hidden ("Don't show for this drive"); still listed in the tray
    pub hidden_devices: Vec<HiddenDevice>,
    /// "Open with" per kind of content ("audio-cd", "dvd-video", ...)
    pub open_with: std::collections::BTreeMap<String, OpenRule>,
    /// Show plain USB devices too (keyboards, mice, receivers, anything not recognised)
    pub usb_devices: bool,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct OpenRule {
    /// The app's path; empty for the system default
    pub app: String,
    /// Open it straight after the insert, without the card
    pub auto: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HiddenDevice {
    pub id: String,
    /// What it was called and what it is, for Settings' list
    pub name: String,
    pub kind_label: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrustedKey {
    pub name: String,
    pub key: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Recent {
    pub vol: String,
    pub kind: String,
    pub kind_label: String,
    /// Seconds since the Unix epoch
    pub at: u64,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            sound: true,
            ask_before_launch: true,
            quiet_mode: "hold".into(),
            calls_count: true,
            paused: false,
            launch_login: false,
            recent: vec![],
            update_check: true,
            update_latest: String::new(),
            update_url: String::new(),
            update_last_check: 0,
            trusted_keys: vec![],
            hidden_devices: vec![],
            open_with: Default::default(),
            usb_devices: true,
        }
    }
}

impl Settings {
    pub fn load(path: &Path) -> Settings {
        std::fs::read_to_string(path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
    }

    pub fn save(&self, path: &Path) {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let tmp: PathBuf = path.with_extension("json.tmp");
        if std::fs::write(&tmp, serde_json::to_vec_pretty(self).unwrap_or_default()).is_ok() {
            let _ = std::fs::rename(&tmp, path);
        }
    }

    pub fn note_recent(&mut self, r: Recent) {
        self.recent.retain(|x| x.vol != r.vol || x.kind != r.kind);
        self.recent.insert(0, r);
        self.recent.truncate(8);
    }
}
