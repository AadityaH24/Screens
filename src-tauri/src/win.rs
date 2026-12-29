//! Everything that talks to Windows directly.
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::Serialize;
use serde_json::{json, Value};
use std::{cell::{Cell, RefCell}, ffi::OsStr, os::windows::ffi::OsStrExt, path::Path, sync::{atomic::{AtomicU8, Ordering::Relaxed}, mpsc::Sender, Mutex}};
use windows::{
    core::*,
    ApplicationModel::{Activation::ActivationKind, AppInstance, StartupTask, StartupTaskState},
    Foundation::TypedEventHandler,
    Media::Control::*,
    Storage::Streams::DataReader,
    Win32::{
        Foundation::*,
        Graphics::{Dwm::*, Gdi::*},
        Media::Audio::{Endpoints::{IAudioEndpointVolume, IAudioEndpointVolumeCallback, IAudioEndpointVolumeCallback_Impl}, *},
        Storage::{EnhancedStorage::PKEY_AppUserModel_ID, FileSystem::*, Packaging::Appx::GetCurrentPackageFullName},
        System::{Com::*, Recovery::*, Power::*, Registry::*, RemoteDesktop::*, SystemInformation::*, Threading::*},
        UI::{
            Accessibility::*,
            Input::KeyboardAndMouse::*,
            Shell::{PropertiesSystem::*, *},
            WindowsAndMessaging::*,
        },
    },
};

pub fn wide(s: impl AsRef<OsStr>) -> Vec<u16> {
    s.as_ref().encode_wide().chain([0]).collect()
}
fn from_wide(b: &[u16]) -> String {
    String::from_utf16_lossy(&b[..b.iter().position(|c| *c == 0).unwrap_or(b.len())])
}
pub fn com_init() {
    unsafe { let _ = CoInitializeEx(None, COINIT_MULTITHREADED); }
}

// ---------- the Windows taskbar ----------

pub fn tray() -> Option<HWND> {
    unsafe { FindWindowW(w!("Shell_TrayWnd"), None).ok().filter(|h| !h.is_invalid()) }
}
fn trays() -> Vec<HWND> {
    let mut v: Vec<HWND> = tray().into_iter().collect();
    let mut last = None;
    while let Ok(h) = unsafe { FindWindowExW(None, last, w!("Shell_SecondaryTrayWnd"), None) } {
        if h.is_invalid() || v.contains(&h) { break; }
        v.push(h);
        last = Some(h);
    }
    v
}
fn appbar(hwnd: HWND) -> APPBARDATA {
    APPBARDATA { cbSize: size_of::<APPBARDATA>() as u32, hWnd: hwnd, ..Default::default() }
}
pub fn taskbar_state() -> u32 {
    unsafe { SHAppBarMessage(ABM_GETSTATE, &mut appbar(HWND::default())) as u32 }
}
fn set_taskbar_state(state: u32) {
    if let Some(h) = tray() {
        let mut d = appbar(h);
        d.lParam = LPARAM(state as isize);
        unsafe { SHAppBarMessage(ABM_SETSTATE, &mut d); }
    }
}
/// Auto-hide first, so that Windows gives the space back, then hide the window itself.
pub fn hide_taskbar() {
    set_taskbar_state(ABS_AUTOHIDE);
    keep_hidden();
}
pub fn keep_hidden() {
    for h in trays() {
        unsafe { if IsWindowVisible(h).as_bool() { let _ = ShowWindow(h, SW_HIDE); } }
    }
}
pub fn restore_taskbar(state: u32) {
    for h in trays() { unsafe { let _ = ShowWindow(h, SW_SHOWNA); } }
    set_taskbar_state(state);
}
/// Space a visible, always-shown taskbar takes from the primary monitor.
pub fn visible_taskbar_rect() -> Option<RECT> {
    let h = tray()?;
    unsafe {
        if !IsWindowVisible(h).as_bool() || taskbar_state() & ABS_AUTOHIDE != 0 { return None; }
        let mut r = RECT::default();
        GetWindowRect(h, &mut r).ok()?;
        Some(r)
    }
}
/// Runs as a second, tiny process: if Screens dies for any reason, the taskbar comes back.
pub fn watchdog(pid: u32, state: u32) {
    unsafe {
        if let Ok(p) = OpenProcess(PROCESS_SYNCHRONIZE, false, pid) {
            WaitForSingleObject(p, INFINITE);
            let _ = CloseHandle(p);
        }
    }
    restore_taskbar(state);
}

// ---------- reserving screen space ----------

pub fn reserve(hwnd: HWND, edge: u32, rect: RECT, fresh: bool) {
    let mut d = appbar(hwnd);
    unsafe {
        if fresh {
            d.uCallbackMessage = WM_APP + 71;
            SHAppBarMessage(ABM_NEW, &mut d);
        }
        d.uEdge = edge;
        d.rc = rect;
        SHAppBarMessage(ABM_QUERYPOS, &mut d);
        // Windows may push the edge inwards; keep our thickness when it does.
        let (w, h) = (rect.right - rect.left, rect.bottom - rect.top);
        match edge {
            ABE_TOP => d.rc.bottom = d.rc.top + h,
            ABE_BOTTOM => d.rc.top = d.rc.bottom - h,
            _ => d.rc.right = d.rc.left + w,
        }
        SHAppBarMessage(ABM_SETPOS, &mut d);
    }
}
pub fn unreserve(hwnd: HWND) {
    unsafe { SHAppBarMessage(ABM_REMOVE, &mut appbar(hwnd)); }
}
/// Clicking the bar or dock must not take focus from the window being used.
pub fn never_activate(hwnd: HWND) {
    unsafe {
        let s = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, s | (WS_EX_NOACTIVATE.0 | WS_EX_TOOLWINDOW.0) as isize);
    }
}

// ---------- behind the desktop icons ----------

