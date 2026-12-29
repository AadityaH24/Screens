#![windows_subsystem = "windows"]
#[cfg(not(windows))]
compile_error!("Screens changes the Windows desktop, so it only builds for Windows.");

mod shelves;
mod win;

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::{collections::{HashMap, HashSet}, fs, path::{Path, PathBuf}, process::{Child, Command}, sync::{mpsc, Mutex}, thread, time::{Duration, Instant}};
use tauri::{menu::{Menu, MenuItem}, tray::TrayIconBuilder, AppHandle, Emitter, Manager, PhysicalPosition, RunEvent, State, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use webview2_com::{Microsoft::Web::WebView2::Win32::ICoreWebView2_3, TrySuspendCompletedHandler};
use windows::Win32::{Foundation::{HWND, RECT}, UI::Shell::{ABE_BOTTOM, ABE_LEFT, ABE_TOP}};
use windows_core::Interface;

/// What Screens has changed on this PC, so that every change can be undone.
#[derive(Default)]
struct Changed {
    taskbar: Option<(u32, Option<Child>)>,
    reserved: HashMap<String, (u32, [i32; 4])>,
    parts: HashMap<String, Part>,
    cover: win::Cover,
    /// Ordinary windows together hide the desktop, as when two sit side by side.
    hidden: bool,
    keep_clear: bool,
    /// Name and small picture of the living wallpaper that is showing.
    still: Option<(String, Vec<u8>)>,
}
/// How a part's window behaves: at a screen edge, floating over everything, or lying on the desktop.
#[derive(Default, Clone, Copy, PartialEq)]
enum Kind { #[default] Edge, Air, Desk }
/// The bar, the dock, the pets or the shelves. Its window keeps one size; `hits` are the solid pieces, and the rest lets clicks through.
#[derive(Default, Clone)]
struct Part { kind: Kind, rect: [i32; 4], scale: f64, hits: Vec<[f64; 4]>, edge: u32, visible: bool, inside: bool, peek: bool, dwell: u32, away: u32 }
impl Part {
    fn local(&self, x: i32, y: i32) -> [f64; 2] { [(x - self.rect[0]) as f64 / self.scale, (y - self.rect[1]) as f64 / self.scale] }
    fn hit(&self, x: i32, y: i32) -> bool {
        let (px, py) = ((x - self.rect[0]) as f64 / self.scale, (y - self.rect[1]) as f64 / self.scale);
        self.hits.iter().any(|h| px >= h[0] - 2. && py >= h[1] - 2. && px <= h[0] + h[2] + 2. && py <= h[1] + h[3] + 2.)
    }
    /// Is the pointer resting on the screen edge right where this part lives?
    fn at_edge(&self, x: i32, y: i32) -> bool {
        if self.kind != Kind::Edge { return false; }
        let [l, t, _, h] = self.rect;
        let (px, py) = ((x - l) as f64 / self.scale, (y - t) as f64 / self.scale);
        let on = match self.edge { ABE_LEFT => (l..l + 2).contains(&x), ABE_BOTTOM => (t + h - 2..t + h).contains(&y), _ => (t..t + 2).contains(&y) };
        on && self.hits.iter().any(|r| if self.edge == ABE_LEFT { py >= r[1] && py <= r[1] + r[3] } else { px >= r[0] && px <= r[0] + r[2] })
    }
    /// Close enough that the pointer could arrive any moment, or something is already going on.
    fn near(&self, x: i32, y: i32) -> bool {
        const D: f64 = 250.;
        let (px, py) = ((x - self.rect[0]) as f64 / self.scale, (y - self.rect[1]) as f64 / self.scale);
        self.inside || self.peek || self.dwell > 0 || self.hits.iter().any(|h| px >= h[0] - D && py >= h[1] - D && px <= h[0] + h[2] + D && py <= h[1] + h[3] + D)
    }
    fn wanted(&self, cover: win::Cover, keep_clear: bool) -> bool {
        match self.kind {
            // Other windows simply cover the shelves.
            Kind::Desk => return true,
            // Pets never walk over a maximized window or a game.
            Kind::Air => return cover == win::Cover::None,
            Kind::Edge => {}
        }
        match cover { win::Cover::None => true, win::Cover::Maximized => keep_clear || self.peek, win::Cover::Full => false }
    }
}
type St<'a> = State<'a, Mutex<Changed>>;

// ---------- pages: awake only while there is something to see ----------

/// The latest readings, kept here so that a page that was paused can catch up in one message.
#[derive(Default, Clone, serde::Serialize)]
struct Live { apps: Vec<win::Win>, stats: win::Stats, media: Option<win::Media>, wall: String }
#[derive(Default)]
struct Pages { asleep: HashSet<String>, due: HashMap<String, Instant>, opening: HashSet<String>, orbit_wanted: bool }
const PARTS: [&str; 5] = ["bar", "dock", "orbit", "shelf", "pet"];
/// Long enough for a page to finish laying itself out before it is paused.
const LINGER: Duration = Duration::from_millis(1500);

fn set_running(w: &WebviewWindow, on: bool) {
    let _ = w.with_webview(move |v| unsafe {
        let c = v.controller();
        // Showing the page also resumes it. Pausing is a request: Edge may decline, and then it simply stays hidden.
        let _ = c.SetIsVisible(on);
        if !on {
            if let Ok(p) = c.CoreWebView2().and_then(|p| p.cast::<ICoreWebView2_3>()) {
                let _ = p.TrySuspend(&TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(()))));
            }
        }
    });
}
fn wake(app: &AppHandle, label: &str) {
    let slept = { let p: State<Mutex<Pages>> = app.state(); let mut p = p.lock().unwrap(); p.due.remove(label); p.asleep.remove(label) };
    if slept {
        if let Some(w) = app.get_webview_window(label) { set_running(&w, true); }
        sync(app, label);
    }
}
fn rest(app: &AppHandle, label: &str) {
    let p: State<Mutex<Pages>> = app.state();
    let mut p = p.lock().unwrap();
    if !p.asleep.contains(label) { p.due.insert(label.into(), Instant::now() + LINGER); }
}
/// Pause the pages whose time has come. A page whose window is showing again is left alone.
fn doze(app: &AppHandle) {
    let now = Instant::now();
    let due: Vec<String> = { let p: State<Mutex<Pages>> = app.state(); let p = p.lock().unwrap(); p.due.iter().filter(|(_, t)| **t <= now).map(|(l, _)| l.clone()).collect() };
    for l in due {
        let w = app.get_webview_window(&l);
        let hidden = w.as_ref().is_some_and(|w| !w.is_visible().unwrap_or(true));
        let p: State<Mutex<Pages>> = app.state();
        let mut p = p.lock().unwrap();
        // It may have been woken while we were looking.
        if p.due.remove(&l).is_none() || !hidden { continue; }
        p.asleep.insert(l);
        drop(p);
        if let Some(w) = w { set_running(&w, false); }
    }
}
fn sync(app: &AppHandle, label: &str) {
    let live: State<Mutex<Live>> = app.state();
    let l = live.lock().unwrap().clone();
    let _ = app.emit_to(label, "sync", json!({ "config": read_config(app), "apps": l.apps, "stats": l.stats, "media": l.media, "wall": l.wall }));
}
/// Tell only the pages that are awake; the others catch up when they wake.
fn tell(app: &AppHandle, event: &str, data: impl serde::Serialize + Clone) {
    let awake: Vec<&str> = { let p: State<Mutex<Pages>> = app.state(); let p = p.lock().unwrap(); PARTS.into_iter().filter(|l| !p.asleep.contains(*l)).collect() };
    for l in awake { if app.get_webview_window(l).is_some() { let _ = app.emit_to(l, event, data.clone()); } }
}
/// Some changes need every page to lay itself out again, showing or not.
fn tell_all(app: &AppHandle, event: &str, data: Value) {
    for l in PARTS { if app.get_webview_window(l).is_some() { wake(app, l); rest(app, l); } }
    let _ = app.emit(event, data);
}
/// Create a window the first time it is needed. Off the main thread, because building one waits for it.
fn open(app: &AppHandle, label: &'static str) {
    { let p: State<Mutex<Pages>> = app.state(); let mut p = p.lock().unwrap(); p.asleep.remove(label); if !p.opening.insert(label.into()) { return; } }
    let app = app.clone();
    thread::spawn(move || {
        if let Some(c) = app.config().app.windows.iter().find(|w| w.label == label) {
            if let Ok(w) = WebviewWindowBuilder::from_config(&app, c).and_then(|b| b.build()) {
                if label == "studio" { let _ = w.show(); let _ = w.set_focus(); }
            }
        }
        let p: State<Mutex<Pages>> = app.state();
        p.lock().unwrap().opening.remove(label);
    });
}
/// A page has loaded and is listening.
#[tauri::command]
fn ready(app: AppHandle, w: WebviewWindow) {
    if w.label() == "wall" { return hang(&app, &w); }
    sync(&app, w.label());
    if w.label() == "orbit" {
        let wanted = { let p: State<Mutex<Pages>> = app.state(); let x = std::mem::take(&mut p.lock().unwrap().orbit_wanted); x };
        if wanted { show_orbit(&app, &w) } else { rest(&app, "orbit") }
    }
}

