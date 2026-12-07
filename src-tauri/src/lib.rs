//! Slotload: a tray app that watches for media being plugged in and plays an insert animation
//! for it, with the label and launch command read from the media.
//!
//! Pieces:
//! - volumes.rs: mounted-volume watcher (arrivals and departures)
//! - media.rs: what a volume is (kind, label, launch command, PSP UMD details)
//! - packs.rs: user-installable device packs (custom media, drives and animations)
//! - focus.rs / calls.rs: Focus, Do Not Disturb, calls and slideshows (from Rattleboard), so
//!   animations stay out of the way while the user is presenting
//! - signing.rs: label signatures; updates.rs: update checks and installs from GitHub
//! - the overlay window (src/overlay.html): a transparent, click-through, always-on-top
//!   window that plays the animations; it takes clicks only while a dialog is showing
//! - the tray popover (src/tray.html, the design's tray menu), Settings (src/settings.html)
//!   and Label Studio (src/studio.html)

mod calls;
mod emulator;
mod focus;
mod media;
mod openwith;
mod packs;
mod settings;
mod signing;
mod updates;
mod usbdev;
mod volumes;

use media::Media;
use serde_json::json;
use settings::{Recent, Settings};
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const SITE: &str = "https://www.iokig.com";
const KOFI: &str = "https://ko-fi.com/slastrina";
const REPO_URL: &str = "https://github.com/slastrina/slotload";
/// The tray popover's width (the design's 300px menu) and the room around it for its shadow
const TRAY_W: f64 = 300.0;
const TRAY_PAD: f64 = 14.0;

struct State {
    settings: Mutex<Settings>,
    settings_path: PathBuf,
    packs: Mutex<Vec<packs::Pack>>,
    packs_dir: PathBuf,
    bundled_packs: Option<PathBuf>,
    focus: Mutex<focus::Status>,
    /// What's mounted now and was shown, by mount point
    current: Mutex<BTreeMap<String, Media>>,
    /// USB hub ports in use: mount point -> port (0-based), lowest free port first
    ports: Mutex<BTreeMap<String, usize>>,
    /// Where the label-signing key lives (the app config folder)
    config_dir: PathBuf,
    /// When the tray popover last hid, so the click that blurred it doesn't reopen it
    tray_hidden_at: Mutex<Option<std::time::Instant>>,
}

/// Changes the settings, saves them and tells every window.
pub(crate) fn with_settings(app: &AppHandle, f: impl FnOnce(&mut Settings)) {
    let st = app.state::<State>();
    {
        let mut s = st.settings.lock().unwrap();
        f(&mut s);
        s.save(&st.settings_path);
    }
    refresh_tray(app);
}

pub(crate) fn read_settings<T>(app: &AppHandle, f: impl FnOnce(&Settings) -> T) -> T {
    f(&app.state::<State>().settings.lock().unwrap())
}

fn now_secs() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

// ------------------------------------------------------------------ overlay

fn create_overlay(app: &AppHandle) -> tauri::Result<()> {
    let w = WebviewWindowBuilder::new(app, "overlay", WebviewUrl::App("overlay.html".into()))
        .title("Slotload")
        .inner_size(1280.0, 800.0)
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .focused(false)
        .visible(false)
        .build()?;
    let _ = w.set_background_color(Some(tauri::window::Color(0, 0, 0, 0)));
    let _ = w.set_ignore_cursor_events(true);
    Ok(())
}

/// Covers the display under the pointer (else the primary one) and shows the overlay,
/// click-through until a dialog asks for clicks.
fn show_overlay(app: &AppHandle) {
    let Some(w) = app.get_webview_window("overlay") else { return };
    let monitors = w.available_monitors().unwrap_or_default();
    let cursor = app.cursor_position().ok();
    let pick = cursor
        .and_then(|c| {
            monitors.iter().find(|m| {
                let (p, s) = (m.position(), m.size());
                c.x >= p.x as f64 && c.y >= p.y as f64 && c.x < (p.x + s.width as i32) as f64 && c.y < (p.y + s.height as i32) as f64
            })
        })
        .cloned()
        .or_else(|| w.primary_monitor().ok().flatten());
    if let Some(m) = pick {
        let _ = w.set_position(PhysicalPosition::new(m.position().x, m.position().y));
        let _ = w.set_size(PhysicalSize::new(m.size().width, m.size().height));
    }
    let _ = w.set_ignore_cursor_events(true);
    focus::set_own_fullscreen(true);
    let _ = w.show();
}

#[tauri::command]
fn overlay_interactive(app: AppHandle, on: bool) {
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = w.set_ignore_cursor_events(!on);
        if on {
            let _ = w.set_focus();
        }
    }
}

#[tauri::command]
fn overlay_done(app: AppHandle) {
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = w.set_ignore_cursor_events(true);
        let _ = w.hide();
    }
    focus::set_own_fullscreen(false);
}

/// What a play looks like right now: whether to animate at all, and with sound.
fn decision(st: &State) -> (bool, bool) {
    let s = st.settings.lock().unwrap();
    if s.paused {
        return (false, false);
    }
    let rules = focus::Rules { mode: focus::Mode::of(&s.quiet_mode), alerts_through: false, fullscreen_obeys: true, calls: s.calls_count };
    let status = st.focus.lock().unwrap().clone();
    let d = focus::decide(rules, status.quiet(rules), false, false);
    (d.pop_up, d.sound && s.sound)
}