fn child(parent: Option<HWND>, after: Option<HWND>, class: PCWSTR) -> Option<HWND> {
    unsafe { FindWindowExW(parent, after, class, None).ok().filter(|h| !h.is_invalid()) }
}
/// Where a wallpaper window goes. Windows 11 24H2 keeps the icons and the picture inside Progman, and our
/// window slots in between. Older versions have a separate window for the picture, and ours goes inside it.
pub enum Desk { Between { progman: HWND, icons: HWND }, Inside(HWND) }
pub fn desk() -> Option<Desk> {
    unsafe {
        let progman = FindWindowW(w!("Progman"), None).ok().filter(|h| !h.is_invalid())?;
        // Asks Explorer to draw the wallpaper apart from the icons. It does nothing the second time.
        SendMessageTimeoutW(progman, 0x052C, WPARAM(0xD), LPARAM(1), SMTO_NORMAL, 1000, None);
        if GetWindowLongPtrW(progman, GWL_EXSTYLE) as u32 & WS_EX_NOREDIRECTIONBITMAP.0 != 0 {
            if let Some(icons) = child(Some(progman), None, w!("SHELLDLL_DefView")) { return Some(Desk::Between { progman, icons }); }
        }
        let mut top = None;
        while let Some(h) = child(None, top, w!("WorkerW")) {
            if child(Some(h), None, w!("SHELLDLL_DefView")).is_some() { return child(None, Some(h), w!("WorkerW")).map(Desk::Inside); }
            top = Some(h);
        }
        None
    }
}
/// Put a window behind the desktop icons, covering `r` (screen pixels).
pub fn behind_icons(hwnd: HWND, r: RECT) -> bool {
    let Some(d) = desk() else { return false };
    let (parent, below) = match d { Desk::Between { progman, icons } => (progman, icons), Desk::Inside(w) => (w, HWND_TOP) };
    unsafe {
        let s = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
        SetWindowLongPtrW(hwnd, GWL_STYLE, ((s & !WS_POPUP.0) | WS_CHILD.0) as isize);
        let x = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ((x & !WS_EX_APPWINDOW.0) | WS_EX_LAYERED.0 | WS_EX_NOACTIVATE.0 | WS_EX_TOOLWINDOW.0) as isize);
        let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);
        if GetParent(hwnd).ok() != Some(parent) && SetParent(hwnd, Some(parent)).is_err() { return false; }
        let mut p = [POINT { x: r.left, y: r.top }];
        MapWindowPoints(None, Some(parent), &mut p);
        let ok = SetWindowPos(hwnd, Some(below), p[0].x, p[0].y, r.right - r.left, r.bottom - r.top, SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW).is_ok();
        // Explorer's own picture has to stay underneath ours.
        if let Desk::Between { progman, .. } = d {
            if let Some(w) = child(Some(progman), None, w!("WorkerW")) { let _ = SetWindowPos(w, Some(HWND_BOTTOM), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE); }
        }
        ok
    }
}
/// Explorer makes a new desktop when it restarts or changes its layout; ours has to follow it.
pub fn on_desktop(hwnd: HWND) -> bool {
    unsafe {
        let Ok(p) = GetParent(hwnd) else { return false };
        let mut c = [0u16; 32];
        GetClassNameW(p, &mut c);
        IsWindow(Some(p)).as_bool() && matches!(from_wide(&c).as_str(), "Progman" | "WorkerW")
    }
}
/// Older Windows keeps the last frame of a removed wallpaper window on screen until it is told to redraw.
pub fn redraw_desktop() {
    if let Some(Desk::Inside(_)) = desk() { unsafe { let _ = SystemParametersInfoW(SPI_SETDESKWALLPAPER, 0, None, SPIF_UPDATEINIFILE); } }
}
/// For the self-test: does a plain window end up on the desktop?
pub fn desktop_test() -> Value {
    unsafe {
        let Ok(h) = CreateWindowExW(WINDOW_EX_STYLE(0), w!("STATIC"), None, WS_POPUP, 0, 0, 50, 50, None, None, None, None) else { return Value::Null };
        let hung = behind_icons(h, screen_rect());
        let mut r = RECT::default();
        let _ = GetWindowRect(h, &mut r);
        let s = screen_rect();
        let v = json!({ "between_icons_and_picture": matches!(desk(), Some(Desk::Between { .. })), "hung": hung, "on_desktop": on_desktop(h), "visible": shown(h), "covers_screen": r == s });
        let _ = DestroyWindow(h);
        v
    }
}
pub fn shown(hwnd: HWND) -> bool { unsafe { IsWindowVisible(hwnd).as_bool() } }
pub fn screen_rect() -> RECT { primary_rects().0 }

// ---------- open windows ----------

#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct Win { pub hwnd: isize, pub title: String, pub key: String, pub name: String, pub focused: bool, pub minimized: bool }

fn exe_of(pid: u32) -> Option<String> {
    unsafe {
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let (mut b, mut n) = ([0u16; 1024], 1024u32);
        let r = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(b.as_mut_ptr()), &mut n);
        let _ = CloseHandle(p);
        r.ok().map(|_| String::from_utf16_lossy(&b[..n as usize]))
    }
}
fn aumid(h: HWND) -> Option<String> {
    unsafe {
        let s: IPropertyStore = SHGetPropertyStoreForWindow(h).ok()?;
        let v = s.GetValue(&PKEY_AppUserModel_ID).ok()?.to_string();
        (!v.is_empty()).then_some(v)
    }
}
/// The name an exe gives itself ("Google Chrome"), falling back to its file name.
fn exe_name(path: &str) -> String {
    let stem = || Path::new(path).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    unsafe {
        let p = wide(path);
        let n = GetFileVersionInfoSizeW(PCWSTR(p.as_ptr()), None);
        if n == 0 { return stem(); }
        let mut b = vec![0u8; n as usize];
        if GetFileVersionInfoW(PCWSTR(p.as_ptr()), None, n, b.as_mut_ptr() as _).is_err() { return stem(); }
        let (mut ptr, mut len) = (std::ptr::null_mut(), 0u32);
        if !VerQueryValueW(b.as_ptr() as _, w!("\\VarFileInfo\\Translation"), &mut ptr, &mut len).as_bool() || len < 4 { return stem(); }
        let t = std::slice::from_raw_parts(ptr as *const u16, 2);
        let q = wide(format!("\\StringFileInfo\\{:04x}{:04x}\\FileDescription", t[0], t[1]));
        if !VerQueryValueW(b.as_ptr() as _, PCWSTR(q.as_ptr()), &mut ptr, &mut len).as_bool() || len < 2 { return stem(); }
        let s = from_wide(std::slice::from_raw_parts(ptr as *const u16, len as usize)).trim().to_string();
        if s.is_empty() { stem() } else { s }
    }
}

#[derive(Default)]
pub struct Names(std::collections::HashMap<String, String>);

