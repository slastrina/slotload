//! USB devices that never mount as a drive: phones, webcams, microphones, stream controllers,
//! sim racing and flight gear, gamepads, audio gear, and anything else (a plain "USB device").
//! The volume watcher can't see these, so this watches the USB bus itself.
//!
//! - macOS: `ioreg -r -c IOUSBHostDevice -l -w0`, read every 2 s: each device with its
//!   interfaces, whose USB classes say what it is (audio, video, HID, mass storage, hub, ...)
//! - Linux: /sys/bus/usb/devices/*/{idVendor,product,serial,bDeviceClass} and the interfaces'
//!   bInterfaceClass
//! - Windows: not yet
//!
//! Storage (mass-storage class) and hubs are skipped: drives are the volume watcher's job.

use std::collections::BTreeMap;
use std::time::Duration;

#[derive(Clone, Debug, PartialEq, Default)]
pub struct Device {
    /// Stable while it's plugged in: its serial number, else where it's plugged in
    pub id: String,
    /// The device's own name ("iPhone", "Yeti Stereo Microphone")
    pub name: String,
    pub vendor: u32,
    pub product: u32,
    /// bDeviceClass, and every interface's bInterfaceClass
    pub class: u8,
    pub interfaces: Vec<u8>,
    /// HID boot protocols its interfaces declare: 1 keyboard, 2 mouse (brand-independent)
    pub boot: Vec<u8>,
}

#[derive(Debug, PartialEq)]
pub enum Change {
    /// Already plugged in when watching started
    Present(Device),
    Arrived(Device),
    Left(Device),
}

// USB class codes
const AUDIO: u8 = 0x01;
const HID: u8 = 0x03;
const IMAGE: u8 = 0x06; // PTP: phones and cameras
const STORAGE: u8 = 0x08;
const HUB: u8 = 0x09;
const VIDEO: u8 = 0x0e;
const VENDOR: u8 = 0xff;

/// What a device is: the kind Slotload draws ("phone", "mic", ...) and how it's described.
#[derive(Clone, Debug, PartialEq)]
pub struct Class {
    pub kind: &'static str,
    pub label: &'static str,
}
fn c(kind: &'static str, label: &'static str) -> Option<Class> {
    Some(Class { kind, label })
}

/// Whole words of a name, lower-cased (so "Microphone" doesn't contain the word "phone").
fn words(name: &str) -> Vec<String> {
    name.to_lowercase().split(|ch: char| !ch.is_ascii_alphanumeric()).filter(|w| !w.is_empty()).map(str::to_string).collect()
}

