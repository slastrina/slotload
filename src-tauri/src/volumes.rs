//! Mounted volumes: polled about once a second on every platform (none of them offers a mount
//! notification that's reliable from a plain desktop app without extra privileges), diffed
//! against the previous reading, and reported as arrivals and departures.
//!
//! Only volumes a person plugs in count: removable drives, optical discs and USB disks. The
//! system disk, other internal disks, network shares and (on macOS) disk images are left out,
//! so opening an installer .dmg doesn't play an insert animation.

use serde::Serialize;
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::time::Duration;
use sysinfo::{DiskRefreshKind, Disks};

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Volume {
    /// Where it's mounted; also its identity while it stays mounted
    pub mount: PathBuf,
    /// Volume label ("STARFALL", "ULJS-00363"), or the mount's last component
    pub name: String,
    /// "msdos", "exfat", "cd9660", "udf", "apfs", "NTFS", "vfat", ...
    pub fs: String,
    pub total: u64,
    pub free: u64,
    /// The device's own name where the platform reports it ("PSP UMD Bridge", "Ultra Fit")
    pub media_name: String,
    /// "USB", "SATA", "Disk Image", ... where reported (macOS)
    pub protocol: String,
    /// The filesystem's own ID where reported (macOS: VolumeUUID, which FAT and exFAT get from
    /// their serial number), so a drive is recognised again when it comes back
    pub uuid: String,
    /// An external disk the platform calls fixed rather than removable (a portable hard drive or
    /// SSD rather than a stick), where reported (macOS)
    pub fixed: bool,
}

impl Volume {
    /// Who this drive is across visits: its volume ID where known, else its name and size.
    pub fn device_id(&self) -> String {
        if self.uuid.is_empty() {
            format!("{}:{}", self.name, self.total)
        } else {
            self.uuid.clone()
        }
    }
}

impl Volume {
    pub fn is_optical(&self) -> bool {
        let fs = self.fs.to_lowercase();
        ["cd9660", "udf", "iso9660", "cddafs", "cdfs"].iter().any(|f| fs == *f)
    }
}

/// What changed between two readings.
#[derive(Debug, PartialEq)]
pub enum Change {
    /// Already mounted when watching started: known, so its eject animates, but not announced
    Present(Volume),
    Arrived(Volume),
    Left(Volume),
}

/// Diffs a reading against the last one, keyed by mount point.
pub fn diff(old: &BTreeMap<PathBuf, Volume>, new: &BTreeMap<PathBuf, Volume>) -> Vec<Change> {
    let mut out = Vec::new();
    for (k, v) in new {
        if !old.contains_key(k) {
            out.push(Change::Arrived(v.clone()));
        }
    }
    for (k, v) in old {
        if !new.contains_key(k) {
            out.push(Change::Left(v.clone()));
        }
    }
    out
}

/// The volumes that count, right now.
pub fn read(disks: &mut Disks) -> BTreeMap<PathBuf, Volume> {
    // Storage only: the disk-type and I/O-stat lookups go through IOKit on macOS and race with a
    // disk being pulled (sysinfo then hands IOKit a null iterator). We use neither.
    disks.refresh_specifics(true, DiskRefreshKind::nothing().with_storage());
    let mut out = BTreeMap::new();
    for d in disks.list() {
        let mount = d.mount_point().to_path_buf();
        let fs = d.file_system().to_string_lossy().to_string();
        if !candidate(&mount, &fs, d.is_removable()) {
            continue;
        }
        let name = {
            let n = d.name().to_string_lossy().to_string();
            let last = mount.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            // sysinfo reports the device node as the name on some platforms
            if n.is_empty() || n.starts_with("/dev/") { last } else if cfg!(target_os = "macos") { last } else { n }
        };
        out.insert(
            mount.clone(),
            Volume { mount, name, fs, total: d.total_space(), free: d.available_space(), media_name: String::new(), protocol: String::new(), uuid: String::new(), fixed: false },
        );
    }
    out
}

/// Whether a mounted filesystem is one a person plugged in.
fn candidate(mount: &std::path::Path, fs: &str, removable: bool) -> bool {
    let fsl = fs.to_lowercase();
    if ["autofs", "devfs", "nfs", "smbfs", "afpfs", "webdav", "tmpfs", "overlay", "squashfs", "fuse.portal"].contains(&fsl.as_str()) {
        return false;
    }
    let optical = ["cd9660", "udf", "iso9660", "cddafs", "cdfs"].contains(&fsl.as_str());
    let m = mount.to_string_lossy();
    if cfg!(target_os = "macos") {
        // Plugged-in volumes live under /Volumes; the system's own volumes don't count.
        m.starts_with("/Volumes/") && (removable || optical || ["msdos", "exfat", "hfs", "apfs", "ntfs", "ufsd_ntfs"].contains(&fsl.as_str()))
    } else if cfg!(target_os = "linux") {
        (m.starts_with("/media/") || m.starts_with("/run/media/") || m.starts_with("/mnt/")) && (removable || optical)
    } else {
        removable || optical
    }
}