/// How much of the main screen other apps are asking for.
#[derive(Clone, Copy, PartialEq, PartialOrd, Eq, Ord, Debug, Default, Serialize)]
pub enum Cover { #[default] None, Maximized, Full }

pub fn covering(r: RECT, screen: RECT, zoomed: bool, top: bool) -> Cover {
    if zoomed { return Cover::Maximized; }
    let whole = r.left <= screen.left && r.top <= screen.top && r.right >= screen.right && r.bottom >= screen.bottom;
    if top && whole { Cover::Full } else { Cover::None }
}
/// Do these windows together hide the desktop? Looks at the middle of 40 by 24 tiles and lets a few show through,
/// so that a narrow gap between two windows does not count.
pub fn hides(area: RECT, windows: &[RECT]) -> bool {
    const X: i32 = 40;
    const Y: i32 = 24;
    let (w, h) = (area.right - area.left, area.bottom - area.top);
    if w <= 0 || h <= 0 { return false; }
    let under = |i: i32| {
        let (x, y) = (area.left + w * (2 * (i % X) + 1) / (2 * X), area.top + h * (2 * (i / X) + 1) / (2 * Y));
        windows.iter().any(|r| x >= r.left && x < r.right && y >= r.top && y < r.bottom)
    };
    (0..X * Y).filter(|i| under(*i)).count() as i32 * 100 >= X * Y * 95
}
/// Where a window can be seen, without the invisible border that Windows puts around it.
/// Nothing if the desktop may shine through.
unsafe fn solid_rect(h: HWND, ex: u32) -> Option<RECT> {
    if ex & WS_EX_TRANSPARENT.0 != 0 || IsIconic(h).as_bool() { return None; }
    if ex & WS_EX_LAYERED.0 != 0 {
        let (mut alpha, mut how) = (0u8, LAYERED_WINDOW_ATTRIBUTES_FLAGS::default());
        GetLayeredWindowAttributes(h, None, Some(&mut alpha), Some(&mut how)).ok()?;
        if how != LWA_ALPHA || alpha < 255 { return None; }
    }
    let mut r = RECT::default();
    DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r as *mut _ as _, size_of::<RECT>() as u32).or_else(|_| GetWindowRect(h, &mut r)).ok()?;
    Some(r)
}
/// The main screen, and the part of it that taskbars and docks leave free.
fn primary_rects() -> (RECT, RECT) {
    let mut mi = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    unsafe { let _ = GetMonitorInfoW(MonitorFromPoint(POINT::default(), MONITOR_DEFAULTTOPRIMARY), &mut mi); }
    (mi.rcMonitor, mi.rcWork)
}
/// Pointer position, and whether a mouse button is down.
pub fn pointer() -> (i32, i32, bool) {
    let mut p = POINT::default();
    unsafe {
        let _ = GetCursorPos(&mut p);
        (p.x, p.y, [VK_LBUTTON, VK_RBUTTON].iter().any(|k| GetAsyncKeyState(k.0 as i32) < 0))
    }
}
/// Move and resize in one step; doing them separately shows as a jump.
pub fn move_to(hwnd: HWND, x: i32, y: i32, w: i32, h: i32) {
    unsafe { let _ = SetWindowPos(hwnd, None, x, y, w, h, SWP_NOZORDER | SWP_NOACTIVATE); }
}

/// The open apps, how much of the main screen they ask for, and whether they hide the desktop.
pub fn windows_open(names: &mut Names) -> (Vec<Win>, Cover, bool) {
    unsafe extern "system" fn each(h: HWND, l: LPARAM) -> BOOL {
        (*(l.0 as *mut Vec<HWND>)).push(h);
        true.into()
    }
    let mut all: Vec<HWND> = vec![];
    let me = std::process::id();
    let mut out = vec![];
    let (mut cover, mut top) = (Cover::None, true);
    let (screen, free) = primary_rects();
    let mut solid = vec![];
    unsafe {
        let _ = EnumWindows(Some(each), LPARAM(&mut all as *mut _ as isize));
        let front = GetForegroundWindow();
        for h in all {
            if !IsWindowVisible(h).as_bool() { continue; }
            let ex = GetWindowLongPtrW(h, GWL_EXSTYLE) as u32;
            let owned = GetWindow(h, GW_OWNER).map(|o| !o.is_invalid()).unwrap_or(false);
            if ex & WS_EX_TOOLWINDOW.0 != 0 || (owned && ex & WS_EX_APPWINDOW.0 == 0) || ex & WS_EX_NOACTIVATE.0 != 0 { continue; }
            let mut cloaked = 0u32;
            let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut _ as _, 4);
            if cloaked != 0 { continue; }
            let mut t = [0u16; 512];
            let n = GetWindowTextW(h, &mut t);
            if n == 0 { continue; }
            let title = String::from_utf16_lossy(&t[..n as usize]);
            let mut c = [0u16; 128];
            GetClassNameW(h, &mut c);
            if matches!(from_wide(&c).as_str(), "Progman" | "WorkerW" | "Shell_TrayWnd") { continue; }
            let mut pid = 0;
            GetWindowThreadProcessId(h, Some(&mut pid));
            if pid == me {
                if IsZoomed(h).as_bool() { cover = cover.max(Cover::Maximized); }
                continue;
            }
            let Some(exe) = exe_of(pid) else { continue };
            // Store apps all run inside one host process, so tell them apart by app id.
            let (key, name) = match exe.to_lowercase().ends_with("applicationframehost.exe").then(|| aumid(h)).flatten() {
                Some(id) => (format!("shell:AppsFolder\\{id}"), title.clone()),
                None => { let n = names.0.entry(exe.clone()).or_insert_with(|| exe_name(&exe)).clone(); (exe, n) }
            };
            solid.extend(solid_rect(h, ex));
            // EnumWindows goes front to back, so the first window on the main screen is the one in view.
            let mut r = RECT::default();
            // Click-through overlays (recorders, game overlays) are not apps in view.
            if ex & WS_EX_TRANSPARENT.0 == 0 && !IsIconic(h).as_bool() && GetWindowRect(h, &mut r).is_ok() && MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST) == MonitorFromPoint(POINT::default(), MONITOR_DEFAULTTOPRIMARY) {
                cover = cover.max(covering(r, screen, IsZoomed(h).as_bool(), top));
                top = false;
            }
            out.push(Win { hwnd: h.0 as isize, title, key, name, focused: h == front, minimized: IsIconic(h).as_bool() });
        }
    }
    // EnumWindows goes front to back; a stable order keeps icons from jumping about.
    out.sort_by_key(|w| w.hwnd);
    if unsafe { SHQueryUserNotificationState() }.is_ok_and(|q| q == QUNS_RUNNING_D3D_FULL_SCREEN) { cover = Cover::Full; }
    (out, cover, hides(free, &solid))
}
pub fn focus(hwnd: isize) {
    let h = HWND(hwnd as _);
    unsafe {
        if IsIconic(h).as_bool() { let _ = ShowWindow(h, SW_RESTORE); }
        if !SetForegroundWindow(h).as_bool() { SwitchToThisWindow(h, true); }
    }
}
pub fn minimize(hwnd: isize) { unsafe { let _ = ShowWindowAsync(HWND(hwnd as _), SW_MINIMIZE); } }
pub fn close(hwnd: isize) { unsafe { let _ = PostMessageW(Some(HWND(hwnd as _)), WM_CLOSE, WPARAM(0), LPARAM(0)); } }
pub fn launch(target: &str) -> std::result::Result<(), String> {
    let t = wide(target);
    let r = unsafe { ShellExecuteW(None, w!("open"), PCWSTR(t.as_ptr()), None, None, SW_SHOWNORMAL) };
    if r.0 as isize > 32 { Ok(()) } else { Err(format!("Windows could not open {target}")) }
}
pub fn start_menu() {
    let key = |up| INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VK_LWIN, dwFlags: if up { KEYEVENTF_KEYUP } else { Default::default() }, ..Default::default() } } };
    unsafe { SendInput(&[key(false), key(true)], size_of::<INPUT>() as i32); }
}

// ---------- on top of the desktop, under everything else ----------