fn play(app: &AppHandle, event: &str, payload: serde_json::Value) {
    let st = app.state::<State>();
    let (animate, sound) = decision(&st);
    if !animate {
        return;
    }
    // "Don't show for this drive"
    let id = payload.pointer("/media/deviceId").and_then(|v| v.as_str()).unwrap_or("");
    if !id.is_empty() && st.settings.lock().unwrap().hidden_devices.iter().any(|d| d.id == id) {
        return;
    }
    let ask = st.settings.lock().unwrap().ask_before_launch;
    let mut p = payload;
    p["sound"] = json!(sound);
    p["askBeforeLaunch"] = json!(ask);
    show_overlay(app);
    let _ = app.emit_to("overlay", event, p);
}

// ------------------------------------------------------------------- media

/// Plays in the USB hub: plain USB drives and packs built on the USB drive.
/// Plugs into the hub: USB sticks, and the devices that come with a cable (music players,
/// e-readers, phones, portable drives, microphones, wheels, ...), directly or as a pack's base.
fn uses_hub(st: &State, m: &Media) -> bool {
    const HUB: [&str; 16] = ["usb", "player", "reader", "phone", "hdd", "mic", "cam", "deck", "wheel", "pedals", "stick", "pad", "audio", "gadget", "keyboard", "mouse"];
    if HUB.contains(&m.kind.as_str()) {
        return true;
    }
    let packs = st.packs.lock().unwrap();
    m.pack.as_ref().and_then(|id| packs.iter().find(|p| &p.id == id)).and_then(|p| p.base.as_deref()).is_some_and(|b| HUB.contains(&b))
}

fn take_port(st: &State, m: &Media) {
    if !uses_hub(st, m) {
        return;
    }
    let mut ports = st.ports.lock().unwrap();
    if ports.contains_key(&m.mount) {
        return;
    }
    // The hub starts with four ports and grows a port per device, up to what fits on screen
    const MAX_PORTS: usize = 10;
    let Some(port) = (0..MAX_PORTS).find(|p| !ports.values().any(|q| q == p)) else { return };
    ports.insert(m.mount.clone(), port);
}

/// The hub as `mount` sees it: its port and every other stick plugged in, with their labels.
fn hub_for(st: &State, mount: &str) -> serde_json::Value {
    let ports = st.ports.lock().unwrap();
    let Some(&port) = ports.get(mount) else { return serde_json::Value::Null };
    let current = st.current.lock().unwrap();
    let others: Vec<_> = ports
        .iter()
        .filter(|(m, _)| m.as_str() != mount)
        .filter_map(|(m, p)| current.get(m).map(|c| json!({ "port": p, "vol": c.vol, "label": c.label, "kind": c.look.clone().unwrap_or_else(|| c.kind.clone()) })))
        .collect();
    json!({ "port": port, "others": others })
}

/// What a volume is, plus what this computer can do with it (PPSSPP for a UMD) and whether
/// its label is signed by you or a key you trust.
fn describe(st: &State, v: &volumes::Volume) -> Media {
    let mut m = {
        let packs = st.packs.lock().unwrap();
        media::finish(media::classify(v, &packs))
    };
    if m.kind == "umd" && emulator::disc_image(std::path::Path::new(&m.mount)).is_some() {
        m.emulator = emulator::find().map(|e| e.name);
    }
    if let Some(c) = m.content.clone() {
        let rule = st.settings.lock().unwrap().open_with.get(&c).cloned().unwrap_or_default();
        m.open_with = Some(openwith::label(&c, &rule.app));
        m.auto_open = rule.auto;
    }
    if let Some(k) = m.signer_key.clone() {
        let own = signing::key(&st.config_dir).ok().map(|k| signing::public_key(&k));
        let trusted = st.settings.lock().unwrap().trusted_keys.iter().find(|t| t.key == k).map(|t| t.name.clone());
        if own.as_deref() == Some(k.as_str()) {
            (m.signature, m.signer, m.signed) = ("trusted".into(), "you".into(), true);
        } else if let Some(name) = trusted {
            (m.signature, m.signer, m.signed) = ("trusted".into(), name, true);
        }
    }
    m
}

fn arrived(app: &AppHandle, v: volumes::Volume) {
    let m = describe(&app.state::<State>(), &v);
    show_media(app, m);
}

/// Something new is plugged in: remember it, give it a hub port if it needs one, play it.
fn show_media(app: &AppHandle, m: Media) {
    let st = app.state::<State>();
    let pack = m.pack.as_ref().and_then(|id| st.packs.lock().unwrap().iter().find(|p| &p.id == id).map(|p| p.manifest.clone()));
    {
        let mut s = st.settings.lock().unwrap();
        s.note_recent(Recent { vol: m.vol.clone(), kind: m.kind.clone(), kind_label: m.kind_label.clone(), at: now_secs() });
        s.save(&st.settings_path);
    }
    st.current.lock().unwrap().insert(m.mount.clone(), m.clone());
    take_port(&st, &m);
    let hub = hub_for(&st, &m.mount);
    refresh_tray(app);
    play(app, "slot://insert", json!({ "media": m, "pack": pack, "hub": hub }));
}

/// A volume that was mounted before Slotload started: remembered (so ejecting it animates and
/// the tray lists it) without playing its insert.
fn present(app: &AppHandle, v: volumes::Volume) {
    let st = app.state::<State>();
    let m = describe(&st, &v);
    st.current.lock().unwrap().insert(m.mount.clone(), m.clone());
    take_port(&st, &m);
    refresh_tray(app);
}

fn left(app: &AppHandle, v: volumes::Volume) {
    leave(app, v.mount.to_string_lossy().to_string());
}