/// Sorts a USB device into a kind, or None to leave it alone (hubs, drives, the Mac's own parts).
pub fn classify(d: &Device) -> Option<Class> {
    let n = d.name.to_lowercase();
    let w = words(&d.name);
    let has = |k: &str| w.iter().any(|x| x == k);
    // a word, or a phrase ("stream deck") in the name
    let any = |ks: &[&str]| ks.iter().any(|k| if k.contains(' ') { n.contains(k) } else { has(k) });
    let iface = |cl: u8| d.class == cl || d.interfaces.contains(&cl);

    if d.name.trim().is_empty() || iface(HUB) || any(&["hub", "billboard"]) {
        return None;
    }
    // Drives (and card readers) mount, and the volume watcher shows them
    if iface(STORAGE) {
        return None;
    }

    // Phones and tablets
    if d.vendor == 0x05ac {
        return if has("iphone") {
            c("phone", "Phone")
        } else if has("ipad") {
            c("phone", "Tablet")
        } else {
            None // Apple keyboards, trackpads, displays and the Mac's own internals
        };
    }
    const PHONE_VENDORS: [u32; 10] = [0x18d1, 0x04e8, 0x2a70, 0x2717, 0x22b8, 0x0fce, 0x0bb4, 0x1004, 0x12d1, 0x2970];
    if any(&["phone", "android", "pixel", "galaxy", "smartphone", "oneplus", "xperia"])
        || (PHONE_VENDORS.contains(&d.vendor) && (iface(IMAGE) || iface(VENDOR)) && !iface(HID) && !iface(AUDIO) && !iface(VIDEO))
    {
        return c("phone", if any(&["tab", "tablet"]) { "Tablet" } else { "Phone" });
    }

    // Webcams (before microphones: most webcams have a microphone too)
    if iface(VIDEO) || any(&["webcam", "facecam", "brio", "c920", "c922", "kiyo", "camera", "cam"]) {
        return c("cam", "Webcam");
    }

    // Stream controllers (button decks)
    if any(&["stream deck", "streamdeck", "loupedeck"]) {
        return c("deck", "Stream controller");
    }

    // Sim racing and flight gear, and gamepads
    const RACING: [u32; 4] = [0x0eb7, 0x346e, 0x16d0, 0x30b7]; // Fanatec, Moza, Simucube, Heusinkveld
    const FLIGHT: [u32; 5] = [0x231d, 0x3344, 0x294b, 0x06a3, 0x4098]; // VKB, Virpil, Honeycomb, Saitek, Winwing
    if any(&["pedal", "pedals", "rudder"]) {
        return c("pedals", "Pedals");
    }
    if any(&["wheel", "racing", "g25", "g27", "g29", "g920", "g923", "csl", "podium", "dd1", "dd2", "t300", "t150", "t248", "t818", "tmx", "simucube", "moza", "simagic", "shifter", "handbrake"])
        || RACING.contains(&d.vendor)
    {
        return c("wheel", if has("shifter") { "Shifter" } else if has("handbrake") { "Handbrake" } else { "Racing wheel" });
    }
    if any(&["joystick", "throttle", "hotas", "yoke", "x52", "x56", "16000m", "gladiator", "vpc", "flight", "stick", "twcs", "warthog"]) || FLIGHT.contains(&d.vendor) {
        return c("stick", if any(&["throttle", "twcs"]) { "Throttle" } else if has("yoke") { "Yoke" } else { "Flight stick" });
    }
    if any(&["controller", "gamepad", "xbox", "dualshock", "dualsense", "joycon", "8bitdo"]) && !any(&["midi"]) {
        return c("pad", "Controller");
    }

    // Microphones, then other audio gear (interfaces, headsets, DACs)
    const MIC_VENDORS: [u32; 5] = [0xb58e, 0x19f7, 0x14ed, 0x0909, 0x17a0]; // Blue, RØDE, Shure, Audio-Technica, Samson
    if any(&["microphone", "mic", "yeti", "snowball", "quadcast", "podmic", "wave", "seiren", "mv7"]) || (MIC_VENDORS.contains(&d.vendor) && iface(AUDIO)) {
        return c("mic", "Microphone");
    }
    if iface(AUDIO) {
        let label = if any(&["headset", "headphones", "headphone", "earphones"]) {
            "Headset"
        } else if any(&["dac", "amp"]) {
            "DAC"
        } else if any(&["midi", "keyboard", "keys", "synth"]) {
            "MIDI keyboard"
        } else {
            "Audio interface"
        };
        return c("audio", label);
    }

    // Keyboards and mice: by name, else by the boot protocol their HID interface declares (a
    // wireless receiver declares both, so it's caught by name first)
    if any(&["receiver", "dongle", "unifying", "bolt", "lightspeed"]) {
        return c("gadget", "Wireless receiver");
    }
    if any(&["mouse", "mice", "trackball", "trackpad"]) {
        return c("mouse", if has("trackball") { "Trackball" } else { "Mouse" });
    }
    if any(&["keyboard", "keychron", "keeb", "numpad", "keypad"]) || (iface(HID) && d.boot.contains(&1)) {
        return c("keyboard", if any(&["numpad", "keypad"]) { "Keypad" } else { "Keyboard" });
    }
    if iface(HID) && d.boot.contains(&2) {
        return c("mouse", "Mouse");
    }

    // Anything else: a USB device, described as best we can
    let label = if any(&["ethernet", "lan"]) {
        "Network adapter"
    } else if has("midi") {
        "MIDI device"
    } else {
        "USB device"
    };
    c("gadget", label)
}