/// The window that holds the desktop icons.
fn icon_host() -> Option<HWND> {
    let has = |h: HWND| child(Some(h), None, w!("SHELLDLL_DefView")).is_some();
    if let Some(p) = child(None, None, w!("Progman")).filter(|p| has(*p)) { return Some(p); }
    let mut last = None;
    while let Some(h) = child(None, last, w!("WorkerW")) { if has(h) { return Some(h); } last = Some(h); }
    None
}
/// Keep a window directly above the desktop. "Show desktop" lifts the desktop over other windows, so this is checked often.
pub fn above_desktop(hwnd: HWND) -> bool {
    unsafe {
        let keep = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE;
        let Some(host) = icon_host() else { return SetWindowPos(hwnd, Some(HWND_BOTTOM), 0, 0, 0, 0, keep).is_ok() };
        let mut above = GetWindow(host, GW_HWNDPREV).ok().filter(|h| !h.is_invalid());
        while let Some(h) = above.filter(|h| *h != hwnd && !IsWindowVisible(*h).as_bool()) { above = GetWindow(h, GW_HWNDPREV).ok().filter(|h| !h.is_invalid()); }
        if above == Some(hwnd) { return true; }
        if let Some(h) = above.filter(|h| GetWindowLongPtrW(*h, GWL_EXSTYLE) as u32 & WS_EX_TOPMOST.0 == 0) { return SetWindowPos(hwnd, Some(h), 0, 0, 0, 0, keep).is_ok(); }
        // The desktop is in front of every ordinary window. Windows ignores "first among the ordinary ones"
        // unless the window was always-on-top just before.
        SetWindowPos(hwnd, Some(HWND_TOPMOST), 0, 0, 0, 0, keep).is_ok() && SetWindowPos(hwnd, Some(HWND_NOTOPMOST), 0, 0, 0, 0, keep).is_ok()
    }
}

// ---------- what is installed ----------

pub fn documents() -> Option<String> {
    unsafe {
        let p = SHGetKnownFolderPath(&FOLDERID_Documents, KNOWN_FOLDER_FLAG(0), None).ok()?;
        let s = p.to_string().ok();
        CoTaskMemFree(Some(p.0 as _));
        s.filter(|s| Path::new(s).is_dir())
    }
}
/// A text value of the current user's registry.
pub fn registry_text(key: &str, value: &str) -> Option<String> {
    let (k, v) = (wide(key), wide(value));
    let mut b = [0u16; 1024];
    let mut n = size_of_val(&b) as u32;
    unsafe { RegGetValueW(HKEY_CURRENT_USER, PCWSTR(k.as_ptr()), PCWSTR(v.as_ptr()), RRF_RT_REG_SZ, None, Some(b.as_mut_ptr() as _), Some(&mut n)) }.ok().ok()?;
    Some(from_wide(&b)).filter(|s| !s.is_empty())
}
unsafe fn item_text(i: &IShellItem, kind: SIGDN) -> Option<String> {
    let p = i.GetDisplayName(kind).ok()?;
    let s = p.to_string().ok();
    CoTaskMemFree(Some(p.0 as _));
    s
}
/// The Start menu's own list, which has desktop programs and Store apps alike.
pub fn installed_apps() -> Vec<crate::shelves::Item> {
    let list = || unsafe {
        let f: IShellItem = SHCreateItemFromParsingName(w!("shell:AppsFolder"), None).ok()?;
        let e: IEnumShellItems = f.BindToHandler(None, &BHID_EnumItems).ok()?;
        let mut v = vec![];
        loop {
            let (mut one, mut n) = ([None], 0);
            if e.Next(&mut one, Some(&mut n)).is_err() || n == 0 { return Some(v); }
            let Some(i) = one[0].take() else { return Some(v) };
            if let (Some(name), Some(id)) = (item_text(&i, SIGDN_NORMALDISPLAY), item_text(&i, SIGDN_PARENTRELATIVEPARSING)) { v.push(crate::shelves::Item { name, target: format!("shell:AppsFolder\\{id}") }); }
        }
    };
    list().unwrap_or_default()
}
/// Ask for a file or folder in Windows' own window. Waits until it is closed.
pub fn pick(owner: isize, folder: bool) -> Option<crate::shelves::Item> {
    // That window only works properly on a thread set up for windows, so it gets one of its own.
    std::thread::spawn(move || unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let run = || {
            let d: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).ok()?;
            let o = d.GetOptions().ok()? | FOS_FORCEFILESYSTEM;
            d.SetOptions(if folder { o | FOS_PICKFOLDERS } else { o }).ok()?;
            d.Show(Some(HWND(owner as _))).ok()?;
            let i = d.GetResult().ok()?;
            Some(crate::shelves::Item { name: item_text(&i, SIGDN_NORMALDISPLAY)?, target: item_text(&i, SIGDN_FILESYSPATH)? })
        };
        let r = run();
        CoUninitialize();
        r
    }).join().ok().flatten()
}
/// Open the folder a file is in, with the file selected.
pub fn reveal(path: &str) {
    use std::os::windows::process::CommandExt;
    if !path.contains('"') && Path::new(path).exists() { let _ = std::process::Command::new("explorer.exe").raw_arg(format!("/select,\"{path}\"")).spawn(); }
}
/// Nobody has touched the mouse or keyboard for five minutes.
pub fn away() -> bool {
    let mut l = LASTINPUTINFO { cbSize: size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    unsafe { GetLastInputInfo(&mut l).as_bool() && GetTickCount().wrapping_sub(l.dwTime) > 300_000 }
}

// ---------- icons and pinned apps ----------

pub fn icon_png(target: &str) -> Option<Vec<u8>> {
    unsafe {
        let t = wide(target);
        let f: IShellItemImageFactory = SHCreateItemFromParsingName(PCWSTR(t.as_ptr()), None).ok()?;
        let bmp = f.GetImage(SIZE { cx: 96, cy: 96 }, SIIGBF_ICONONLY).ok()?;
        let png = bitmap_png(bmp);
        let _ = DeleteObject(bmp.into());
        png
    }
}
unsafe fn bitmap_png(bmp: HBITMAP) -> Option<Vec<u8>> {
    let mut b = BITMAP::default();
    if GetObjectW(bmp.into(), size_of::<BITMAP>() as i32, Some(&mut b as *mut _ as _)) == 0 { return None; }
    let (w, h) = (b.bmWidth, b.bmHeight.abs());
    let mut info = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, ..Default::default() }, ..Default::default() };
    let mut px = vec![0u8; (w * h * 4) as usize];
    let dc = CreateCompatibleDC(None);
    let n = GetDIBits(dc, bmp, 0, h as u32, Some(px.as_mut_ptr() as _), &mut info, DIB_RGB_COLORS);
    let _ = DeleteDC(dc);
    if n == 0 { return None; }
    let opaque = px.chunks_exact(4).all(|p| p[3] == 0);
    for p in px.chunks_exact_mut(4) {
        p.swap(0, 2);
        if opaque { p[3] = 255 } else if p[3] > 0 { for i in 0..3 { p[i] = (p[i] as u32 * 255 / p[3] as u32).min(255) as u8 } }
    }
    let img = image::RgbaImage::from_raw(w as u32, h as u32, px)?;
    let mut out = std::io::Cursor::new(vec![]);
    img.write_to(&mut out, image::ImageFormat::Png).ok()?;
    Some(out.into_inner())
}

