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
    /// Recently inserted media, newest first
    pub recent: Vec<Recent>,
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
        Settings { sound: true, ask_before_launch: true, quiet_mode: "hold".into(), calls_count: true, paused: false, recent: vec![] }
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