/// Fills in what the platform knows about the device behind a volume, and says whether it
/// should be ignored (macOS: disk images and internal disks).
pub fn describe(v: &mut Volume) -> bool {
    #[cfg(target_os = "macos")]
    {
        let Ok(out) = std::process::Command::new("diskutil").arg("info").arg("-plist").arg(&v.mount).output() else {
            return true;
        };
        let plist = String::from_utf8_lossy(&out.stdout);
        v.protocol = plist_string(&plist, "BusProtocol").or_else(|| plist_string(&plist, "Protocol")).unwrap_or_default();
        v.media_name = plist_string(&plist, "MediaName").unwrap_or_default();
        v.uuid = plist_string(&plist, "VolumeUUID").unwrap_or_default();
        if let Some(name) = plist_string(&plist, "VolumeName").filter(|n| !n.is_empty()) {
            v.name = name;
        }
        let internal = plist_bool(&plist, "Internal").unwrap_or(false);
        let removable = plist_bool(&plist, "Removable").unwrap_or(false) || plist_bool(&plist, "RemovableMedia").unwrap_or(false);
        let image = v.protocol == "Disk Image" || plist_string(&plist, "Protocol").as_deref() == Some("Disk Image");
        v.fixed = !internal && !removable && !v.is_optical();
        !image && (!internal || removable || v.is_optical())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = v;
        true
    }
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn plist_string(plist: &str, key: &str) -> Option<String> {
    let k = format!("<key>{key}</key>");
    let rest = &plist[plist.find(&k)? + k.len()..];
    let rest = rest.trim_start();
    let body = rest.strip_prefix("<string>")?;
    Some(body[..body.find("</string>")?].to_string())
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn plist_bool(plist: &str, key: &str) -> Option<bool> {
    let k = format!("<key>{key}</key>");
    let rest = plist[plist.find(&k)? + k.len()..].trim_start();
    if rest.starts_with("<true/>") {
        Some(true)
    } else if rest.starts_with("<false/>") {
        Some(false)
    } else {
        None
    }
}

/// Watches for changes on a thread of its own. The first reading only sets the baseline, so
/// volumes already mounted when Slotload starts don't animate.
pub fn watch(changed: impl Fn(Change) + Send + 'static) {
    std::thread::spawn(move || {
        let mut disks = Disks::new_with_refreshed_list_specifics(DiskRefreshKind::nothing().with_storage());
        let mut last = read(&mut disks);
        let mut ignored: BTreeMap<PathBuf, ()> = BTreeMap::new();
        for v in last.values() {
            let mut v = v.clone();
            if describe(&mut v) {
                changed(Change::Present(v));
            } else {
                ignored.insert(v.mount.clone(), ());
            }
        }
        loop {
            std::thread::sleep(Duration::from_millis(900));
            // A disk vanishing mid-read must never stop the watcher: on a panic, start over
            // with a fresh list next time round.
            let now = match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| read(&mut disks))) {
                Ok(now) => now,
                Err(_) => {
                    disks = Disks::new();
                    continue;
                }
            };
            for c in diff(&last, &now) {
                match c {
                    Change::Arrived(mut v) => {
                        if describe(&mut v) {
                            changed(Change::Arrived(v));
                        } else {
                            ignored.insert(v.mount.clone(), ());
                        }
                    }
                    Change::Present(_) => {}
                    Change::Left(v) => {
                        if ignored.remove(&v.mount).is_none() {
                            changed(Change::Left(v));
                        }
                    }
                }
            }
            last = now;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vol(m: &str) -> Volume {
        Volume { mount: m.into(), name: m.into(), fs: "msdos".into(), total: 1, free: 0, media_name: String::new(), protocol: String::new(), uuid: String::new(), fixed: false }
    }

    #[test]
    fn diffs() {
        let a: BTreeMap<_, _> = [vol("/Volumes/A"), vol("/Volumes/B")].into_iter().map(|v| (v.mount.clone(), v)).collect();
        let b: BTreeMap<_, _> = [vol("/Volumes/B"), vol("/Volumes/C")].into_iter().map(|v| (v.mount.clone(), v)).collect();
        assert_eq!(diff(&a, &b), vec![Change::Arrived(vol("/Volumes/C")), Change::Left(vol("/Volumes/A"))]);
        assert!(diff(&a, &a).is_empty());
    }

    #[test]
    fn plist() {
        let p = "<dict><key>BusProtocol</key>\n\t<string>USB</string><key>Internal</key>\n<false/><key>MediaName</key><string>PSP UMD Bridge</string></dict>";
        assert_eq!(plist_string(p, "BusProtocol").as_deref(), Some("USB"));
        assert_eq!(plist_string(p, "MediaName").as_deref(), Some("PSP UMD Bridge"));
        assert_eq!(plist_bool(p, "Internal"), Some(false));
        assert_eq!(plist_bool(p, "Nope"), None);
    }

    #[test]
    fn optical() {
        let mut v = vol("/Volumes/CD");
        v.fs = "cd9660".into();
        assert!(v.is_optical());
    }
}