/// Something was unplugged or ejected: free its port and play it leaving.
fn leave(app: &AppHandle, mount: String) {
    let st = app.state::<State>();
    // The hub as it was, with this stick still in its port, then free the port.
    let hub = hub_for(&st, &mount);
    st.ports.lock().unwrap().remove(&mount);
    let m = st.current.lock().unwrap().remove(&mount);
    refresh_tray(app);
    if let Some(m) = m {
        let pack = m.pack.as_ref().and_then(|id| st.packs.lock().unwrap().iter().find(|p| &p.id == id).map(|p| p.manifest.clone()));
        play(app, "slot://eject", json!({ "media": m, "pack": pack, "hub": hub }));
    }
}

/// Runs a label's launch command from the mounted volume. The overlay only calls this after
/// the user pressed Run (or turned "Ask before launching" off).
#[tauri::command]
fn launch(mount: String, command: String) -> Result<(), String> {
    if command.trim().is_empty() {
        return Err("no launch command".into());
    }
    let mut c = if cfg!(windows) {
        let mut c = std::process::Command::new("cmd");
        c.arg("/C").arg(&command);
        c
    } else {
        let mut c = std::process::Command::new("sh");
        c.arg("-c").arg(&command);
        c
    };
    c.current_dir(&mount).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Starts PPSSPP on the UMD's disc image. Only the overlay's "Play in PPSSPP" button calls it.
#[tauri::command]
async fn play_in_emulator(mount: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let iso = emulator::disc_image(std::path::Path::new(&mount)).ok_or("no disc image on this volume")?;
        let emu = emulator::find().ok_or("PPSSPP isn't installed")?;
        emulator::play(&emu, &iso)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_volume(mount: String) -> Result<(), String> {
    let opener = if cfg!(target_os = "macos") { "open" } else if cfg!(windows) { "explorer" } else { "xdg-open" };
    std::process::Command::new(opener).arg(&mount).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Mounts being ejected right now, so a second click doesn't eject (and fail on) the same disk.
static EJECTING: Mutex<std::collections::BTreeSet<String>> = Mutex::new(std::collections::BTreeSet::new());

/// diskutil can take a few seconds: run it off the main thread so the app stays responsive.
#[tauri::command]
async fn eject_volume(mount: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || eject_blocking(mount)).await.map_err(|e| e.to_string())?
}

fn eject_blocking(mount: String) -> Result<(), String> {
    if !EJECTING.lock().unwrap().insert(mount.clone()) {
        return Ok(());
    }
    let r = eject_now(&mount);
    EJECTING.lock().unwrap().remove(&mount);
    r
}

fn eject_now(mount: &str) -> Result<(), String> {
    let status = if cfg!(target_os = "macos") {
        std::process::Command::new("diskutil").arg("eject").arg(mount).status()
    } else if cfg!(windows) {
        let drive = mount.trim_end_matches('\\').to_string();
        std::process::Command::new("powershell")
            .args(["-NoProfile", "-Command", &format!("(New-Object -ComObject Shell.Application).Namespace(17).ParseName('{drive}').InvokeVerb('Eject')")])
            .status()
    } else {
        std::process::Command::new("gio").args(["mount", "-e"]).arg(mount).status()
    };
    match status {
        Ok(s) if s.success() => Ok(()),
        Ok(s) => Err(format!("eject failed ({s})")),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn settings_get(app: AppHandle) -> Settings {
    app.state::<State>().settings.lock().unwrap().clone()
}

// ------------------------------------------------------------- app state

fn platform() -> &'static str {
    if cfg!(target_os = "macos") {
        "mac"
    } else if cfg!(windows) {
        "win"
    } else {
        "linux"
    }
}

fn status_line(st: &State) -> String {
    let s = st.settings.lock().unwrap();
    let f = st.focus.lock().unwrap();
    if s.paused {
        "Paused".into()
    } else if !f.call.is_empty() && s.calls_count && s.quiet_mode != "ignore" {
        format!("Quiet: {}", f.call)
    } else if f.on && s.quiet_mode != "ignore" {
        format!("Quiet: {}", f.what)
    } else {
        "Watching".into()
    }
}

fn update_available(st: &State) -> Option<String> {
    let s = st.settings.lock().unwrap();
    (s.update_check && updates::is_newer(&s.update_latest, updates::CURRENT)).then(|| s.update_latest.clone())
}

/// Everything the tray popover, Settings and Label Studio show, in one object.
fn state_json(app: &AppHandle) -> serde_json::Value {
    let st = app.state::<State>();
    let settings = st.settings.lock().unwrap().clone();
    let current: Vec<_> = st.current.lock().unwrap().values().cloned().collect();
    let packs: Vec<_> = st
        .packs
        .lock()
        .unwrap()
        .iter()
        .map(|p| json!({ "id": p.id, "name": p.name, "accent": p.accent, "base": p.base, "source": p.source, "caption": p.manifest.get("caption"), "preview": pack_preview(p) }))
        .collect();
    let own = signing::key(&st.config_dir).ok().map(|k| signing::public_key(&k)).unwrap_or_default();
    json!({
        "version": updates::CURRENT,
        "platform": platform(),
        "status": status_line(&st),
        "settings": settings,
        "current": current,
        "packs": packs,
        "packsDir": st.packs_dir,
        "key": { "public": own, "fingerprint": signing::fingerprint(&own) },
        "openWith": {
            "kinds": openwith::KINDS.iter().map(|(id, name)| json!({ "id": id, "name": name, "system": openwith::label(id, "") })).collect::<Vec<_>>(),
            "installed": installed_apps(),
        },
        "update": { "available": update_available(&st), "how": updates::how(), "homebrew": updates::from_homebrew() },
    })
}

/// Start with the computer, or not (Settings → General).
fn set_autostart(app: &AppHandle, on: bool) {
    use tauri_plugin_autostart::ManagerExt;
    let al = app.autolaunch();
    let _ = if on { al.enable() } else { al.disable() };
}

/// Media apps on this computer, looked up once (Settings → Open with lists them).
fn installed_apps() -> Vec<openwith::App> {
    static APPS: std::sync::OnceLock<Vec<openwith::App>> = std::sync::OnceLock::new();
    APPS.get_or_init(openwith::installed).clone()
}

/// The name a pack's demo and preview use for the drive ("GOPRO_CARD").
fn pack_sample_name(p: &packs::Pack) -> String {
    p.manifest.get("sampleName").and_then(|v| v.as_str()).map(str::to_string).unwrap_or_else(|| p.id.to_uppercase().replace('-', "_"))
}

/// What a pack's media looks like, for Settings: its label on its base media, or its own image.
fn pack_preview(p: &packs::Pack) -> serde_json::Value {
    let mut label = p.manifest.get("label").cloned().unwrap_or(json!({}));
    media::fill_template(&mut label, &pack_sample_name(p));
    json!({ "kind": p.base, "label": label, "image": p.manifest.pointer("/media/image") })
}

/// Settings → a pack's Play: its insert animation on sample media.
#[tauri::command]
fn try_pack(app: AppHandle, id: String) -> Result<(), String> {
    let (media, manifest) = {
        let st = app.state::<State>();
        let packs = st.packs.lock().unwrap();
        let p = packs.iter().find(|p| p.id == id).ok_or("No such pack")?;
        let preview = pack_preview(p);
        let vol = pack_sample_name(p);
        let media = json!({
            "kind": p.base.clone().unwrap_or_else(|| p.id.clone()), "pack": p.id, "vol": vol, "kindLabel": p.name, "accent": p.accent,
            "caption": p.manifest.get("caption").and_then(|c| c.as_str()).unwrap_or("Device pack preview"),
            "label": preview["label"], "app": "", "run": "",
        });
        (media, p.manifest.clone())
    };
    let (sound, ask) = read_settings(&app, |s| (s.sound, s.ask_before_launch));
    show_overlay(&app);
    let _ = app.emit_to("overlay", "slot://demo", json!({ "id": "pack", "media": media, "pack": manifest, "sound": sound, "askBeforeLaunch": ask }));
    Ok(())
}

#[tauri::command]
fn app_state(app: AppHandle) -> serde_json::Value {
    state_json(&app)
}

/// Settings and the popover change settings with a patch of camelCase fields.
#[tauri::command]
fn set_settings(app: AppHandle, patch: serde_json::Value) -> Result<(), String> {
    let mut err = None;
    let was_login = read_settings(&app, |s| s.launch_login);
    with_settings(&app, |s| {
        let mut v = serde_json::to_value(&*s).unwrap_or_default();
        if let (Some(o), Some(p)) = (v.as_object_mut(), patch.as_object()) {
            for (k, val) in p {
                // Recent media and update bookkeeping aren't the windows' to change
                if ["recent", "updateLatest", "updateUrl", "updateLastCheck"].contains(&k.as_str()) {
                    continue;
                }
                o.insert(k.clone(), val.clone());
            }
        }
        match serde_json::from_value::<Settings>(v) {
            Ok(n) => *s = n,
            Err(e) => err = Some(e.to_string()),
        }
    });
    let login = read_settings(&app, |s| s.launch_login);
    if login != was_login {
        set_autostart(&app, login);
    }
    // What's plugged in follows a new "Open with" choice straight away
    let st = app.state::<State>();
    let rules = st.settings.lock().unwrap().open_with.clone();
    for m in st.current.lock().unwrap().values_mut() {
        if let Some(c) = m.content.clone() {
            let r = rules.get(&c).cloned().unwrap_or_default();
            m.open_with = Some(openwith::label(&c, &r.app));
            m.auto_open = r.auto;
        }
    }
    refresh_tray(&app);
    err.map_or(Ok(()), Err)
}

// ----------------------------------------------------------------- windows

fn create_tray_window(app: &AppHandle) -> tauri::Result<()> {
    WebviewWindowBuilder::new(app, "tray", WebviewUrl::App("tray.html".into()))
        .title("Slotload")
        .inner_size(TRAY_W + TRAY_PAD * 2.0, 460.0)
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .accept_first_mouse(true)
        .visible(false)
        .build()?;
    Ok(())
}

/// Opens the popover under the menu-bar icon (macOS) or above the taskbar (Windows).
fn toggle_tray(app: &AppHandle, rect: tauri::Rect) {
    let Some(w) = app.get_webview_window("tray") else { return };
    if w.is_visible().unwrap_or(false) {
        let _ = w.hide();
        return;
    }
    let st = app.state::<State>();
    if st.tray_hidden_at.lock().unwrap().is_some_and(|t| t.elapsed() < std::time::Duration::from_millis(250)) {
        return;
    }
    let p = rect.position.to_physical::<f64>(1.0);
    let mon = app.monitor_from_point(p.x, p.y).ok().flatten().or_else(|| app.primary_monitor().ok().flatten());
    let Some(m) = mon else { return };
    let (wa, scale) = (*m.work_area(), m.scale_factor());
    let ipos = rect.position.to_physical::<f64>(scale);
    let isize = rect.size.to_physical::<f64>(scale);
    let size = w.outer_size().unwrap_or_default();
    let pad = TRAY_PAD * scale;
    let (x0, x1) = (wa.position.x as f64, wa.position.x as f64 + wa.size.width as f64);
    let x = (ipos.x + isize.width / 2.0 - size.width as f64 / 2.0).clamp(x0 - pad + 8.0 * scale, x1 - size.width as f64 + pad - 8.0 * scale);
    let mid = wa.position.y as f64 + wa.size.height as f64 / 2.0;
    let top = ipos.y < mid;
    let y = if top { wa.position.y as f64 - pad + 4.0 * scale } else { wa.position.y as f64 + wa.size.height as f64 - size.height as f64 + pad - 8.0 * scale };
    let _ = w.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32));
    let _ = app.emit_to("tray", "slot://tray-anchor", if top { "top" } else { "bottom" });
    let _ = app.emit_to("tray", "slot://state", state_json(app));
    let _ = w.show();
    let _ = w.set_focus();
}

fn hide_tray(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("tray") {
        let _ = w.hide();
    }
}

/// The popover sizes itself to its menu.
#[tauri::command]
fn tray_resize(app: AppHandle, height: f64) {
    if let Some(w) = app.get_webview_window("tray") {
        let _ = w.set_size(tauri::LogicalSize::new(TRAY_W + TRAY_PAD * 2.0, height + TRAY_PAD * 2.0));
    }
}

/// Settings or Label Studio: one window each, made on first use and brought forward after.
/// `query` goes on the page's URL (Label Studio's `mount=` to edit a drive's label).
#[tauri::command]
fn open_window(app: AppHandle, view: String, query: Option<String>) -> Result<(), String> {
    hide_tray(&app);
    let (label, page, title, w, h) = match view.as_str() {
        "studio" => ("studio", "studio.html", "Label Studio", 1320.0, 860.0),
        _ => ("settings", "settings.html", "Slotload Settings", 860.0, 620.0),
    };
    let section = if view.starts_with("settings/") { view.trim_start_matches("settings/").to_string() } else { String::new() };
    let mut url = page.to_string();
    let q: Vec<String> = [query.unwrap_or_default(), if section.is_empty() { String::new() } else { format!("section={section}") }].into_iter().filter(|s| !s.is_empty()).collect();
    if !q.is_empty() {
        url = format!("{page}?{}", q.join("&"));
    }
    if let Some(win) = app.get_webview_window(label) {
        let _ = app.emit_to(label, "slot://navigate", json!({ "url": url }));
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
        return Ok(());
    }
    let win = WebviewWindowBuilder::new(&app, label, WebviewUrl::App(url.into()))
        .title(title)
        .inner_size(w, h)
        .min_inner_size(if label == "studio" { 1100.0 } else { 720.0 }, 520.0)
        .resizable(true)
        .center()
        .build()
        .map_err(|e| e.to_string())?;
    let _ = win.set_focus();
    Ok(())
}

#[tauri::command]
fn open_link(app: AppHandle, which: String) {
    use tauri_plugin_opener::OpenerExt;
    // A fixed set of addresses: the pages can't ask for any other
    let url = match which.as_str() {
        "site" => SITE,
        "kofi" => KOFI,
        "repo" => REPO_URL,
        "packs-guide" => "https://github.com/slastrina/slotload/blob/main/docs/PACKS.md",
        _ => return,
    };
    let _ = app.opener().open_url(url, None::<&str>);
}

/// "Try an animation" (Settings): plays one of the samples, sound on if sounds are on.
#[tauri::command]
fn try_demo(app: AppHandle, id: String, media: Option<serde_json::Value>) {
    let (sound, ask) = read_settings(&app, |s| (s.sound, s.ask_before_launch));
    show_overlay(&app);
    let _ = app.emit_to("overlay", "slot://demo", json!({ "id": id, "media": media, "sound": sound, "askBeforeLaunch": ask }));
}

#[tauri::command]
fn replay(app: AppHandle, mount: String) {
    let st = app.state::<State>();
    let Some(m) = st.current.lock().unwrap().get(&mount).cloned() else { return };
    let pack = m.pack.as_ref().and_then(|pid| st.packs.lock().unwrap().iter().find(|p| &p.id == pid).map(|p| p.manifest.clone()));
    let s = st.settings.lock().unwrap().clone();
    let hub = hub_for(&st, &mount);
    show_overlay(&app);
    let _ = app.emit_to("overlay", "slot://insert", json!({ "media": m, "pack": pack, "hub": hub, "sound": s.sound, "askBeforeLaunch": s.ask_before_launch }));
}

#[tauri::command]
fn open_packs_folder(app: AppHandle) {
    let dir = app.state::<State>().packs_dir.clone();
    let _ = std::fs::create_dir_all(&dir);
    let _ = open_volume(dir.to_string_lossy().to_string());
}

#[tauri::command]
fn reload_packs_cmd(app: AppHandle) -> Vec<String> {
    let errors = reload_packs(&app);
    refresh_tray(&app);
    errors
}

/// "Open" on the Run card of a label that opens a file or app on the drive. The path comes from
/// the label as Slotload read it (not from the page), and must stay inside the drive.
#[tauri::command]
fn open_on_drive(app: AppHandle, mount: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let rel = app.state::<State>().current.lock().unwrap().get(&mount).and_then(|m| m.open_file.clone()).ok_or("Nothing to open on this drive")?;
    let root = std::fs::canonicalize(&mount).map_err(|e| e.to_string())?;
    let path = std::fs::canonicalize(root.join(&rel)).map_err(|_| format!("{rel} isn't on the drive any more"))?;
    if !path.starts_with(&root) {
        return Err("That file isn't on the drive".into());
    }
    app.opener().open_path(path.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

/// Label Studio → "Open a file or app on the drive" → Browse…: a picker that starts in the
/// drive. Returns the path relative to the drive, or an error if the pick is somewhere else.
#[tauri::command]
async fn choose_on_drive(app: AppHandle, mount: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let d = app.dialog().file().set_title("Choose what to open from the drive").set_directory(&mount);
    let Some(picked) = tauri::async_runtime::spawn_blocking(move || d.blocking_pick_file()).await.ok().flatten() else { return Ok(None) };
    let p = picked.into_path().map_err(|e| e.to_string())?;
    let root = std::fs::canonicalize(&mount).map_err(|e| e.to_string())?;
    let p = std::fs::canonicalize(&p).map_err(|e| e.to_string())?;
    let rel = p.strip_prefix(&root).map_err(|_| "Pick something on the drive itself, so it travels with the label.".to_string())?;
    Ok(Some(rel.to_string_lossy().replace('\\', "/")))
}

/// "Play in Music", "Open with VLC" and the like: opens the drive's content in the app chosen
/// for its kind in Settings (or the system's).
#[tauri::command]
async fn open_media(app: AppHandle, mount: String) -> Result<(), String> {
    let (content, rule) = {
        let st = app.state::<State>();
        let m = st.current.lock().unwrap().get(&mount).cloned().ok_or("That drive isn't plugged in any more.")?;
        let c = m.content.ok_or("Nothing to open this with")?;
        let rule = st.settings.lock().unwrap().open_with.get(&c).cloned().unwrap_or_default();
        (c, rule)
    };
    tauri::async_runtime::spawn_blocking(move || openwith::open(&content, &rule.app, std::path::Path::new(&mount))).await.map_err(|e| e.to_string())?
}

/// Settings → Open with → "Choose an app…": a file picker for an app.
#[tauri::command]
async fn choose_app(app: AppHandle) -> Option<String> {
    use tauri_plugin_dialog::DialogExt;
    let mut d = app.dialog().file().set_title("Choose an app");
    if cfg!(target_os = "macos") {
        d = d.set_directory("/Applications").add_filter("Applications", &["app"]);
    } else if cfg!(windows) {
        d = d.add_filter("Programs", &["exe"]);
    }
    let picked = tauri::async_runtime::spawn_blocking(move || d.blocking_pick_file()).await.ok().flatten()?;
    picked.into_path().ok().map(|p| p.to_string_lossy().to_string())
}

/// Label Studio → Print label…: the system print dialog for the page's print sheet (which also
/// offers Save as PDF on macOS).
#[tauri::command]
fn print_studio(app: AppHandle) -> Result<(), String> {
    app.get_webview_window("studio").ok_or("Label Studio isn't open")?.print().map_err(|e| e.to_string())
}

/// "Don't show for this drive" on a card: its animations stop until Settings shows it again.
#[tauri::command]
fn hide_device(app: AppHandle, id: String, name: String, kind_label: String) {
    if id.is_empty() {
        return;
    }
    with_settings(&app, |s| {
        s.hidden_devices.retain(|d| d.id != id);
        s.hidden_devices.push(settings::HiddenDevice { id, name, kind_label });
    });
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

// ------------------------------------------------------------ Label Studio

/// The label on a mounted drive, for Label Studio to edit: its SLOTLOAD.JSON as written.
#[tauri::command]
fn label_read(app: AppHandle, mount: String) -> Option<serde_json::Value> {
    if !app.state::<State>().current.lock().unwrap().contains_key(&mount) {
        return None;
    }
    let root = std::path::Path::new(&mount);
    let text = std::fs::read_to_string(root.join("SLOTLOAD.JSON")).ok()?;
    let mut man: serde_json::Value = serde_json::from_str(&text).ok()?;
    // Images come back inline so the editor can show them
    if let Some(items) = man.pointer_mut("/label/items").and_then(|v| v.as_array_mut()) {
        for it in items {
            if let Some(src) = it.get("src").and_then(|s| s.as_str()).filter(|s| !s.starts_with("data:") && !s.contains("..")).map(str::to_string) {
                if let Some(url) = media::data_url(&root.join(src)) {
                    it["src"] = json!(url);
                }
            }
        }
    }
    Some(man)
}

/// Writes a label to a mounted drive: SLOTLOAD.JSON at its root, and the label's pictures as
/// files beside it in `slotload-art/`. Only Label Studio's Write button calls this, after the
/// user picked the drive and confirmed. Signs it with your key when `sign` is set.
#[tauri::command]
async fn label_write(app: AppHandle, mount: String, manifest: serde_json::Value, sign: bool) -> Result<(), String> {
    let known = app.state::<State>().current.lock().unwrap().contains_key(&mount);
    if !known {
        return Err("That drive isn't plugged in any more.".into());
    }
    let config_dir = app.state::<State>().config_dir.clone();
    let root = PathBuf::from(&mount);
    let man = tauri::async_runtime::spawn_blocking(move || -> Result<serde_json::Value, String> {
        use base64::Engine;
        let mut man = manifest;
        // Pictures: data URLs become files, so the manifest stays small and readable
        if let Some(items) = man.pointer_mut("/label/items").and_then(|v| v.as_array_mut()) {
            for (i, it) in items.iter_mut().enumerate() {
                let Some(src) = it.get("src").and_then(|s| s.as_str()).map(str::to_string) else { continue };
                let Some(rest) = src.strip_prefix("data:") else { continue };
                let (meta, data) = rest.split_once(',').ok_or("a picture couldn't be read")?;
                let ext = match meta.split(';').next().unwrap_or("") {
                    "image/png" => "png",
                    "image/jpeg" => "jpg",
                    "image/gif" => "gif",
                    "image/webp" => "webp",
                    "image/svg+xml" => "svg",
                    _ => return Err("pictures must be PNG, JPEG, GIF, WebP or SVG".into()),
                };
                let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|_| "a picture couldn't be read")?;
                std::fs::create_dir_all(root.join("slotload-art")).map_err(|e| e.to_string())?;
                let name = format!("slotload-art/picture-{}.{ext}", i + 1);
                std::fs::write(root.join(&name), bytes).map_err(|e| format!("couldn't write {name}: {e}"))?;
                it["src"] = json!(name);
            }
        }
        if sign {
            man = signing::sign(&man, &signing::key(&config_dir)?);
        } else if let Some(o) = man.as_object_mut() {
            o.remove("signature");
        }
        let text = serde_json::to_string_pretty(&man).map_err(|e| e.to_string())?;
        let tmp = root.join("SLOTLOAD.JSON.tmp");
        std::fs::write(&tmp, text + "\n").map_err(|e| format!("couldn't write to the drive: {e}"))?;
        std::fs::rename(&tmp, root.join("SLOTLOAD.JSON")).map_err(|e| format!("couldn't write to the drive: {e}"))?;
        Ok(man)
    })
    .await
    .map_err(|e| e.to_string())??;
    let _ = man;
    // Read it back the way an insert would, so the tray and the next replay show the new label
    let st = app.state::<State>();
    let old = st.current.lock().unwrap().get(&mount).cloned();
    if let Some(v) = old.and_then(|o| o.volume) {
        let m = describe(&st, &v);
        st.current.lock().unwrap().insert(mount.clone(), m);
    }
    refresh_tray(&app);
    Ok(())
}

// --------------------------------------------------------------------- tray

/// Something changed: tell the windows, and on Windows and Linux rebuild the native menu.
fn refresh_tray(app: &AppHandle) {
    let state = state_json(app);
    for w in ["tray", "settings", "studio"] {
        let _ = app.emit_to(w, "slot://state", state.clone());
    }
    let h = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(tray) = h.tray_by_id("main") {
            let st = h.state::<State>();
            let tip = match update_available(&st) {
                Some(_) => "Slotload · update available".to_string(),
                None => format!("Slotload · {}", status_line(&st)),
            };
            let _ = tray.set_tooltip(Some(tip));
            if platform() != "mac" {
                if let Ok(menu) = build_menu(&h) {
                    let _ = tray.set_menu(Some(menu));
                }
            }
        }
    });
}

/// The native menu: Windows (right-click) and Linux (where tray icons only open menus). macOS
/// gets the design's popover instead.
fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let st = app.state::<State>();
    let s = st.settings.lock().unwrap().clone();
    let menu = Menu::new(app)?;
    if let Some(v) = update_available(&st) {
        menu.append(&MenuItem::with_id(app, "update", format!("Update available: v{v}…"), true, None::<&str>)?)?;
        menu.append(&PredefinedMenuItem::separator(app)?)?;
    }
    menu.append(&MenuItem::with_id(app, "status", format!("Slotload · {}", status_line(&st)), false, None::<&str>)?)?;
    for (mount, m) in st.current.lock().unwrap().iter().filter(|(k, _)| !k.starts_with("usb:")) {
        menu.append(&MenuItem::with_id(app, format!("eject:{mount}"), format!("Eject {} ({})", m.vol, m.kind_label), true, None::<&str>)?)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, "studio", "Open Label Studio", true, None::<&str>)?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&CheckMenuItem::with_id(app, "sound", "Insert sounds", true, s.sound, None::<&str>)?)?;
    menu.append(&CheckMenuItem::with_id(app, "ask", "Ask before launching", true, s.ask_before_launch, None::<&str>)?)?;
    menu.append(&CheckMenuItem::with_id(app, "paused", "Pause animations", true, s.paused, None::<&str>)?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, "settings", "Settings…", true, Some("CmdOrCtrl+,"))?)?;
    menu.append(&MenuItem::with_id(app, "check_updates", "Check for updates…", true, None::<&str>)?)?;
    menu.append(&MenuItem::with_id(app, "site", format!("Slotload v{} on iokig.com", updates::CURRENT), true, None::<&str>)?)?;
    menu.append(&MenuItem::with_id(app, "kofi", "Support Slotload on Ko-fi", true, None::<&str>)?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, "quit", "Quit Slotload", true, Some("CmdOrCtrl+Q"))?)?;
    Ok(menu)
}

