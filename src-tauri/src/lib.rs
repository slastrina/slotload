//! Slotload: a tray app that watches for media being plugged in and plays an insert animation
//! for it, with the label and launch command read from the media.
//!
//! Pieces:
//! - volumes.rs: mounted-volume watcher (arrivals and departures)
//! - media.rs: what a volume is (kind, label, launch command, PSP UMD details)
//! - packs.rs: user-installable device packs (custom media, drives and animations)
//! - focus.rs / calls.rs: Focus, Do Not Disturb, calls and slideshows (from Rattleboard), so
//!   animations stay out of the way while the user is presenting
//! - the overlay window (src/overlay.html): a transparent, click-through, always-on-top
//!   window that plays the animations; it takes clicks only while a dialog is showing

mod calls;
mod emulator;
mod focus;
mod media;
mod packs;
mod settings;
mod volumes;

use media::Media;
use serde_json::json;
use settings::{Recent, Settings};
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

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
}

/// The design's sample media, offered under "Try an animation".
const DEMOS: [(&str, &str); 6] = [
    ("starfall", "Starfall (floppy, launches a game)"),
    ("neon", "Neon Drive (CD, game + soundtrack)"),
    ("workbench", "Workbench (USB, opens dev tools)"),
    ("lumen", "Lumen Racer (UMD, mounts as USB)"),
    ("blank", "Untitled disk (floppy, no label)"),
    ("hub", "USB hub (four sticks in, then out)"),
];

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
    let ask = st.settings.lock().unwrap().ask_before_launch;
    let mut p = payload;
    p["sound"] = json!(sound);
    p["askBeforeLaunch"] = json!(ask);
    show_overlay(app);
    let _ = app.emit_to("overlay", event, p);
}

// ------------------------------------------------------------------- media

/// Plays in the USB hub: plain USB drives and packs built on the USB drive.
fn uses_hub(st: &State, m: &Media) -> bool {
    if m.kind == "usb" {
        return true;
    }
    let packs = st.packs.lock().unwrap();
    m.pack.as_ref().and_then(|id| packs.iter().find(|p| &p.id == id)).and_then(|p| p.manifest.get("base")).and_then(|b| b.as_str()) == Some("usb")
}

fn take_port(st: &State, m: &Media) {
    if !uses_hub(st, m) {
        return;
    }
    let mut ports = st.ports.lock().unwrap();
    if ports.contains_key(&m.mount) {
        return;
    }
    let port = (0..).find(|p| !ports.values().any(|q| q == p)).unwrap_or(0);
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
        .filter_map(|(m, p)| current.get(m).map(|c| json!({ "port": p, "vol": c.vol, "label": c.label })))
        .collect();
    json!({ "port": port, "others": others })
}

/// What a volume is, plus what this computer can do with it (PPSSPP for a UMD).
fn describe(st: &State, v: &volumes::Volume) -> Media {
    let mut m = {
        let packs = st.packs.lock().unwrap();
        media::finish(media::classify(v, &packs))
    };
    if m.kind == "umd" && emulator::disc_image(std::path::Path::new(&m.mount)).is_some() {
        m.emulator = emulator::find().map(|e| e.name);
    }
    m
}

fn arrived(app: &AppHandle, v: volumes::Volume) {
    let st = app.state::<State>();
    let m = describe(&st, &v);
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
    let st = app.state::<State>();
    let mount = v.mount.to_string_lossy().to_string();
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

// --------------------------------------------------------------------- tray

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
        "Watching for media".into()
    }
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let st = app.state::<State>();
    let s = st.settings.lock().unwrap().clone();
    let menu = Menu::new(app)?;
    menu.append(&MenuItem::with_id(app, "status", format!("Slotload · {}", status_line(&st)), false, None::<&str>)?)?;

    let current = st.current.lock().unwrap().clone();
    if current.is_empty() {
        menu.append(&MenuItem::with_id(app, "none", "Nothing inserted", false, None::<&str>)?)?;
    }
    for (mount, m) in &current {
        let sub = Submenu::with_items(
            app,
            format!("{} · {}", m.vol, m.kind_label),
            true,
            &[
                &MenuItem::with_id(app, format!("replay:{mount}"), "Replay animation", true, None::<&str>)?,
                &MenuItem::with_id(app, format!("open:{mount}"), "Open", true, None::<&str>)?,
                &MenuItem::with_id(app, format!("eject:{mount}"), "Eject", true, None::<&str>)?,
            ],
        )?;
        menu.append(&sub)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;

    let demos = Submenu::new(app, "Try an animation", true)?;
    for (id, label) in DEMOS {
        demos.append(&MenuItem::with_id(app, format!("demo:{id}"), label, true, None::<&str>)?)?;
    }
    menu.append(&demos)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;

    menu.append(&CheckMenuItem::with_id(app, "paused", "Pause animations", true, s.paused, None::<&str>)?)?;
    menu.append(&CheckMenuItem::with_id(app, "sound", "Insert sounds", true, s.sound, None::<&str>)?)?;
    menu.append(&CheckMenuItem::with_id(app, "ask", "Ask before launching", true, s.ask_before_launch, None::<&str>)?)?;
    let quiet = Submenu::with_items(
        app,
        "While focused or presenting",
        true,
        &[
            &CheckMenuItem::with_id(app, "quiet:hold", "Skip animations", true, s.quiet_mode == "hold", None::<&str>)?,
            &CheckMenuItem::with_id(app, "quiet:mute", "Play silently", true, s.quiet_mode == "mute", None::<&str>)?,
            &CheckMenuItem::with_id(app, "quiet:ignore", "Play as usual", true, s.quiet_mode == "ignore", None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &CheckMenuItem::with_id(app, "calls", "Calls and slideshows count", true, s.calls_count, None::<&str>)?,
        ],
    )?;
    menu.append(&quiet)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    let n = st.packs.lock().unwrap().len();
    menu.append(&MenuItem::with_id(app, "packs_open", format!("Device packs ({n})…"), true, None::<&str>)?)?;
    menu.append(&MenuItem::with_id(app, "packs_reload", "Reload packs", true, None::<&str>)?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, "quit", "Quit Slotload", true, Some("CmdOrCtrl+Q"))?)?;
    Ok(menu)
}