/// Reads `ioreg -r -c IOUSBHostDevice -l -w0`: each `+-o Name@location <class IOUSBHostDevice>`
/// with its properties, and the `IOUSBHostInterface` nodes under it with their bInterfaceClass.
/// A device inside a hub is printed again as its own root, so devices are deduplicated by id.
pub fn parse_ioreg(text: &str) -> Vec<Device> {
    #[derive(PartialEq)]
    enum Node {
        Device(usize),
        Interface(usize),
        Other,
    }
    let mut devices: Vec<Device> = Vec::new();
    let mut ids: Vec<(String, String)> = Vec::new(); // (serial, locationID) per device
    let mut stack: Vec<(usize, usize)> = Vec::new(); // (indent, device) for the devices we're inside
    let mut node = Node::Other;
    // the interface being read: (device, class, subclass, protocol), recorded when the next node starts
    let mut cur_if: Option<(usize, u8, u8, u8)> = None;
    let flush_if = |cur: &mut Option<(usize, u8, u8, u8)>, devices: &mut Vec<Device>| {
        if let Some((d, cl, sub, proto)) = cur.take() {
            if !devices[d].interfaces.contains(&cl) {
                devices[d].interfaces.push(cl);
            }
            if cl == HID && sub == 1 && (proto == 1 || proto == 2) && !devices[d].boot.contains(&proto) {
                devices[d].boot.push(proto);
            }
        }
    };
    for line in text.lines() {
        if let Some(i) = line.find("+-o ") {
            flush_if(&mut cur_if, &mut devices);
            let rest = &line[i + 4..];
            while stack.last().is_some_and(|&(d, _)| d >= i) {
                stack.pop();
            }
            if rest.contains("<class IOUSBHostDevice") || rest.contains("<class IOUSBDevice") {
                let name = rest.split("  <").next().unwrap_or("").rsplit_once('@').map(|(n, _)| n).unwrap_or("").trim().to_string();
                devices.push(Device { name, ..Default::default() });
                ids.push((String::new(), String::new()));
                stack.push((i, devices.len() - 1));
                node = Node::Device(devices.len() - 1);
            } else if rest.contains("<class IOUSBHostInterface") || rest.contains("<class IOUSBInterface") {
                node = stack.last().map(|&(_, d)| Node::Interface(d)).unwrap_or(Node::Other);
                if let Node::Interface(d) = node {
                    cur_if = Some((d, 0, 0, 0));
                }
            } else {
                node = Node::Other;
            }
            continue;
        }
        let Some((k, v)) = line.split_once(" = ") else { continue };
        let k = k.trim().trim_start_matches(['|', ' ']).trim().trim_matches('"');
        let v = v.trim().trim_matches('"');
        let num = || v.parse::<u32>().ok().or_else(|| u32::from_str_radix(v.trim_start_matches("0x"), 16).ok()).unwrap_or(0);
        match node {
            Node::Device(d) => match k {
                "USB Product Name" | "kUSBProductString" => devices[d].name = v.to_string(),
                "idVendor" => devices[d].vendor = num(),
                "idProduct" => devices[d].product = num(),
                "bDeviceClass" => devices[d].class = num() as u8,
                "USB Serial Number" | "kUSBSerialNumberString" => ids[d].0 = v.to_string(),
                "locationID" => ids[d].1 = v.to_string(),
                _ => {}
            },
            Node::Interface(_) => {
                if let Some(ci) = cur_if.as_mut() {
                    match k {
                        "bInterfaceClass" => ci.1 = num() as u8,
                        "bInterfaceSubClass" => ci.2 = num() as u8,
                        "bInterfaceProtocol" => ci.3 = num() as u8,
                        _ => {}
                    }
                }
            }
            _ => {}
        }
    }
    flush_if(&mut cur_if, &mut devices);
    let mut out: Vec<Device> = Vec::new();
    for (mut d, (serial, loc)) in devices.into_iter().zip(ids) {
        d.id = if serial.is_empty() { format!("loc:{loc}") } else { serial };
        if let Some(o) = out.iter_mut().find(|o| o.id == d.id) {
            for cl in d.interfaces {
                if !o.interfaces.contains(&cl) {
                    o.interfaces.push(cl);
                }
            }
            for b in d.boot {
                if !o.boot.contains(&b) {
                    o.boot.push(b);
                }
            }
        } else if !d.name.is_empty() {
            out.push(d);
        }
    }
    out
}