/// Actions from the native menu and the popover (which sends the same ids).
#[tauri::command]
fn tray_action(app: AppHandle, id: String) {
    menu_event(&app, &id);
}

fn menu_event(app: &AppHandle, id: &str) {
    match id {
        "quit" => app.exit(0),
        "paused" => with_settings(app, |s| s.paused = !s.paused),
        "sound" => with_settings(app, |s| s.sound = !s.sound),
        "ask" => with_settings(app, |s| s.ask_before_launch = !s.ask_before_launch),
        "settings" => {
            let _ = open_window(app.clone(), "settings".into(), None);
        }
        "update" | "check_updates" => {
            let _ = open_window(app.clone(), "settings/updates".into(), None);
        }
        "studio" => {
            let _ = open_window(app.clone(), "studio".into(), None);
        }
        "site" | "kofi" => open_link(app.clone(), id.into()),
        _ => {
            if let Some(mount) = id.strip_prefix("eject:") {
                // Same path as a Finder eject: the volume leaves and the watcher animates it.
                let mount = mount.to_string();
                std::thread::spawn(move || {
                    if let Err(e) = eject_blocking(mount.clone()) {
                        eprintln!("slotload: couldn't eject {mount}: {e}");
                    }
                });
            }
        }
    }
}

fn reload_packs(app: &AppHandle) -> Vec<String> {
    let st = app.state::<State>();
    let (p, errors) = packs::load(st.bundled_packs.as_deref(), &st.packs_dir);
    for e in &errors {
        eprintln!("slotload: pack skipped: {e}");
    }
    *st.packs.lock().unwrap() = p;
    errors
}