#[derive(Serialize, Clone, Debug)]
pub struct Pin { pub name: String, pub target: String, pub key: String }

/// Start from what the user already pinned to the Windows taskbar.
pub fn taskbar_pins() -> Vec<Pin> {
    let dir = std::env::var("APPDATA").map(|a| Path::new(&a).join(r"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar")).unwrap_or_default();
    let mut v: Vec<Pin> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk")))
        .map(|p| {
            let target = p.to_string_lossy().into_owned();
            Pin { name: p.file_stem().unwrap_or_default().to_string_lossy().into_owned(), key: link_target(&p).filter(|t| !t.is_empty()).unwrap_or_else(|| target.clone()), target }
        }).collect();
    let explorer = format!(r"{}\explorer.exe", std::env::var("WINDIR").unwrap_or(r"C:\Windows".into()));
    v.retain(|p| !p.key.eq_ignore_ascii_case(&explorer) && p.name != "File Explorer");
    v.insert(0, Pin { name: "File Explorer".into(), target: explorer.clone(), key: explorer });
    v.truncate(9);
    v
}
pub fn link_target(p: &Path) -> Option<String> {
    unsafe {
        let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
        let w = wide(p);
        l.cast::<IPersistFile>().ok()?.Load(PCWSTR(w.as_ptr()), STGM_READ).ok()?;
        let mut b = [0u16; 1024];
        l.GetPath(&mut b, std::ptr::null_mut(), 0).ok()?;
        Some(from_wide(&b))
    }
}

// ---------- readouts ----------

#[derive(Serialize, Clone, Default, PartialEq, Debug)]
pub struct Stats { pub cpu: u32, pub ram: u32, pub battery: Option<u8>, pub charging: bool, pub volume: Option<u32>, pub muted: bool, pub away: bool }

#[derive(Default)]
pub struct Cpu { idle: u64, total: u64 }
impl Cpu {
    fn read(&mut self) -> u32 {
        let (mut i, mut k, mut u) = (FILETIME::default(), FILETIME::default(), FILETIME::default());
        if unsafe { GetSystemTimes(Some(&mut i), Some(&mut k), Some(&mut u)) }.is_err() { return 0; }
        let n = |f: FILETIME| (f.dwHighDateTime as u64) << 32 | f.dwLowDateTime as u64;
        let (idle, total) = (n(i), n(k) + n(u)); // kernel time already includes idle
        let (di, dt) = (idle.saturating_sub(self.idle), total.saturating_sub(self.total));
        *self = Cpu { idle, total };
        if dt == 0 { 0 } else { (100 - (di * 100 / dt).min(100)) as u32 }
    }
}
/// Between rounds the last processor figure is kept: over a few milliseconds it would be noise.
pub fn stats(cpu: &mut Cpu, last: u32, fresh: bool) -> Stats {
    let mut m = MEMORYSTATUSEX { dwLength: size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    let mut p = SYSTEM_POWER_STATUS::default();
    unsafe { let _ = GlobalMemoryStatusEx(&mut m); let _ = GetSystemPowerStatus(&mut p); }
    let v = endpoint().ok();
    Stats {
        cpu: if fresh { cpu.read() } else { last }, ram: m.dwMemoryLoad,
        battery: (p.BatteryLifePercent <= 100 && p.BatteryFlag & 128 == 0).then_some(p.BatteryLifePercent),
        charging: p.ACLineStatus == 1,
        volume: v.as_ref().and_then(|v| unsafe { v.GetMasterVolumeLevelScalar() }.ok()).map(|x| (x * 100.).round() as u32),
        muted: v.and_then(|v| unsafe { v.GetMute() }.ok()).is_some_and(|b| b.as_bool()),
        away: away(),
    }
}
fn output() -> Result<(String, IAudioEndpointVolume)> {
    unsafe {
        let e: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let d = e.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
        let id = d.GetId()?;
        let name = id.to_string().unwrap_or_default();
        CoTaskMemFree(Some(id.0 as _));
        Ok((name, d.Activate(CLSCTX_ALL, None)?))
    }
}
fn endpoint() -> Result<IAudioEndpointVolume> { output().map(|o| o.1) }
pub fn set_volume(v: u32) {
    if let Ok(e) = endpoint() {
        unsafe { let _ = e.SetMasterVolumeLevelScalar(v.min(100) as f32 / 100., std::ptr::null()); let _ = e.SetMute(v == 0, std::ptr::null()); }
    }
}

#[derive(Serialize, Clone, Default, PartialEq, Debug)]
pub struct Media { pub title: String, pub artist: String, pub playing: bool, pub art: Option<String> }

type Session = GlobalSystemMediaTransportControlsSession;
type Manager = GlobalSystemMediaTransportControlsSessionManager;
fn session() -> Result<Session> { Manager::RequestAsync()?.join()?.GetCurrentSession() }

/// Follows whichever app is playing, and reports changes as they happen.
pub struct MediaWatch { mgr: Manager, tx: Sender<Wake>, now: Option<(Session, i64, i64)> }
impl MediaWatch {
    pub fn new(tx: Sender<Wake>) -> Result<Self> {
        let mgr = Manager::RequestAsync()?.join()?;
        let t = tx.clone();
        mgr.CurrentSessionChanged(&TypedEventHandler::new(move |_, _| { let _ = t.send(Wake::Session); Ok(()) }))?;
        let mut w = MediaWatch { mgr, tx, now: None };
        w.follow_current();
        Ok(w)
    }
    pub fn follow_current(&mut self) {
        if let Some((s, a, b)) = self.now.take() { let _ = s.RemoveMediaPropertiesChanged(a); let _ = s.RemovePlaybackInfoChanged(b); }
        let Ok(s) = self.mgr.GetCurrentSession() else { return };
        let (t, u) = (self.tx.clone(), self.tx.clone());
        let a = s.MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| { let _ = t.send(Wake::Media); Ok(()) }));
        let b = s.PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| { let _ = u.send(Wake::Media); Ok(()) }));
        if let (Ok(a), Ok(b)) = (a, b) { self.now = Some((s, a, b)); }
    }
    /// `prev` lets us skip re-reading cover art while the same track plays.
    pub fn read(&self, prev: Option<&Media>) -> Option<Media> {
        let s = &self.now.as_ref()?.0;
        let p = s.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
        let playing = s.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).is_ok_and(|x| x == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing);
        let (title, artist) = (p.Title().ok()?.to_string(), p.Artist().map(|a| a.to_string()).unwrap_or_default());
        if title.is_empty() { return None; }
        let art = match prev {
            Some(m) if m.title == title && m.artist == artist && m.art.is_some() => m.art.clone(),
            _ => art(&p).ok(),
        };
        Some(Media { title, artist, playing, art })
    }
}
fn art(p: &GlobalSystemMediaTransportControlsSessionMediaProperties) -> Result<String> {
    let s = p.Thumbnail()?.OpenReadAsync()?.join()?;
    let n = s.Size()? as u32;
    let r = DataReader::CreateDataReader(&s)?;
    r.LoadAsync(n)?.join()?;
    let mut b = vec![0u8; n as usize];
    r.ReadBytes(&mut b)?;
    Ok(format!("data:{};base64,{}", s.ContentType()?, B64.encode(b)))
}
pub fn media_do(what: &str) {
    if let Ok(s) = session() {
        let r = match what { "next" => s.TrySkipNextAsync(), "prev" => s.TrySkipPreviousAsync(), _ => s.TryTogglePlayPauseAsync() };
        if let Ok(r) = r { let _ = r.join(); }
    }
}