fn read() -> Vec<Device> {
    #[cfg(target_os = "macos")]
    {
        let Ok(out) = std::process::Command::new("ioreg").args(["-r", "-c", "IOUSBHostDevice", "-l", "-w0"]).output() else { return vec![] };
        parse_ioreg(&String::from_utf8_lossy(&out.stdout))
    }
    #[cfg(target_os = "linux")]
    {
        let mut v = Vec::new();
        let Ok(rd) = std::fs::read_dir("/sys/bus/usb/devices") else { return v };
        let entries: Vec<_> = rd.flatten().map(|e| e.path()).collect();
        for p in &entries {
            let get = |f: &str| std::fs::read_to_string(p.join(f)).map(|s| s.trim().to_string()).unwrap_or_default();
            let hex = |f: &str| u32::from_str_radix(&get(f), 16).unwrap_or(0);
            let (name, vendor) = (get("product"), hex("idVendor"));
            if name.is_empty() || vendor == 0 {
                continue;
            }
            let base = p.file_name().map(|f| f.to_string_lossy().to_string()).unwrap_or_default();
            // its interfaces are the "<device>:<config>.<n>" entries beside it
            let prefix = format!("{base}:");
            let ifs: Vec<(u8, u8, u8)> = entries
                .iter()
                .filter(|q| q.file_name().is_some_and(|f| f.to_string_lossy().starts_with(&prefix)))
                .map(|q| {
                    let h = |f: &str| std::fs::read_to_string(q.join(f)).ok().and_then(|s| u8::from_str_radix(s.trim(), 16).ok()).unwrap_or(0);
                    (h("bInterfaceClass"), h("bInterfaceSubClass"), h("bInterfaceProtocol"))
                })
                .collect();
            let interfaces = ifs.iter().map(|i| i.0).collect();
            let boot = ifs.iter().filter(|i| i.0 == HID && i.1 == 1 && (i.2 == 1 || i.2 == 2)).map(|i| i.2).collect();
            let serial = get("serial");
            let id = if serial.is_empty() { format!("loc:{base}") } else { serial };
            v.push(Device { id, name, vendor, product: hex("idProduct"), class: hex("bDeviceClass") as u8, interfaces, boot });
        }
        v
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        vec![]
    }
}