fn refresh_tray(app: &AppHandle) {
    let h = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let (Some(tray), Ok(menu)) = (h.tray_by_id("main"), build_menu(&h)) {
            let _ = tray.set_menu(Some(menu));
            let _ = tray.set_tooltip(Some(format!("Slotload · {}", status_line(&h.state::<State>()))));
        }
    });
}

fn menu_event(app: &AppHandle, id: &str) {
    let st = app.state::<State>();
    let toggle = |f: &dyn Fn(&mut Settings)| {
        let mut s = st.settings.lock().unwrap();
        f(&mut s);
        s.save(&st.settings_path);
    };
    match id {
        "quit" => app.exit(0),
        "paused" => toggle(&|s| s.paused = !s.paused),
        "sound" => toggle(&|s| s.sound = !s.sound),
        "ask" => toggle(&|s| s.ask_before_launch = !s.ask_before_launch),
        "calls" => toggle(&|s| s.calls_count = !s.calls_count),
        "packs_open" => {
            let _ = std::fs::create_dir_all(&st.packs_dir);
            let _ = open_volume(st.packs_dir.to_string_lossy().to_string());
        }
        "packs_reload" => reload_packs(app),
        _ => {
            if let Some(mode) = id.strip_prefix("quiet:") {
                let mode = mode.to_string();
                toggle(&move |s| s.quiet_mode = mode.clone());
            } else if let Some(demo) = id.strip_prefix("demo:") {
                // A demo always plays (it's asked for), with sound if sound is on.
                let (sound, ask) = {
                    let s = st.settings.lock().unwrap();
                    (s.sound, s.ask_before_launch)
                };
                show_overlay(app);
                let _ = app.emit_to("overlay", "slot://demo", json!({ "id": demo, "sound": sound, "askBeforeLaunch": ask }));
            } else if let Some(mount) = id.strip_prefix("replay:") {
                let m = st.current.lock().unwrap().get(mount).cloned();
                if let Some(m) = m {
                    let pack = m.pack.as_ref().and_then(|pid| st.packs.lock().unwrap().iter().find(|p| &p.id == pid).map(|p| p.manifest.clone()));
                    let s = st.settings.lock().unwrap().clone();
                    let hub = hub_for(&st, mount);
                    show_overlay(app);
                    let _ = app.emit_to("overlay", "slot://insert", json!({ "media": m, "pack": pack, "hub": hub, "sound": s.sound, "askBeforeLaunch": s.ask_before_launch }));
                }
            } else if let Some(mount) = id.strip_prefix("open:") {
                let _ = open_volume(mount.into());
            } else if let Some(mount) = id.strip_prefix("eject:") {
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
    refresh_tray(app);
}

fn reload_packs(app: &AppHandle) {
    let st = app.state::<State>();
    let (p, errors) = packs::load(st.bundled_packs.as_deref(), &st.packs_dir);
    for e in &errors {
        eprintln!("slotload: pack skipped: {e}");
    }
    *st.packs.lock().unwrap() = p;
}

// ---------------------------------------------------------------------- run

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|_app, _args, _cwd| {}))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![overlay_interactive, overlay_done, launch, play_in_emulator, open_volume, eject_volume, settings_get])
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
            });

            create_overlay(app.handle())?;
            focus::request_access(false);

            let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?;
            let menu = build_menu(app.handle())?;
            TrayIconBuilder::with_id("main")
                .icon_templated(icon)
                .tooltip("Slotload")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, e| menu_event(app, e.id().as_ref()))
                .build(app)?;

            let h = app.handle().clone();
            volumes::watch(move |c| match c {
                volumes::Change::Present(v) => present(&h, v),
                volumes::Change::Arrived(v) => arrived(&h, v),
                volumes::Change::Left(v) => left(&h, v),
            });
            let h = app.handle().clone();
            focus::watch(move |status| {
                *h.state::<State>().focus.lock().unwrap() = status;
                refresh_tray(&h);
            });
            Ok(())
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
