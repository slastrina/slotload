//! Phones and tablets: devices that plug in over USB but never mount as a drive (an iPhone, an
//! Android phone in its normal mode). The volume watcher can't see them, so this watches the
//! USB bus itself and reports phones arriving and leaving.
//!
//! - macOS: `ioreg -p IOUSB -l -w0`, read every 2 s
//! - Linux: /sys/bus/usb/devices/*/{idVendor,product,serial}
//! - Windows: not yet (phones there show up only if they mount as a drive)

use std::collections::BTreeMap;
use std::time::Duration;

#[derive(Clone, Debug, PartialEq)]
pub struct Device {
    /// Stable while it's plugged in: its serial number, else where it's plugged in
    pub id: String,
    /// The device's own name ("iPhone", "Pixel 8")
    pub name: String,
    pub vendor: u32,
}

#[derive(Debug, PartialEq)]
pub enum Change {
    /// Already plugged in when watching started
    Present(Device),
    Arrived(Device),
    Left(Device),
}

/// Whether a USB device is a phone or tablet worth animating.
pub fn is_phone(d: &Device) -> bool {
    let n = d.name.to_lowercase();
    match d.vendor {
        // Apple: phones and tablets (not keyboards, hubs or displays)
        0x05ac => n.contains("iphone") || n.contains("ipad"),
        // Google, Samsung, OnePlus, Xiaomi, Motorola, Sony, HTC, LG, Huawei, Nothing
        0x18d1 | 0x04e8 | 0x2a70 | 0x2717 | 0x22b8 | 0x0fce | 0x0bb4 | 0x1004 | 0x12d1 | 0x2970 => {
            !n.contains("keyboard") && !n.contains("mouse") && !n.contains("hub")
        }
        _ => n.contains("android") || n.contains("phone"),
    }
}

/// Reads `ioreg -p IOUSB -l -w0`: each `+-o Name@location <class IOUSBHostDevice ...>` block
/// with its "USB Product Name", "idVendor", "USB Serial Number" and "locationID".
pub fn parse_ioreg(text: &str) -> Vec<Device> {
    let mut out = Vec::new();
    let mut cur: Option<(String, u32, String, String)> = None;
    let flush = |cur: &mut Option<(String, u32, String, String)>, out: &mut Vec<Device>| {
        if let Some((name, vendor, serial, loc)) = cur.take() {
            if !name.is_empty() {
                let id = if serial.is_empty() { format!("loc:{loc}") } else { serial };
                out.push(Device { id, name, vendor });
            }
        }
    };
    for line in text.lines() {
        if let Some(i) = line.find("+-o ") {
            flush(&mut cur, &mut out);
            let rest = &line[i + 4..];
            if rest.contains("<class IOUSBHostDevice") || rest.contains("<class IOUSBDevice") {
                let name = rest.split('@').next().unwrap_or("").trim().to_string();
                cur = Some((name, 0, String::new(), String::new()));
            }
            continue;
        }
        let Some(c) = cur.as_mut() else { continue };
        let Some((k, v)) = line.split_once(" = ") else { continue };
        let k = k.trim().trim_start_matches('|').trim().trim_matches('"');
        let v = v.trim().trim_matches('"');
        match k {
            "USB Product Name" | "kUSBProductString" => c.0 = v.to_string(),
            "idVendor" => c.1 = v.parse().unwrap_or(0),
            "USB Serial Number" | "kUSBSerialNumberString" => c.2 = v.to_string(),
            "locationID" => c.3 = v.to_string(),
            _ => {}
        }
    }
    flush(&mut cur, &mut out);
    out
}

fn read() -> Vec<Device> {
    #[cfg(target_os = "macos")]
    {
        let Ok(out) = std::process::Command::new("ioreg").args(["-p", "IOUSB", "-l", "-w0"]).output() else { return vec![] };
        parse_ioreg(&String::from_utf8_lossy(&out.stdout))
    }
    #[cfg(target_os = "linux")]
    {
        let mut v = Vec::new();
        let Ok(rd) = std::fs::read_dir("/sys/bus/usb/devices") else { return v };
        for e in rd.flatten() {
            let p = e.path();
            let get = |f: &str| std::fs::read_to_string(p.join(f)).map(|s| s.trim().to_string()).unwrap_or_default();
            let (name, vendor) = (get("product"), u32::from_str_radix(&get("idVendor"), 16).unwrap_or(0));
            if name.is_empty() || vendor == 0 {
                continue;
            }
            let serial = get("serial");
            let id = if serial.is_empty() { format!("loc:{}", e.file_name().to_string_lossy()) } else { serial };
            v.push(Device { id, name, vendor });
        }
        v
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        vec![]
    }
}

/// Watches for phones; the first reading is reported as Present (no animation).
pub fn watch(changed: impl Fn(Change) + Send + 'static) {
    std::thread::spawn(move || {
        let phones = || -> BTreeMap<String, Device> { read().into_iter().filter(is_phone).map(|d| (d.id.clone(), d)).collect() };
        let mut last = phones();
        for d in last.values() {
            changed(Change::Present(d.clone()));
        }
        loop {
            std::thread::sleep(Duration::from_secs(2));
            let now = phones();
            for (id, d) in &now {
                if !last.contains_key(id) {
                    changed(Change::Arrived(d.clone()));
                }
            }
            for (id, d) in &last {
                if !now.contains_key(id) {
                    changed(Change::Left(d.clone()));
                }
            }
            last = now;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"+-o Root  <class IORegistryEntry, id 0x100000100, retain 44>
  +-o AppleT8142USBXHCI@01000000  <class AppleT8142USBXHCI, id 0x1000004e9, registered>
  | |   "locationID" = 16777216
  | +-o iPhone@01100000  <class IOUSBHostDevice, id 0x100099999, registered, matched, active>
  |   {
  |     "USB Product Name" = "iPhone"
  |     "idVendor" = 1452
  |     "USB Serial Number" = "00008110000A1B2C3D4E5F6A"
  |     "locationID" = 17825792
  |   }
  | +-o USB Receiver@01200000  <class IOUSBHostDevice, id 0x100088888, registered>
  |   {
  |     "USB Product Name" = "USB Receiver"
  |     "idVendor" = 1133
  |     "locationID" = 18874368
  |   }
"#;

    #[test]
    fn reads_ioreg() {
        let d = parse_ioreg(SAMPLE);
        assert_eq!(d.len(), 2);
        assert_eq!(d[0], Device { id: "00008110000A1B2C3D4E5F6A".into(), name: "iPhone".into(), vendor: 1452 });
        assert_eq!(d[1].id, "loc:18874368");
        assert!(is_phone(&d[0]));
        assert!(!is_phone(&d[1]));
    }

    #[test]
    fn phones() {
        assert!(is_phone(&Device { id: "x".into(), name: "Pixel 8".into(), vendor: 0x18d1 }));
        assert!(!is_phone(&Device { id: "x".into(), name: "Magic Keyboard".into(), vendor: 0x05ac }));
        assert!(is_phone(&Device { id: "x".into(), name: "iPad".into(), vendor: 0x05ac }));
    }
}