fn app_data(app: &AppHandle) -> PathBuf { app.path().app_config_dir().unwrap_or_else(|_| std::env::temp_dir().join("screens")) }
fn dir(app: &AppHandle) -> PathBuf {
    let d = win::package_folder().unwrap_or_else(|| app_data(app));
    let _ = fs::create_dir_all(&d);
    d
}
/// Up to 0.2 the app was called Facet. Bring its settings along, once, and leave the old folder as it is.
fn bring_settings(old: &Path, new: &Path) -> bool {
    if new.join("config.json").exists() || !old.join("config.json").exists() { return false; }
    // Settings go last: if anything fails, the next start tries again.
    ["original-wallpaper.img", "original-wallpaper.txt", "config.json"].iter().all(|f| !old.join(f).exists() || fs::copy(old.join(f), new.join(f)).is_ok())
}
fn hwnd(w: &WebviewWindow) -> HWND { w.hwnd().map(|h| HWND(h.0 as _)).unwrap_or_default() }
fn read_config(app: &AppHandle) -> Value {
    fs::read(dir(app).join("config.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null)
}

/// Programs that can do the watching, best first. Windows stops everything that runs from a Store package at once
/// when it updates or removes it, so the watchdog there runs from a copy in the data folder.
fn watchdog_exe(app: &AppHandle) -> [Option<PathBuf>; 2] {
    let me = std::env::current_exe().ok();
    let copy = me.as_ref().filter(|_| win::packaged()).and_then(|m| {
        let c = dir(app).join("screens-watchdog.exe");
        // The version is not in the file name, so go by what is inside.
        let same = fs::read(m).ok().zip(fs::read(&c).ok()).is_some_and(|(a, b)| a == b);
        (same || fs::copy(m, &c).is_ok()).then_some(c)
    });
    [copy, me]
}
fn taskbar(app: &AppHandle, hide: bool) {
    let st: St = app.state();
    let mut c = st.lock().unwrap();
    match (hide, c.taskbar.is_some()) {
        (true, false) => {
            let was = win::taskbar_state();
            let dog = watchdog_exe(app).into_iter().flatten().find_map(|e| Command::new(e).args(["--watchdog", &std::process::id().to_string(), &was.to_string()]).spawn().ok());
            // No watchdog, no hiding: a crash must never leave someone without a taskbar.
            if dog.is_some() { win::hide_taskbar(); c.taskbar = Some((was, dog)); }
        }
        (false, true) => {
            if let Some((was, dog)) = c.taskbar.take() {
                win::restore_taskbar(was);
                if let Some(mut d) = dog { let _ = d.kill(); let _ = d.wait(); }
            }
        }
        _ => {}
    }
}
// ---------- the living wallpaper ----------

/// Play only while someone can see the desktop, and more slowly on battery. With nobody at the PC it stands still, but its clock is kept right.
fn run_state(app: &AppHandle) -> Value {
    let st: St = app.state();
    let seen = { let c = st.lock().unwrap(); c.cover == win::Cover::None && !c.hidden } && !win::dark();
    let away = win::away();
    let live: State<Mutex<Live>> = app.state();
    let eco = { let l = live.lock().unwrap(); l.stats.battery.is_some() && !l.stats.charging };
    json!({ "on": seen && !away, "clock": seen && away, "eco": eco })
}
/// Open or close the wallpaper window to match the settings.
fn living(app: &AppHandle, on: bool) {
    match (on, app.get_webview_window("wall")) {
        (true, None) => open(app, "wall"),
        (false, Some(w)) => {
            let _ = w.destroy();
            { let st: St = app.state(); st.lock().unwrap().still = None; }
            win::redraw_desktop();
            picture(app);
        }
        _ => {}
    }
}
/// The page has drawn its first frame: move its window behind the desktop icons and show it.
fn hang(app: &AppHandle, w: &WebviewWindow) {
    if !win::behind_icons(hwnd(w), win::screen_rect()) {
        let _ = w.destroy();
        let mut c = read_config(app);
        c["live"] = json!(false);
        let _ = save(app.clone(), c);
        let _ = app.emit_to("studio", "notice", "Windows did not let Screens draw behind the desktop icons, so the living wallpaper was turned off.");
        return;
    }
    set_running(w, true);
    let _ = app.emit_to("wall", "run", run_state(app));
}
#[tauri::command]
fn still(app: AppHandle, st: St, name: String, jpeg: String) -> Result<(), String> {
    let b = B64.decode(jpeg).map_err(|e| e.to_string())?;
    st.lock().unwrap().still = Some((name, b));
    picture(&app);
    Ok(())
}
/// The picture behind everything, by name. Tells the pages when it changes, because frosted panels show it.
fn picture(app: &AppHandle) {
    let now = { let st: St = app.state(); let x = st.lock().unwrap().still.as_ref().map(|s| format!("living:{}", s.0)); x }.unwrap_or_else(win::wallpaper);
    let changed = { let live: State<Mutex<Live>> = app.state(); let mut l = live.lock().unwrap(); let x = l.wall != now; l.wall = now; x };
    if !changed { return; }
    for l in PARTS {
        let awake = { let p: State<Mutex<Pages>> = app.state(); let x = !p.lock().unwrap().asleep.contains(l); x };
        if awake && app.get_webview_window(l).is_some() { sync(app, l); }
    }
}
fn restore_wallpaper(app: &AppHandle) {
    let f = dir(app).join("original-wallpaper.txt");
    if let Ok(p) = fs::read_to_string(&f) {
        let copy = dir(app).join("original-wallpaper.img");
        // Windows overwrites its own cached copy, so use ours in that case.
        let cached = p.contains(r"\Themes\") && copy.exists();
        win::set_wallpaper(if !cached && (p.is_empty() || PathBuf::from(&p).exists()) { p.clone() } else { copy.to_string_lossy().into_owned() }.as_str());
        let _ = fs::remove_file(f);
    }
}
fn undo_everything(app: &AppHandle) {
    living(app, false);
    taskbar(app, false);
    restore_wallpaper(app);
    let st: St = app.state();
    for (label, _) in st.lock().unwrap().reserved.drain() {
        if let Some(w) = app.get_webview_window(&label) { win::unreserve(hwnd(&w)); }
    }
}
fn open_studio(app: &AppHandle) {
    match app.get_webview_window("studio") {
        Some(w) => { let _ = w.show(); let _ = w.unminimize(); let _ = w.set_focus(); }
        None => open(app, "studio"),
    }
}
fn toggle_orbit(app: &AppHandle) {
    match app.get_webview_window("orbit") {
        Some(w) if w.is_visible().unwrap_or(false) => { let _ = w.hide(); rest(app, "orbit"); }
        // Still loading: `ready` shows it.
        Some(_) | None if { let p: State<Mutex<Pages>> = app.state(); let x = p.lock().unwrap().opening.contains("orbit"); x } => want_orbit(app),
        Some(w) => show_orbit(app, &w),
        None => { want_orbit(app); open(app, "orbit"); }
    }
}
fn want_orbit(app: &AppHandle) { let p: State<Mutex<Pages>> = app.state(); p.lock().unwrap().orbit_wanted = true; }
fn show_orbit(app: &AppHandle, w: &WebviewWindow) {
    let (Ok(c), Ok(s)) = (app.cursor_position(), w.outer_size()) else { return };
    let (mut x, mut y) = (c.x as i32 - s.width as i32 / 2, c.y as i32 - s.height as i32 / 2);
    if let Ok(Some(m)) = app.monitor_from_point(c.x, c.y) {
        let (p, z) = (m.position(), m.size());
        x = x.clamp(p.x, (p.x + z.width as i32 - s.width as i32).max(p.x));
        y = y.clamp(p.y, (p.y + z.height as i32 - s.height as i32).max(p.y));
    }
    let _ = w.set_position(PhysicalPosition::new(x, y));
    let slept = { let p: State<Mutex<Pages>> = app.state(); let x = p.lock().unwrap().asleep.contains("orbit"); x };
    wake(app, "orbit");
    if !slept { sync(app, "orbit"); }
    let _ = w.show();
    let _ = w.set_focus();
}

#[tauri::command]
fn load(app: AppHandle) -> Value { json!({ "config": read_config(&app), "pins": win::taskbar_pins() }) }

#[tauri::command]
fn save(app: AppHandle, config: Value) -> Result<(), String> {
    let old = read_config(&app);
    write_config(&app, &config)?;
    tell_all(&app, "config", config.clone());
    apply(&app, &old, &config);
    Ok(())
}
/// Write beside the file, then swap, so that a crash cannot leave half a config.
fn write_config(app: &AppHandle, config: &Value) -> Result<(), String> {
    let (f, t) = (dir(app).join("config.json"), dir(app).join("config.tmp"));
    fs::write(&t, serde_json::to_vec_pretty(config).unwrap_or_default()).and_then(|_| fs::rename(&t, &f)).map_err(|e| format!("Could not save settings: {e}"))
}
fn apply(app: &AppHandle, old: &Value, new: &Value) {
    let on = |v: &Value, k: &str| v[k].as_bool().unwrap_or(false);
    taskbar(app, on(new, "hideTaskbar"));
    if on(old, "autostart") != on(new, "autostart") && !win::autostart(on(new, "autostart")) && on(new, "autostart") {
        let _ = app.emit_to("studio", "notice", "Windows did not let Screens start by itself. Turn it on in Task Manager, under Startup apps.");
        let mut c = new.clone();
        c["autostart"] = json!(false);
        if write_config(app, &c).is_ok() { tell_all(app, "config", c); }
    }
    if on(old, "wallpaper") && !on(new, "wallpaper") { restore_wallpaper(app); }
    living(app, on(new, "live"));
    extras(app, new);
    preload(app, new);
}
/// Open or close the shelves and the pets to match the settings. Both are on unless switched off.
fn extras(app: &AppHandle, c: &Value) {
    // Share mode hides the recent files and the pets.
    let share = c["share"] == true;
    let any = ["games", "work", "recent"].iter().any(|k| c["shelves"][k] != false && !(share && *k == "recent"));
    let pets = !share && c["pets"].as_array().is_none_or(|p| !p.is_empty());
    for (label, on) in [("shelf", (c["shelfOn"] != false && any) || lone_clock(c)), ("pet", c["petOn"] != false && pets)] {
        match (on, app.get_webview_window(label)) {
            (true, None) => open(app, label),
            (false, Some(w)) => {
                let st: St = app.state();
                st.lock().unwrap().parts.remove(label);
                let _ = w.destroy();
            }
            _ => {}
        }
    }
}
/// A clock without its scene lies on the desktop, in the shelves' window.
fn lone_clock(c: &Value) -> bool { c["clock"] != false && c["clockFree"] == true && (c["live"] != true || c["parts"]["clock"].is_object()) }
/// Is the top part the Orbit one? It comes from the template unless that part has its own shape.
fn has_ring(c: &Value) -> bool {
    let own = &c["parts"]["top"]["layout"];
    (if own.is_string() { own } else { &c["layout"] }) == "orbit" && c["topOn"] != false && c["off"] != true
}
/// With the Orbit layout the app ring is the main way to open things, so have it ready.
fn preload(app: &AppHandle, c: &Value) {
    if has_ring(c) && app.get_webview_window("orbit").is_none() { open(app, "orbit"); }
}

/// The page says how big it is and where it belongs; sizes are in CSS pixels.
/// Returns [x, y, screen width, screen height] in CSS pixels, for lining up the frosted backdrop.
#[tauri::command]
fn place(app: AppHandle, w: WebviewWindow, st: St, width: f64, height: f64, anchor: String, reserve: f64) -> Result<[f64; 4], String> {
    let label = w.label().to_string();
    let kind = match label.as_str() { "bar" | "dock" => Kind::Edge, "pet" => Kind::Air, "shelf" => Kind::Desk, _ => return Err("This window cannot be placed".into()) };
    let e = |e: tauri::Error| e.to_string();
    let m = app.primary_monitor().map_err(e)?.ok_or("No screen found")?;
    let s = m.scale_factor();
    let (mx, my, mw, mh) = (m.position().x, m.position().y, m.size().width as i32, m.size().height as i32);
    let mut r = RECT { left: mx, top: my, right: mx + mw, bottom: my + mh };
    if let Some(t) = win::visible_taskbar_rect() {
        if t.right - t.left > t.bottom - t.top { if t.top <= my { r.top = t.bottom } else { r.bottom = t.top } }
        else if t.left <= mx { r.left = t.right } else { r.right = t.left }
    }
    if kind != Kind::Edge {
        // Windows treats a window that covers the whole screen as a fullscreen app, so stay one pixel short.
        r.top += 1;
        let rect = [r.left, r.top, r.right - r.left, r.bottom - r.top];
        win::move_to(hwnd(&w), rect[0], rect[1], rect[2], rect[3]);
        let mut c = st.lock().unwrap();
        let (cover, clear) = (c.cover, c.keep_clear);
        let fresh = !c.parts.contains_key(&label);
        let p = c.parts.entry(label.clone()).or_default();
        p.kind = kind; p.rect = rect; p.scale = s;
        let on = p.wanted(cover, clear);
        p.visible = on;
        drop(c);
        if fresh { through(&w, true); }
        if kind == Kind::Desk { win::above_desktop(hwnd(&w)); }
        if on { w.show().map_err(e)?; wake(&app, &label); } else { let _ = w.hide(); rest(&app, &label); }
        if kind == Kind::Desk { win::above_desktop(hwnd(&w)); }
        return Ok([(rect[0] - mx) as f64 / s, (rect[1] - my) as f64 / s, mw as f64 / s, mh as f64 / s]);
    }
    let px = |v: f64| (v * s).round() as i32;
    let (rw, rh) = (r.right - r.left, r.bottom - r.top);
    let (cw, ch) = (px(width).min(rw), px(height).min(rh));
    let mut c = st.lock().unwrap();
    if cw < 2 || ch < 2 {
        c.parts.remove(&label);
        if c.reserved.remove(&label).is_some() { win::unreserve(hwnd(&w)); }
        let _ = w.hide();
        drop(c);
        rest(&app, &label);
        return Ok([0.; 4]);
    }
    let (edge, rect) = match anchor.as_str() {
        "left" => (ABE_LEFT, [r.left, r.top, cw, rh]),
        "bottom" => (ABE_BOTTOM, [r.left, r.bottom - ch, rw, ch]),
        _ => (ABE_TOP, [r.left, r.top, rw, ch]),
    };
    let [x, y, ww, hh] = rect;
    win::move_to(hwnd(&w), x, y, ww, hh);
    let t = px(reserve);
    if t > 0 {
        let k = match edge {
            ABE_LEFT => [r.left, r.top, r.left + t, r.bottom],
            ABE_BOTTOM => [r.left, r.bottom - t, r.right, r.bottom],
            _ => [r.left, r.top, r.right, r.top + t],
        };
        if c.reserved.get(&label) != Some(&(edge, k)) {
            win::reserve(hwnd(&w), edge, RECT { left: k[0], top: k[1], right: k[2], bottom: k[3] }, !c.reserved.contains_key(&label));
            c.reserved.insert(label.clone(), (edge, k));
        }
    } else if c.reserved.remove(&label).is_some() { win::unreserve(hwnd(&w)); }
    c.keep_clear = c.reserved.len() > 0;
    let (cover, clear) = (c.cover, c.keep_clear);
    let fresh = !c.parts.contains_key(&label);
    let p = c.parts.entry(label.clone()).or_default();
    p.rect = rect; p.scale = s; p.edge = edge;
    if fresh { through(&w, true); }
    let on = p.wanted(cover, clear);
    if on != p.visible || fresh { p.visible = on; if on { w.show().map_err(e)?; } else { w.hide().map_err(e)?; } }
    drop(c);
    if on { wake(&app, &label); } else { rest(&app, &label); }
    Ok([(x - mx) as f64 / s, (y - my) as f64 / s, mw as f64 / s, mh as f64 / s])
}
/// Let the mouse reach whatever is behind this window, or not.
fn through(w: &WebviewWindow, on: bool) {
    let w2 = w.clone();
    let _ = w.run_on_main_thread(move || {
        let _ = w2.set_ignore_cursor_events(on);
        // Changing that rewrites the window's styles, so set ours again.
        win::never_activate(hwnd(&w2));
    });
}
#[tauri::command]
fn hits(w: WebviewWindow, st: St, rects: Vec<[f64; 4]>) {
    if let Some(p) = st.lock().unwrap().parts.get_mut(w.label()) { p.hits = rects; }
}
#[tauri::command]
fn command(app: AppHandle, what: String) { act(&app, &what) }

/// Follows the pointer: makes only the solid pieces clickable, and brings a hidden bar back
/// when the pointer rests on its edge of the screen.
fn follow(app: AppHandle) {
    let mut step = 25u64;
    let (mut ground, mut gaze) = (vec![], None);
    loop {
        thread::sleep(Duration::from_millis(step));
        doze(&app);
        let (x, y, down) = win::pointer();
        let mut todo = vec![];
        {
            let st: St = app.state();
            let mut c = st.lock().unwrap();
            let (cover, clear) = (c.cover, c.keep_clear);
            step = pace(cover, c.parts.values().any(|p| (p.kind == Kind::Edge || cover == win::Cover::None) && p.near(x, y)));
            for (l, p) in c.parts.iter_mut() {
                let hit = p.visible && p.hit(x, y);
                if hit != p.inside && !down { p.inside = hit; todo.push((l.clone(), Some(hit), None)); }
                if p.kind == Kind::Edge && cover == win::Cover::Maximized && !clear {
                    p.dwell = if !p.visible && !down && p.at_edge(x, y) { p.dwell + 1 } else { 0 };
                    if p.dwell as u64 * 25 >= 250 { p.peek = true; p.away = 0; }
                    p.away = if p.inside || p.at_edge(x, y) || down { 0 } else { p.away + 1 };
                    if p.away as u64 * 25 >= 600 { p.peek = false; }
                } else { p.peek = false; p.away = 0; }
                let on = p.wanted(cover, clear);
                if on != p.visible { p.visible = on; todo.push((l.clone(), None, Some(on))); }
            }
        }
        // Pets walk along the top of the dock, and watch the pointer when it comes close.
        let pet = { let st: St = app.state(); let c = st.lock().unwrap(); c.parts.get("pet").filter(|p| p.visible).map(|p| (footing(p, c.parts.get("dock")), p.near(x, y).then(|| p.local(x, y)))) };
        match pet {
            Some((g, z)) => {
                if g != ground { ground = g; let _ = app.emit_to("pet", "ground", &ground); }
                if z != gaze { gaze = z; let _ = app.emit_to("pet", "gaze", gaze); }
            }
            None => ground = vec![[-1.; 4]],
        }
        for (l, inside, show) in todo {
            let Some(w) = app.get_webview_window(&l) else { continue };
            if let Some(i) = inside { through(&w, !i); let _ = app.emit_to(l.as_str(), "pointer", i); }
            if let Some(on) = show { let _ = if on { wake(&app, &l); w.show() } else { rest(&app, &l); w.hide() }; }
        }
    }
}

/// The solid pieces of a dock at the bottom of the screen, as the pets' window sees them.
fn footing(pet: &Part, dock: Option<&Part>) -> Vec<[f64; 4]> {
    dock.filter(|d| d.visible && d.edge == ABE_BOTTOM).map(|d| d.hits.iter().map(|h| { let [x, y] = pet.local(d.rect[0], d.rect[1]); [x + h[0], y + h[1], h[2], h[3]] }).collect()).unwrap_or_default()
}

/// Milliseconds until the next look at the pointer.
fn pace(cover: win::Cover, near: bool) -> u64 {
    match (cover, near) { (win::Cover::Full, _) => 250, (_, true) => 25, _ => 100 }
}

#[tauri::command(async)]
fn icon(target: String) -> Option<String> { win::com_init(); win::icon_png(&target).map(|b| format!("data:image/png;base64,{}", B64.encode(b))) }
#[tauri::command(async)]
fn cover(target: String) -> Option<String> { win::com_init(); shelves::cover(&target) }
#[tauri::command(async)]
fn shelves() -> shelves::Shelves { win::com_init(); shelves::load() }
#[tauri::command(async)]
fn apps() -> Vec<shelves::Item> { win::com_init(); shelves::apps() }
#[tauri::command(async)]
fn pick(w: WebviewWindow, folder: bool) -> Option<shelves::Item> { win::pick(hwnd(&w).0 as isize, folder) }
#[tauri::command]
fn reveal(target: String) { win::reveal(&target) }
#[tauri::command]
fn play(app: AppHandle, what: String) { let _ = app.emit_to("pet", "play", what); }
#[tauri::command]
fn focus(hwnd: isize) { win::focus(hwnd) }
#[tauri::command]
fn minimize(hwnd: isize) { win::minimize(hwnd) }
#[tauri::command]
fn close(hwnd: isize) { win::close(hwnd) }
#[tauri::command]
fn launch(target: String) -> Result<(), String> { win::launch(&target) }
#[tauri::command]
fn start_menu() { win::start_menu() }
#[tauri::command(async)]
fn media(what: String) { win::com_init(); win::media_do(&what) }
#[tauri::command(async)]
fn volume(value: u32) { win::com_init(); win::set_volume(value) }
#[tauri::command]
fn studio(app: AppHandle) { open_studio(&app) }
#[tauri::command]
fn orbit(app: AppHandle) { toggle_orbit(&app) }
#[tauri::command]
fn quit(app: AppHandle) { app.exit(0) }

#[tauri::command(async)]
fn wallpaper(app: AppHandle, jpeg: String) -> Result<(), String> {
    paint(&app, jpeg).inspect_err(|e| { let _ = app.emit_to("studio", "notice", e); })
}
fn paint(app: &AppHandle, jpeg: String) -> Result<(), String> {
    let b = B64.decode(jpeg).map_err(|e| e.to_string())?;
    let d = dir(app);
    let now = win::wallpaper();
    if !d.join("original-wallpaper.txt").exists() {
        if !now.is_empty() { fs::copy(&now, d.join("original-wallpaper.img")).map_err(|e| format!("Could not back up your wallpaper, so it was left alone: {e}"))?; }
        fs::write(d.join("original-wallpaper.txt"), &now).map_err(|e| e.to_string())?;
    }
    // Windows ignores a new picture under the same name, so alternate between two.
    let f = d.join(if now.ends_with("wall-a.jpg") { "wall-b.jpg" } else { "wall-a.jpg" });
    fs::write(&f, b).map_err(|e| e.to_string())?;
    win::set_wallpaper(&f.to_string_lossy());
    Ok(())
}
/// A small blurred copy of the wallpaper: the backdrop for frosted panels.
#[tauri::command(async)]
fn backdrop(app: AppHandle) -> Option<String> {
    let living = { let st: St = app.state(); let x = st.lock().unwrap().still.as_ref().map(|s| s.1.clone()); x };
    let b = match living { Some(b) => b, None => fs::read(win::wallpaper()).ok()? };
    let img = image::load_from_memory(&b).ok()?.thumbnail(240, 240).blur(5.);
    let mut out = std::io::Cursor::new(vec![]);
    img.to_rgb8().write_to(&mut out, image::ImageFormat::Jpeg).ok()?;
    Some(format!("data:image/jpeg;base64,{}", B64.encode(out.into_inner())))
}

fn settle(since: Duration) -> Duration { Duration::from_millis(250).saturating_sub(since).max(Duration::from_millis(60)) }

fn rehang(app: &AppHandle, w: WebviewWindow) {
    let a = app.clone();
    let _ = app.run_on_main_thread(move || hang(&a, &w));
}
/// Waits for Windows to report a change. A slow round every 3 seconds reads what has no event
/// (processor, memory, battery) and catches anything that was missed.
fn watch(app: AppHandle) {
    const ROUND: Duration = Duration::from_secs(3);
    win::com_init();
    let (tx, rx) = mpsc::channel();
    let t = tx.clone();
    thread::spawn(move || win::listen(t));
    let mut volume = win::VolumeWatch::new(tx.clone());
    let mut player = win::MediaWatch::new(tx.clone()).ok();
    let (mut names, mut cpu, mut screen, mut tray) = (win::Names::default(), win::Cpu::default(), None, win::tray().map(|h| h.0 as isize));
    let mut play = Value::Null;
    let mut opened = shelves::recent_stamp();
    let (mut next, mut rounds, mut seen) = (Instant::now(), 0u32, Instant::now());
    loop {
        let mut woke = vec![];
        // The wallpaper stands still while nobody is there, so notice soon when they are back.
        let nap = if play["clock"] == true && app.get_webview_window("wall").is_some() { Duration::from_millis(500) } else { ROUND };
        if let Ok(w) = rx.recv_timeout(next.saturating_duration_since(Instant::now()).min(nap)) {
            woke.push(w);
            // One action raises a burst of events; let it settle and look once. Some programs change
            // their title many times a second, so never look more than four times a second.
            thread::sleep(settle(seen.elapsed()));
            woke.extend(rx.try_iter());
        }
        let round = Instant::now() >= next;
        if round { next = Instant::now() + ROUND; rounds = rounds.wrapping_add(1); }
        let has = |w| woke.contains(&w);
        let live: State<Mutex<Live>> = app.state();

        if round || has(win::Wake::Windows) {
            seen = Instant::now();
            let (now, cover, hidden) = win::windows_open(&mut names);
            let changed = { let mut l = live.lock().unwrap(); let x = l.apps != now; if x { l.apps = now.clone(); } x };
            if changed { tell(&app, "apps", now); }
            let st: St = app.state();
            let mut c = st.lock().unwrap();
            let mut again = false;
            if c.taskbar.is_some() {
                let t = win::tray().map(|h| h.0 as isize);
                if t != tray { win::hide_taskbar(); c.reserved.clear(); again = true; }
                tray = t;
                win::keep_hidden();
            }
            // `follow` shows and hides the parts to match.
            c.cover = cover;
            c.hidden = hidden;
            drop(c);
            if let Some(w) = app.get_webview_window("shelf").filter(|w| win::shown(hwnd(w))) { win::above_desktop(hwnd(&w)); }
            if again { tell_all(&app, "relayout", Value::Null); }
        }
        let full = { let st: St = app.state(); let x = st.lock().unwrap().cover == win::Cover::Full; x };
        if (round || has(win::Wake::Volume)) && !full {
            volume.follow_current();
            let s = win::stats(&mut cpu, live.lock().unwrap().stats.cpu, round);
            let changed = { let mut l = live.lock().unwrap(); let x = l.stats != s; l.stats = s.clone(); x };
            if changed { tell(&app, "stats", s); }
        }
        // Players that start after Screens, or a missed event: look again now and then.
        if player.is_none() && rounds % 10 == 0 && round { player = win::MediaWatch::new(tx.clone()).ok(); }
        if let Some(p) = &mut player {
            let slow = round && rounds % 5 == 1;
            if has(win::Wake::Session) || slow { p.follow_current(); }
            if has(win::Wake::Session) || has(win::Wake::Media) || slow {
                let old = live.lock().unwrap().media.clone();
                let m = p.read(old.as_ref());
                if m != old { live.lock().unwrap().media = m.clone(); tell(&app, "media", m); }
            }
        }
        if round && !full {
            picture(&app);
            if rounds > 2 { extras(&app, &read_config(&app)); }
            if app.get_webview_window("shelf").is_some() {
                let s = shelves::recent_stamp();
                if s != opened { opened = s; let a = app.clone(); thread::spawn(move || { win::com_init(); let _ = a.emit_to("shelf", "shelves", shelves::load()); }); }
            }
            let z = app.primary_monitor().ok().flatten().map(|m| (*m.size(), m.scale_factor().to_bits(), *m.position()));
            if z != screen { let first = screen.is_none(); screen = z; if !first { tell_all(&app, "relayout", Value::Null); if let Some(w) = app.get_webview_window("wall") { rehang(&app, w); } } }
            // Explorer takes the wallpaper window with it when it restarts.
            if rounds > 3 && read_config(&app)["live"] == true {
                match app.get_webview_window("wall") {
                    Some(w) if win::shown(hwnd(&w)) && !win::on_desktop(hwnd(&w)) => rehang(&app, w),
                    Some(_) => {}
                    None => open(&app, "wall"),
                }
            }
        }
        let p = run_state(&app);
        if p != play { play = p.clone(); if app.get_webview_window("wall").is_some() { let _ = app.emit_to("wall", "run", p); } }
    }
}

/// Writes down what the Windows calls return. Opens Notepad and hides the taskbar for a moment.
fn selftest(file: &str) {
    win::com_init();
    // Turned on and off again, but only if it was off.
    let startup = (win::starts_with_windows() == Some(false)).then(|| { let on = win::autostart(true); let is = win::starts_with_windows(); win::autostart(false); json!([on, is, win::starts_with_windows()]) });
    let (tx, rx) = mpsc::channel();
    let t = tx.clone();
    thread::spawn(move || win::listen(t));
    thread::sleep(Duration::from_millis(300));
    while rx.try_recv().is_ok() {}
    let _ = win::launch("notepad.exe");
    thread::sleep(Duration::from_millis(1500));
    let events = rx.try_iter().count();
    win::VolumeWatch::new(tx.clone()).follow_current();
    let mut cpu = win::Cpu::default();
    let _ = win::stats(&mut cpu, 0, true);
    thread::sleep(Duration::from_millis(400));
    let state = win::taskbar_state();
    win::hide_taskbar();
    let hidden = win::visible_taskbar_rect().is_none();
    win::restore_taskbar(state);
    let (wins, cover, covered) = win::windows_open(&mut Default::default());
    let r = json!({ "packaged": win::packaged(), "package_folder": win::package_folder(), "starts_with_windows": startup, "at_sign_in": win::started_at_sign_in(), "shelves": shelves::load(), "apps": shelves::apps().len(), "desktop": win::desktop_test(), "events": events, "stats": win::stats(&mut cpu, 0, true), "taskbar_state": state, "hidden": hidden, "state_after": win::taskbar_state(), "windows": wins, "pins": win::taskbar_pins(),
        "explorer_icon_bytes": win::icon_png(r"C:\Windows\explorer.exe").map(|b| b.len()), "media": win::MediaWatch::new(tx).ok().and_then(|m| m.read(None)).is_some(), "wallpaper": win::wallpaper(), "cover": cover, "desktop_hidden": covered, "dark": win::dark(), "pointer": win::pointer() });
    let _ = fs::write(file, serde_json::to_vec_pretty(&r).unwrap());
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    match a.get(1).map(String::as_str) {
        Some("--watchdog") => return win::watchdog(a.get(2).and_then(|x| x.parse().ok()).unwrap_or(0), a.get(3).and_then(|x| x.parse().ok()).unwrap_or(0)),
        Some("--selftest") => return selftest(a.get(2).map_or("screens-selftest.json", String::as_str)),
        _ => {}
    }
    if win::old_app_running() {
        return win::message("Facet, the earlier version of Screens, is still running. Quit it from its icon near the clock, then open Screens again. If your taskbar is hidden, press Ctrl+Alt+T first.");
    }
    let quiet = a.iter().any(|x| x == "--quiet") || win::started_at_sign_in();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| open_studio(app)))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(Mutex::new(Changed::default()))
        .manage(Mutex::new(Pages::default()))
        .manage(Mutex::new(Live::default()))
        .invoke_handler(tauri::generate_handler![load, ready, save, place, hits, command, icon, focus, minimize, close, launch, start_menu, media, volume, studio, orbit, quit, wallpaper, still, backdrop, cover, shelves, apps, pick, reveal, play])
        .on_window_event(|w, e| match e {
            // Closing the style window really closes it, which gives its memory back.
            WindowEvent::CloseRequested { api, .. } if w.label() != "studio" => { api.prevent_close(); let _ = w.hide(); }
            WindowEvent::Focused(false) if w.label() == "orbit" => { let _ = w.hide(); rest(w.app_handle(), "orbit"); }
            _ => {}
        })
        .setup(move |app| {
            let h = app.handle().clone();
            let d = dir(&h);
            let old = app_data(&h);
            // A Store package starts from the settings of the downloaded version, if there was one.
            let moved = (win::packaged() && bring_settings(&old, &d)) || bring_settings(&old.with_file_name("app.facet.desktop"), &d);
            if moved && !win::packaged() && read_config(&h)["autostart"] == true { win::autostart(true); }
            if let Some(on) = win::starts_with_windows() {
                let mut c = read_config(&h);
                if c.is_object() && c["autostart"].as_bool().unwrap_or(false) != on { c["autostart"] = json!(on); let _ = write_config(&h, &c); }
            }
            if let Some(w) = app.get_webview_window("bar") {
                let h = h.clone();
                win::on_leave(hwnd(&w), move |only_us| if only_us { undo_everything(&h) } else { taskbar(&h, false) });
            }
            for l in ["bar", "dock"] { if let Some(w) = app.get_webview_window(l) { win::never_activate(hwnd(&w)); } }
            let item = |id: &str, t: &str| MenuItem::with_id(app, id, t, true, None::<&str>);
            let menu = Menu::with_items(app, &[&item("studio", "Choose a style")?, &item("next", "Next style")?, &item("taskbar", "Windows taskbar on or off")?, &item("parts", "Bar and dock on or off")?, &item("share", "Share mode on or off")?, &item("quit", "Quit and restore Windows")?])?;
            let mut t = TrayIconBuilder::new().menu(&menu).tooltip("Screens").on_menu_event(|app, e| act(app, e.id().as_ref()));
            if let Some(i) = app.default_window_icon() { t = t.icon(i.clone()); }
            t.build(app)?;
            for (keys, what) in [("ctrl+alt+s", "studio"), ("ctrl+alt+right", "next"), ("ctrl+alt+left", "prev"), ("ctrl+alt+space", "orbit"), ("ctrl+alt+t", "taskbar"), ("ctrl+alt+b", "parts"), ("ctrl+alt+h", "share")] {
                // Another program may already own a shortcut; the rest still work.
                let _ = app.global_shortcut().on_shortcut(keys, move |app, _, e| if e.state() == ShortcutState::Pressed { act(app, what) });
            }
            let c = read_config(&h);
            taskbar(&h, c["hideTaskbar"].as_bool().unwrap_or(false));
            if c.is_null() || !quiet { open_studio(&h); }
            living(&h, c["live"] == true);
            extras(&h, &c);
            preload(&h, &c);
            let h2 = h.clone();
            thread::spawn(move || follow(h2));
            thread::spawn(move || watch(h));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Screens could not start");
    app.run(|app, e| if let RunEvent::Exit = e { undo_everything(app) });
}
fn act(app: &AppHandle, what: &str) {
    match what {
        "studio" => open_studio(app),
        "orbit" => toggle_orbit(app),
        "quit" => app.exit(0),
        // Done here and not in a page, so that this way back always works.
        "taskbar" => flip(app, "hideTaskbar"),
        "parts" => flip(app, "off"),
        "share" => flip(app, "share"),
        // The pages own the list of presets, and the bar is the one that always exists.
        _ => { wake(app, "bar"); rest(app, "bar"); let _ = app.emit_to("bar", "do", what); }
    }
}
fn flip(app: &AppHandle, key: &str) {
    let mut c = read_config(app);
    if !c.is_object() { c = json!({}); }
    c[key] = json!(!c[key].as_bool().unwrap_or(false));
    let _ = save(app.clone(), c);
}

#[cfg(test)]
mod tests {
    use super::*;
    use win::Cover::*;
    fn part() -> Part { Part { rect: [0, 0, 1920, 400], scale: 1.25, hits: vec![[600., 10., 200., 40.]], edge: ABE_TOP, ..Default::default() } }
    #[test]
    fn only_solid_pieces_take_the_mouse() {
        let p = part();
        assert!(p.hit(800, 30));
        assert!(!p.hit(800, 200) && !p.hit(100, 30));
    }
    #[test]
    fn edge_wakes_only_where_the_part_is() {
        let p = part();
        assert!(p.at_edge(800, 0));
        assert!(!p.at_edge(100, 0) && !p.at_edge(800, 20));
    }
    #[test]
    fn looks_often_only_when_the_pointer_is_close() {
        let p = part();
        assert!(p.near(800, 200) && !p.near(800, 900) && !p.near(100, 0));
        assert_eq!((pace(None, true), pace(None, false), pace(Full, true)), (25, 100, 250));
    }
    #[test]
    fn chatty_programs_are_throttled() {
        let ms = Duration::from_millis;
        assert_eq!((settle(ms(5000)), settle(ms(100)), settle(ms(0))), (ms(60), ms(150), ms(250)));
    }
    #[test]
    fn settings_move_over_once() {
        let t = std::env::temp_dir().join(format!("screens-test-{}", std::process::id()));
        let (old, new) = (t.join("old"), t.join("new"));
        fs::create_dir_all(&old).unwrap();
        fs::create_dir_all(&new).unwrap();
        assert!(!bring_settings(&old, &new));
        fs::write(old.join("config.json"), "{\"saved\":[1]}").unwrap();
        assert!(bring_settings(&old, &new));
        assert_eq!(fs::read_to_string(new.join("config.json")).unwrap(), "{\"saved\":[1]}");
        fs::write(new.join("config.json"), "{}").unwrap();
        assert!(!bring_settings(&old, &new) && fs::read_to_string(new.join("config.json")).unwrap() == "{}");
        let _ = fs::remove_dir_all(t);
    }
    #[test]
    fn pets_and_shelves_know_their_place() {
        let kind = |kind| Part { kind, ..part() };
        assert!(kind(Kind::Desk).wanted(Maximized, false) && kind(Kind::Air).wanted(None, false) && !kind(Kind::Air).wanted(Maximized, true));
        assert!(!kind(Kind::Air).at_edge(800, 0));
        let dock = Part { rect: [0, 900, 1920, 180], scale: 1.25, hits: vec![[600., 40., 300., 80.]], edge: ABE_BOTTOM, visible: true, ..Default::default() };
        assert_eq!(footing(&part(), Some(&dock)), vec![[600., 760., 300., 80.]]);
        assert!(footing(&part(), Some(&Part { visible: false, ..dock })).is_empty());
    }
    #[test]
    fn parts_can_differ_from_the_template() {
        assert!(has_ring(&json!({ "layout": "orbit" })) && !has_ring(&json!({ "layout": "orbit", "topOn": false })) && !has_ring(&json!({ "layout": "orbit", "off": true })));
        assert!(has_ring(&json!({ "layout": "dock", "parts": { "top": { "layout": "orbit" } } })) && !has_ring(&json!({ "layout": "orbit", "parts": { "top": { "layout": "notch" } } })));
        assert!(!lone_clock(&json!({})) && !lone_clock(&json!({ "clock": true, "live": true, "clockFree": true })));
        assert!(lone_clock(&json!({ "clockFree": true })) && lone_clock(&json!({ "clockFree": true, "live": true, "parts": { "clock": { "scene": "sea" } } })));
    }
    #[test]
    fn steps_aside() {
        let mut p = part();
        assert!(p.wanted(None, false) && !p.wanted(Maximized, false) && p.wanted(Maximized, true) && !p.wanted(Full, true));
        p.peek = true;
        assert!(p.wanted(Maximized, false) && !p.wanted(Full, false));
    }
}