// ---------- being told, instead of asking ----------

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Wake { Windows, Media, Session, Volume, Screen }

thread_local! {
    static TELL: RefCell<Option<Sender<Wake>>> = const { RefCell::new(None) };
    static MOVES: Cell<HWINEVENTHOOK> = const { Cell::new(HWINEVENTHOOK(std::ptr::null_mut())) };
}
unsafe extern "system" fn window_event(_: HWINEVENTHOOK, event: u32, h: HWND, object: i32, child: i32, _: u32, _: u32) {
    // Menus, carets and controls raise these too; only whole windows matter.
    if object != OBJID_WINDOW.0 || child != 0 || h.is_invalid() { return; }
    if event != EVENT_OBJECT_DESTROY && GetAncestor(h, GA_ROOT) != h { return; }
    if event == EVENT_SYSTEM_FOREGROUND { follow_moves(h); }
    TELL.with_borrow(|t| if let Some(t) = t { let _ = t.send(Wake::Windows); });
}
/// Why nobody can see the screen: it is locked, or switched off.
static DARK: AtomicU8 = AtomicU8::new(0);
const LOCKED: u8 = 1;
const OFF: u8 = 2;
pub fn dark() -> bool { DARK.load(Relaxed) != 0 }
/// GUID_SESSION_DISPLAY_STATUS: the screen of this session went off (0), on (1) or dim (2).
const DISPLAY: GUID = GUID::from_u128(0x2b84c20e_ad23_4ddf_93db_05ffbd7efca5);
unsafe extern "system" fn screen_event(h: HWND, m: u32, w: WPARAM, l: LPARAM, _: usize, _: usize) -> LRESULT {
    let set = |bit: u8, on: bool| {
        let was = if on { DARK.fetch_or(bit, Relaxed) } else { DARK.fetch_and(!bit, Relaxed) };
        if (was & bit != 0) != on { TELL.with_borrow(|t| if let Some(t) = t { let _ = t.send(Wake::Screen); }); }
    };
    match (m, w.0 as u32) {
        (WM_WTSSESSION_CHANGE, WTS_SESSION_LOCK) => set(LOCKED, true),
        (WM_WTSSESSION_CHANGE, WTS_SESSION_UNLOCK) => set(LOCKED, false),
        (WM_POWERBROADCAST, PBT_POWERSETTINGCHANGE) if l.0 != 0 => {
            let s = &*(l.0 as *const POWERBROADCAST_SETTING);
            if s.PowerSetting == DISPLAY && s.DataLength >= 1 { set(OFF, s.Data[0] == 0); }
        }
        _ => {}
    }
    DefSubclassProc(h, m, w, l)
}
/// Windows tells a window, so make one that is never shown.
fn watch_screen() -> Option<HWND> {
    unsafe {
        let h = CreateWindowExW(WS_EX_TOOLWINDOW, w!("STATIC"), None, WS_POPUP, 0, 0, 0, 0, None, None, None, None).ok()?;
        let _ = SetWindowSubclass(h, Some(screen_event), 1, 0);
        let _ = WTSRegisterSessionNotification(h, NOTIFY_FOR_THIS_SESSION);
        let _ = RegisterPowerSettingNotification(HANDLE(h.0), &DISPLAY, DEVICE_NOTIFY_WINDOW_HANDLE);
        Some(h)
    }
}
fn hook(from: u32, to: u32, thread: u32) -> HWINEVENTHOOK {
    unsafe { SetWinEventHook(from, to, None, Some(window_event), 0, thread, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS) }
}
/// Moves and resizes are far too chatty to follow for every program, so follow only the one in front.
/// That is enough to notice it being maximized or going fullscreen.
fn follow_moves(front: HWND) {
    let old = MOVES.replace(HWINEVENTHOOK::default());
    unsafe {
        if !old.is_invalid() { let _ = UnhookWinEvent(old); }
        let t = GetWindowThreadProcessId(front, None);
        if t != 0 { MOVES.set(hook(EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_LOCATIONCHANGE, t)); }
    }
}
/// Runs a message loop for ever; Windows delivers window events to it. Returns only if hooks are refused.
pub fn listen(tx: Sender<Wake>) {
    TELL.set(Some(tx));
    let hooks = [(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND), (EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MINIMIZEEND), (EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE), (EVENT_OBJECT_NAMECHANGE, EVENT_OBJECT_NAMECHANGE), (EVENT_OBJECT_CLOAKED, EVENT_OBJECT_UNCLOAKED)].map(|(a, b)| hook(a, b, 0));
    if hooks.iter().all(|h| h.is_invalid()) { return; }
    watch_screen();
    unsafe {
        follow_moves(GetForegroundWindow());
        let mut m = MSG::default();
        while GetMessageW(&mut m, None, 0, 0).as_bool() { DispatchMessageW(&m); }
    }
}

#[implement(IAudioEndpointVolumeCallback)]
struct OnVolume(Mutex<Sender<Wake>>);
impl IAudioEndpointVolumeCallback_Impl for OnVolume_Impl {
    fn OnNotify(&self, _: *mut AUDIO_VOLUME_NOTIFICATION_DATA) -> Result<()> {
        if let Ok(t) = self.0.lock() { let _ = t.send(Wake::Volume); }
        Ok(())
    }
}
/// Hears about volume changes on the current output, and moves along when headphones are plugged in.
pub struct VolumeWatch { tx: Sender<Wake>, on: Option<(String, IAudioEndpointVolume, IAudioEndpointVolumeCallback)> }
impl VolumeWatch {
    pub fn new(tx: Sender<Wake>) -> Self { VolumeWatch { tx, on: None } }
    pub fn follow_current(&mut self) {
        let Ok((id, v)) = output() else { self.drop_old(); return };
        if self.on.as_ref().is_some_and(|o| o.0 == id) { return; }
        self.drop_old();
        let cb: IAudioEndpointVolumeCallback = OnVolume(Mutex::new(self.tx.clone())).into();
        if unsafe { v.RegisterControlChangeNotify(&cb) }.is_ok() { self.on = Some((id, v, cb)); }
    }
    fn drop_old(&mut self) { if let Some((_, v, cb)) = self.on.take() { unsafe { let _ = v.UnregisterControlChangeNotify(&cb); } } }
}

// ---------- wallpaper and start-up ----------