/// Watches for devices worth showing; the first reading is reported as Present (no animation).
pub fn watch(changed: impl Fn(Change) + Send + 'static) {
    std::thread::spawn(move || {
        let current = || -> BTreeMap<String, Device> { read().into_iter().filter(|d| classify(d).is_some()).map(|d| (d.id.clone(), d)).collect() };
        let mut last = current();
        for d in last.values() {
            changed(Change::Present(d.clone()));
        }
        loop {
            std::thread::sleep(Duration::from_secs(2));
            let now = current();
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

    const SAMPLE: &str = r#"+-o iPhone@01100000  <class IOUSBHostDevice, id 0x100099999, registered, matched, active>
  | {
  |   "USB Product Name" = "iPhone"
  |   "idVendor" = 1452
  |   "USB Serial Number" = "00008110000A1B2C3D4E5F6A"
  |   "locationID" = 17825792
  |   "bDeviceClass" = 0
  | }
  |
  +-o IOUSBHostInterface@0  <class IOUSBHostInterface, id 0x1000999a0, registered>
  |   {
  |     "bInterfaceClass" = 6
  |   }
  +-o IOUSBHostInterface@1  <class IOUSBHostInterface, id 0x1000999a1, registered>
      {
        "bInterfaceClass" = 255
      }
+-o Yeti Stereo Microphone@01200000  <class IOUSBHostDevice, id 0x100088888, registered>
  | {
  |   "USB Product Name" = "Yeti Stereo Microphone"
  |   "idVendor" = 46478
  |   "USB Serial Number" = "REV8"
  |   "locationID" = 18874368
  | }
  |
  +-o IOUSBHostInterface@0  <class IOUSBHostInterface, id 0x1000888a0, registered>
  |   {
  |     "bInterfaceClass" = 1
  |   }
  +-o IOUSBHostInterface@3  <class IOUSBHostInterface, id 0x1000888a3, registered>
      {
        "bInterfaceClass" = 3
      }
+-o USB3.0 Hub@01300000  <class IOUSBHostDevice, id 0x100077777, registered>
  | {
  |   "USB Product Name" = "USB3.0 Hub"
  |   "idVendor" = 3141
  |   "bDeviceClass" = 9
  |   "locationID" = 19922944
  | }
  |
  +-o Extreme SSD@01310000  <class IOUSBHostDevice, id 0x100066666, registered>
    | {
    |   "USB Product Name" = "Extreme SSD"
    |   "idVendor" = 1921
    |   "USB Serial Number" = "3233"
    |   "locationID" = 19988480
    | }
    |
    +-o IOUSBHostInterface@0  <class IOUSBHostInterface, id 0x1000666a0, registered>
        {
          "bInterfaceClass" = 8
        }
+-o Extreme SSD@01310000  <class IOUSBHostDevice, id 0x100066666, registered>
  | {
  |   "USB Product Name" = "Extreme SSD"
  |   "idVendor" = 1921
  |   "USB Serial Number" = "3233"
  |   "locationID" = 19988480
  | }
"#;

    fn dev(name: &str, vendor: u32, interfaces: &[u8]) -> Device {
        Device { id: "x".into(), name: name.into(), vendor, interfaces: interfaces.to_vec(), ..Default::default() }
    }
    fn kind(name: &str, vendor: u32, interfaces: &[u8]) -> Option<&'static str> {
        classify(&dev(name, vendor, interfaces)).map(|c| c.kind)
    }

    #[test]
    fn reads_ioreg() {
        let d = parse_ioreg(SAMPLE);
        let names: Vec<_> = d.iter().map(|d| d.name.as_str()).collect();
        assert_eq!(names, ["iPhone", "Yeti Stereo Microphone", "USB3.0 Hub", "Extreme SSD"]);
        assert_eq!(d[0].id, "00008110000A1B2C3D4E5F6A");
        assert_eq!(d[0].interfaces, [6, 255]);
        assert_eq!(d[1].interfaces, [1, 3]);
        assert_eq!(d[2].class, 9);
        assert_eq!(d[3].interfaces, [8]);
        let kinds: Vec<_> = d.iter().map(|d| classify(d).map(|c| c.kind)).collect();
        assert_eq!(kinds, [Some("phone"), Some("mic"), None, None]);
    }

    #[test]
    fn microphones_are_not_phones() {
        assert_eq!(kind("Yeti Stereo Microphone", 0xb58e, &[1, 3]), Some("mic"));
        assert_eq!(kind("Yeti X", 0xb58e, &[1, 3]), Some("mic"));
        assert_eq!(kind("HyperX QuadCast S", 0x0951, &[1, 3]), Some("mic"));
        assert_eq!(kind("Wave:3", 0x0fd9, &[1, 3]), Some("mic"));
        assert_eq!(kind("USB Headphone Set", 0x0d8c, &[1, 3]), Some("audio"));
        assert_eq!(kind("Scarlett 2i2 USB", 0x1235, &[1, 255]), Some("audio"));
    }

    #[test]
    fn phones() {
        assert_eq!(kind("iPhone", 0x05ac, &[6, 255]), Some("phone"));
        assert_eq!(kind("iPad", 0x05ac, &[6, 255]), Some("phone"));
        assert_eq!(kind("Pixel 8", 0x18d1, &[255]), Some("phone"));
        assert_eq!(kind("SAMSUNG_Android", 0x04e8, &[6, 255]), Some("phone"));
        assert_eq!(kind("Magic Keyboard", 0x05ac, &[3]), None);
        assert_eq!(kind("Samsung Keyboard", 0x04e8, &[3]), Some("keyboard"));
    }

    #[test]
    fn webcams() {
        assert_eq!(kind("Logitech BRIO", 0x046d, &[14, 1]), Some("cam"));
        assert_eq!(kind("C920 HD Pro Webcam", 0x046d, &[14, 1]), Some("cam"));
        assert_eq!(kind("Elgato Facecam", 0x0fd9, &[14]), Some("cam"));
        assert_eq!(kind("Some Capture Thing", 0x1234, &[14]), Some("cam"));
    }

    #[test]
    fn decks_and_sim_gear() {
        assert_eq!(kind("Stream Deck MK.2", 0x0fd9, &[3]), Some("deck"));
        assert_eq!(kind("Stream Deck +", 0x0fd9, &[3]), Some("deck"));
        assert_eq!(kind("FANATEC CSL Elite Pedals", 0x0eb7, &[3]), Some("pedals"));
        assert_eq!(kind("FANATEC Podium Wheel Base DD1", 0x0eb7, &[3]), Some("wheel"));
        assert_eq!(kind("Logitech G923 Racing Wheel for PlayStation and PC", 0x046d, &[3]), Some("wheel"));
        assert_eq!(kind("G29 Driving Force Racing Wheel", 0x046d, &[3]), Some("wheel"));
        assert_eq!(kind("Saitek Pro Flight Rudder Pedals", 0x06a3, &[3]), Some("pedals"));
        assert_eq!(kind("T.16000M", 0x044f, &[3]), Some("stick"));
        assert_eq!(kind("VKBsim Gladiator EVO R", 0x231d, &[3]), Some("stick"));
        assert_eq!(kind("Xbox Wireless Controller", 0x045e, &[255]), Some("pad"));
        assert_eq!(kind("DualSense Wireless Controller", 0x054c, &[1, 3]), Some("pad"));
    }

    fn boot(name: &str, vendor: u32, protos: &[u8]) -> Option<&'static str> {
        classify(&Device { id: "x".into(), name: name.into(), vendor, interfaces: vec![3], boot: protos.to_vec(), ..Default::default() }).map(|c| c.kind)
    }

    #[test]
    fn keyboards_and_mice() {
        assert_eq!(boot("Keychron K8 Max", 0x3434, &[1, 2]), Some("keyboard"));
        assert_eq!(boot("K2 HE", 0x3434, &[1]), Some("keyboard"));
        assert_eq!(boot("Gaming Mouse", 0x1532, &[1, 2]), Some("mouse"));
        assert_eq!(boot("G502 HERO", 0x046d, &[2]), Some("mouse"));
        assert_eq!(boot("USB Receiver", 0x046d, &[1, 2]), Some("gadget"));
        assert_eq!(boot("Some HID Thing", 0x1234, &[]), Some("gadget"));
    }

    #[test]
    fn reads_boot_protocols() {
        let text = r#"+-o Keychron K8 Max@01100000  <class IOUSBHostDevice, id 0x1, registered>
  | {
  |   "USB Product Name" = "Keychron K8 Max"
  |   "idVendor" = 13364
  |   "locationID" = 17825792
  | }
  +-o IOUSBHostInterface@0  <class IOUSBHostInterface, id 0x2, registered>
  |   {
  |     "bInterfaceProtocol" = 1
  |     "bInterfaceClass" = 3
  |     "bInterfaceSubClass" = 1
  |   }
  +-o IOUSBHostInterface@1  <class IOUSBHostInterface, id 0x3, registered>
      {
        "bInterfaceClass" = 3
        "bInterfaceSubClass" = 0
        "bInterfaceProtocol" = 0
      }
"#;
        let d = parse_ioreg(text);
        assert_eq!(d[0].interfaces, [3]);
        assert_eq!(d[0].boot, [1]);
        assert_eq!(classify(&d[0]).unwrap().kind, "keyboard");
    }

    #[test]
    fn everything_else_is_a_plain_device() {
        assert_eq!(classify(&dev("USB Receiver", 0x046d, &[3])).unwrap(), Class { kind: "gadget", label: "Wireless receiver" });
        assert_eq!(classify(&dev("Gaming Mouse", 0x1532, &[3])).unwrap().label, "Mouse");
        assert_eq!(classify(&dev("Widget 3000", 0x1234, &[255])).unwrap(), Class { kind: "gadget", label: "USB device" });
        assert_eq!(kind("Card Reader", 0x05e3, &[8]), None);
        assert_eq!(kind("USB2.0 Hub", 0x05e3, &[9]), None);
        assert_eq!(kind("", 0x1234, &[3]), None);
    }
}