// ---------------------------------------------------------------------- run

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // Opening Slotload again opens Settings
            let _ = open_window(app.clone(), "settings".into(), None);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            overlay_interactive,
            overlay_done,
            launch,
            play_in_emulator,
            open_volume,
            eject_volume,
            settings_get,
            app_state,
            set_settings,
            tray_resize,
            tray_action,
            open_window,
            open_link,
            try_demo,
            replay,
            open_packs_folder,
            reload_packs_cmd,
            hide_device,
            open_media,
            choose_app,
            open_on_drive,
            choose_on_drive,
            print_studio,
            try_pack,
            quit,
            label_read,
            label_write,
            updates::check_for_updates,
            updates::update_notes,
            updates::install_update,
            updates::open_update,
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let cfg = app.path().app_config_dir()?;
            let data = app.path().app_data_dir()?;
            let settings_path = cfg.join("settings.json");
            let packs_dir = data.join("packs");
            let bundled_packs = app.path().resource_dir().ok().map(|d| d.join("packs")).filter(|d| d.is_dir()).or_else(|| {
                // Development: the repo's packs folder
                let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../packs");
                dev.is_dir().then_some(dev)
            });
            let (loaded, errors) = packs::load(bundled_packs.as_deref(), &packs_dir);
            for e in &errors {
                eprintln!("slotload: pack skipped: {e}");
            }
            app.manage(State {
                settings: Mutex::new(Settings::load(&settings_path)),
                settings_path,
                packs: Mutex::new(loaded),
                packs_dir,
                bundled_packs,
                focus: Mutex::new(focus::Status::default()),
                current: Mutex::new(BTreeMap::new()),
                ports: Mutex::new(BTreeMap::new()),
                config_dir: cfg,
                tray_hidden_at: Mutex::new(None),
            });

            create_overlay(app.handle())?;
            create_tray_window(app.handle())?;
            // Keep the login item in step with the setting (it may have been moved or removed);
            // debug builds leave it alone so a dev copy never registers itself
            if !cfg!(debug_assertions) && read_settings(app.handle(), |s| s.launch_login) {
                set_autostart(app.handle(), true);
            }
            focus::request_access(false);

            let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?;
            let mut tray = TrayIconBuilder::with_id("main")
                .icon_templated(icon)
                .tooltip("Slotload")
                // Linux tray icons only open menus; elsewhere a click opens the popover
                .show_menu_on_left_click(platform() == "linux")
                .on_menu_event(|app, e| menu_event(app, e.id().as_ref()))
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { rect, button, button_state: MouseButtonState::Up, .. } = event {
                        // Windows keeps right-click for the native menu, as usual there
                        if button == MouseButton::Left || (platform() == "mac" && button == MouseButton::Right) {
                            toggle_tray(tray.app_handle(), rect);
                        }
                    }
                });
            if platform() != "mac" {
                tray = tray.menu(&build_menu(app.handle())?);
            }
            tray.build(app)?;

            let h = app.handle().clone();
            volumes::watch(move |c| match c {
                volumes::Change::Present(v) => present(&h, v),
                volumes::Change::Arrived(v) => arrived(&h, v),
                volumes::Change::Left(v) => left(&h, v),
            });
            // USB devices that never mount as a drive: phones, webcams, microphones, wheels, ...
            let h = app.handle().clone();
            let as_media = |d: &usbdev::Device| usbdev::classify(d).map(|c| media::device(c.kind, c.label, &d.name, &d.id));
            usbdev::watch(move |c| match c {
                usbdev::Change::Present(d) => {
                    let Some(m) = as_media(&d) else { return };
                    let st = h.state::<State>();
                    st.current.lock().unwrap().insert(m.mount.clone(), m.clone());
                    take_port(&st, &m);
                    refresh_tray(&h);
                }
                usbdev::Change::Arrived(d) => {
                    let Some(m) = as_media(&d) else { return };
                    // Keyboards, mice and plain USB devices only when Settings says so
                    if ["gadget", "keyboard", "mouse"].contains(&m.kind.as_str()) && !read_settings(&h, |s| s.usb_devices) {
                        return;
                    }
                    show_media(&h, m)
                }
                usbdev::Change::Left(d) => leave(&h, format!("usb:{}", d.id)),
            });
            let h = app.handle().clone();
            focus::watch(move |status| {
                *h.state::<State>().focus.lock().unwrap() = status;
                refresh_tray(&h);
            });
            tauri::async_runtime::spawn(updates::run(app.handle().clone()));
            Ok(())
        })
        .on_window_event(|w, e| {
            if w.label() == "tray" {
                if let WindowEvent::Focused(false) = e {
                    let _ = w.hide();
                    *w.app_handle().state::<State>().tray_hidden_at.lock().unwrap() = Some(std::time::Instant::now());
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Slotload")
        .run(|_app, event| {
            // A tray app keeps running with no windows open.
            if let tauri::RunEvent::ExitRequested { api, code, .. } = event {
                if code.is_none() {
                    api.prevent_exit();
                }
            }
        });
}