pub fn wallpaper() -> String {
    let mut b = [0u16; 1024];
    unsafe { let _ = SystemParametersInfoW(SPI_GETDESKWALLPAPER, 1024, Some(b.as_mut_ptr() as _), Default::default()); }
    from_wide(&b)
}
pub fn set_wallpaper(path: &str) {
    let mut p = wide(path);
    unsafe { let _ = SystemParametersInfoW(SPI_SETDESKWALLPAPER, 0, Some(p.as_mut_ptr() as _), SPIF_UPDATEINIFILE | SPIF_SENDCHANGE); }
}
pub fn old_app_running() -> bool { unsafe { FindWindowW(None, w!("Facet bar")).is_ok_and(|h| !h.is_invalid()) } }
pub fn message(text: &str) {
    let t = wide(text);
    unsafe { MessageBoxW(None, PCWSTR(t.as_ptr()), w!("Screens"), MB_OK | MB_ICONINFORMATION); }
}
// ---------- running from a Microsoft Store package ----------

/// Store packages see a private copy of parts of the disk and registry, so a few things work differently there.
pub fn packaged() -> bool {
    static P: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *P.get_or_init(|| { let mut n = 0; unsafe { GetCurrentPackageFullName(&mut n, None) != APPMODEL_ERROR_NO_PACKAGE } })
}
/// The package's own data folder. Explorer can open files there, unlike new files a package makes in AppData.
pub fn package_folder() -> Option<std::path::PathBuf> {
    if !packaged() { return None; }
    Some(windows::Storage::ApplicationData::Current().ok()?.LocalFolder().ok()?.Path().ok()?.to_string_lossy().into())
}
const TASK: &str = "ScreensStartup"; // also in store/AppxManifest.xml
/// Was Screens opened by Windows at sign-in, not by a person?
pub fn started_at_sign_in() -> bool {
    packaged() && AppInstance::GetActivatedEventArgs().and_then(|a| a.Kind()).is_ok_and(|k| k == ActivationKind::StartupTask)
}
/// For a package: does it start with Windows? People can also change this in Task Manager.
pub fn starts_with_windows() -> Option<bool> {
    if !packaged() { return None; }
    let on = |s| s == StartupTaskState::Enabled || s == StartupTaskState::EnabledByPolicy;
    std::thread::spawn(move || { com_init(); StartupTask::GetAsync(&TASK.into())?.join()?.State().map(on) }).join().ok()?.ok()
}
fn package_autostart(on: bool) -> bool {
    std::thread::spawn(move || {
        com_init();
        let t = StartupTask::GetAsync(&TASK.into())?.join()?;
        if !on { t.Disable()?; return Ok(true); }
        let s = t.RequestEnableAsync()?.join()?;
        Ok::<_, Error>(s == StartupTaskState::Enabled || s == StartupTaskState::EnabledByPolicy)
    }).join().is_ok_and(|r| r.unwrap_or(false))
}

// ---------- when Windows closes the app ----------

static LEAVE: std::sync::OnceLock<Box<dyn Fn(bool) + Send + Sync>> = std::sync::OnceLock::new();
unsafe extern "system" fn leaving(h: HWND, m: u32, w: WPARAM, l: LPARAM, _: usize, _: usize) -> LRESULT {
    // Windows says this at sign-out and when an installer needs the app closed. The Store may just stop the app;
    // then the watchdog cleans up.
    if m == WM_ENDSESSION && w.0 != 0 { if let Some(f) = LEAVE.get() { f(l.0 as u32 & ENDSESSION_CLOSEAPP != 0); } }
    DefSubclassProc(h, m, w, l)
}
/// Calls `f` just before Windows ends the app; it is told whether only this app is being closed.
pub fn on_leave(hwnd: HWND, f: impl Fn(bool) + Send + Sync + 'static) {
    let _ = LEAVE.set(Box::new(f));
    unsafe {
        let _ = SetWindowSubclass(hwnd, Some(leaving), 1, 0);
        // After an update, open again without the style window.
        if packaged() { let _ = RegisterApplicationRestart(w!("--quiet"), RESTART_NO_CRASH | RESTART_NO_HANG | RESTART_NO_REBOOT); }
    }
}

/// Returns whether Windows accepted it.
pub fn autostart(on: bool) -> bool {
    if packaged() { return package_autostart(on); }
    const KEY: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    unsafe {
        // The name used up to 0.2.
        let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, KEY, w!("Facet"));
        if on {
            let Ok(exe) = std::env::current_exe() else { return false };
            let v = wide(format!("\"{}\" --quiet", exe.display()));
            return RegSetKeyValueW(HKEY_CURRENT_USER, KEY, w!("Screens"), REG_SZ.0, Some(v.as_ptr() as _), (v.len() * 2) as u32).is_ok();
        } else {
            let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, KEY, w!("Screens"));
        }
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    const S: RECT = RECT { left: 0, top: 0, right: 1920, bottom: 1080 };
    fn c(l: i32, t: i32, r: i32, b: i32, zoomed: bool, top: bool) -> Cover { covering(RECT { left: l, top: t, right: r, bottom: b }, S, zoomed, top) }
    /// Builds a pretend Explorer desktop, in the new and the old arrangement, and hangs a window in each.
    #[test]
    fn hangs_behind_the_icons() {
        unsafe extern "system" fn proc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT { DefWindowProcW(h, m, w, l) }
        unsafe {
            for c in [w!("Progman"), w!("WorkerW"), w!("SHELLDLL_DefView")] { RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(proc), lpszClassName: c, ..Default::default() }); }
            let make = |c, ex, style, parent| CreateWindowExW(ex, c, None, style, 0, 0, 400, 300, parent, None, None, None).unwrap();
            let none = WINDOW_EX_STYLE(0);
            let r = RECT { left: 0, top: 0, right: 200, bottom: 150 };

            let progman = make(w!("Progman"), WS_EX_NOREDIRECTIONBITMAP, WS_POPUP | WS_VISIBLE, None);
            let icons = make(w!("SHELLDLL_DefView"), none, WS_CHILD | WS_VISIBLE, Some(progman));
            let picture = make(w!("WorkerW"), none, WS_CHILD | WS_VISIBLE, Some(progman));
            let ours = make(w!("STATIC"), none, WS_POPUP, None);
            assert!(behind_icons(ours, r) && on_desktop(ours) && shown(ours));
            let order = |h| GetWindow(h, GW_HWNDNEXT).unwrap_or_default();
            assert_eq!((GetWindow(progman, GW_CHILD).unwrap(), order(icons), order(ours)), (icons, ours, picture));
            // Doing it again, as after a change of screen size, keeps the order.
            assert!(behind_icons(ours, r));
            assert_eq!((order(icons), order(ours)), (ours, picture));
            let _ = DestroyWindow(progman);
            assert!(!on_desktop(ours));

            let progman = make(w!("Progman"), none, WS_POPUP | WS_VISIBLE, None);
            let picture = make(w!("WorkerW"), none, WS_POPUP | WS_VISIBLE, None);
            let top = make(w!("WorkerW"), none, WS_POPUP | WS_VISIBLE, None);
            make(w!("SHELLDLL_DefView"), none, WS_CHILD | WS_VISIBLE, Some(top));
            let ours = make(w!("STATIC"), none, WS_POPUP, None);
            assert!(behind_icons(ours, r) && on_desktop(ours));
            assert_eq!(GetParent(ours).unwrap(), picture);
            // The shelves lie on top of the desktop but under ordinary windows, also after "Show desktop".
            let (shelf, app) = (make(w!("STATIC"), none, WS_POPUP | WS_VISIBLE, None), make(w!("STATIC"), none, WS_POPUP | WS_VISIBLE, None));
            let over = |a: HWND, b: HWND| { let mut h = a; while let Ok(n) = GetWindow(h, GW_HWNDNEXT) { if n == b { return true; } h = n; } false };
            assert!(above_desktop(shelf) && over(app, shelf) && over(shelf, top));
            SetWindowPos(top, Some(HWND_TOP), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE).unwrap();
            assert!(over(top, shelf) && above_desktop(shelf) && over(shelf, top));
            assert_eq!(GetWindowLongPtrW(shelf, GWL_EXSTYLE) as u32 & WS_EX_TOPMOST.0, 0);
            for h in [shelf, app, picture, top, progman] { let _ = DestroyWindow(h); }
        }
    }
    #[test]
    fn hears_that_windows_is_closing_it() {
        use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
        static HEARD: AtomicU32 = AtomicU32::new(0);
        unsafe {
            let h = CreateWindowExW(WINDOW_EX_STYLE(0), w!("STATIC"), None, WS_POPUP, 0, 0, 9, 9, None, None, None, None).unwrap();
            on_leave(h, |only_us| { HEARD.fetch_add(if only_us { 10 } else { 1 }, SeqCst); });
            SendMessageW(h, WM_ENDSESSION, Some(WPARAM(0)), Some(LPARAM(0)));
            assert_eq!(HEARD.load(SeqCst), 0);
            SendMessageW(h, WM_ENDSESSION, Some(WPARAM(1)), Some(LPARAM(0)));
            SendMessageW(h, WM_ENDSESSION, Some(WPARAM(1)), Some(LPARAM(ENDSESSION_CLOSEAPP as isize)));
            assert_eq!(HEARD.load(SeqCst), 11);
            let _ = DestroyWindow(h);
        }
        assert!(!packaged() && package_folder().is_none() && !started_at_sign_in() && starts_with_windows().is_none());
    }
    #[test]
    fn reads_recent_files() {
        com_init();
        let t = std::env::temp_dir().join(format!("screens-recent-{}", std::process::id()));
        let d = t.join(r"Microsoft\Windows\Recent");
        std::fs::create_dir_all(&d).unwrap();
        std::fs::write(t.join("Trip plan.txt"), "x").unwrap();
        for (link, file) in [("a.lnk", "Trip plan.txt"), ("b.lnk", "Trip plan.txt"), ("c.lnk", "gone.txt")] {
            unsafe {
                let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).unwrap();
                l.SetPath(PCWSTR(wide(t.join(file)).as_ptr())).unwrap();
                l.cast::<IPersistFile>().unwrap().Save(PCWSTR(wide(d.join(link)).as_ptr()), true).unwrap();
            }
        }
        std::env::set_var("APPDATA", &t);
        let v = crate::shelves::load().recent;
        assert_eq!(v.iter().map(|i| i.name.as_str()).collect::<Vec<_>>(), ["Trip plan.txt"]);
        assert_eq!(crate::shelves::recent_stamp().unwrap().1, 3);
        let _ = std::fs::remove_dir_all(t);
    }
    #[test]
    fn side_by_side_windows_hide_the_desktop() {
        let r = |left, top, right, bottom| RECT { left, top, right, bottom };
        let free = r(0, 0, 1920, 1032);
        assert!(hides(free, &[r(0, 0, 960, 1032), r(960, 0, 1920, 1032)]));
        assert!(hides(free, &[r(8, 8, 956, 1024), r(964, 8, 1912, 1024)])); // with narrow gaps
        assert!(!hides(free, &[r(0, 0, 960, 1032)]) && !hides(free, &[r(0, 0, 960, 1032), r(960, 0, 1920, 516)]));
        assert!(!hides(free, &[r(0, 0, 960, 1032), r(0, 0, 960, 1032)])); // two on top of each other
        assert!(!hides(free, &[]) && !hides(RECT::default(), &[free]));
        assert!(hides(r(-1920, 0, 0, 1080), &[r(-1920, 0, -960, 1080), r(-960, 0, 0, 1080)]));
    }
    #[test]
    fn see_through_windows_do_not_hide_the_desktop() {
        unsafe {
            let make = |ex| CreateWindowExW(ex, w!("STATIC"), None, WS_POPUP, 10, 20, 300, 200, None, None, None, None).unwrap();
            let (plain, glass) = (make(WINDOW_EX_STYLE(0)), make(WS_EX_LAYERED));
            assert!(solid_rect(plain, 0).is_some());
            assert!(solid_rect(plain, WS_EX_TRANSPARENT.0).is_none());
            SetLayeredWindowAttributes(glass, COLORREF(0), 128, LWA_ALPHA).unwrap();
            assert!(solid_rect(glass, WS_EX_LAYERED.0).is_none());
            SetLayeredWindowAttributes(glass, COLORREF(0), 255, LWA_ALPHA).unwrap();
            assert!(solid_rect(glass, WS_EX_LAYERED.0).is_some());
            for h in [plain, glass] { let _ = DestroyWindow(h); }
        }
    }
    #[test]
    fn knows_when_the_screen_is_locked_or_off() {
        let (tx, rx) = std::sync::mpsc::channel();
        TELL.set(Some(tx));
        unsafe {
            let h = watch_screen().unwrap();
            DARK.store(0, Relaxed);
            while rx.try_recv().is_ok() {}
            let session = |what: u32| { SendMessageW(h, WM_WTSSESSION_CHANGE, Some(WPARAM(what as usize)), Some(LPARAM(1))); dark() };
            let power = |on: u8| { let s = POWERBROADCAST_SETTING { PowerSetting: DISPLAY, DataLength: 4, Data: [on] }; SendMessageW(h, WM_POWERBROADCAST, Some(WPARAM(PBT_POWERSETTINGCHANGE as usize)), Some(LPARAM(&s as *const _ as isize))); dark() };
            assert!(session(WTS_SESSION_LOCK) && power(0) && session(WTS_SESSION_UNLOCK)); // still off
            assert!(!power(2) && !power(1));
            assert_eq!(rx.try_iter().collect::<Vec<_>>(), [Wake::Screen; 4]);
            let _ = DestroyWindow(h);
        }
        TELL.set(None);
    }
    #[test]
    fn cover() {
        assert_eq!(c(100, 100, 900, 700, false, true), Cover::None);
        assert_eq!(c(-8, -8, 1928, 1088, true, true), Cover::Maximized);
        assert_eq!(c(0, 0, 1920, 1080, false, true), Cover::Full);
        assert_eq!(c(0, 0, 1920, 1080, false, false), Cover::None); // something else is in front
        assert_eq!(c(0, 0, 1920, 1079, false, true), Cover::None);
    }
}
