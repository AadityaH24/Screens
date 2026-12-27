//! Everything that talks to Windows directly.
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::Serialize;
use std::{ffi::OsStr, os::windows::ffi::OsStrExt, path::Path};
use windows::{
    core::*,
    Media::Control::*,
    Storage::Streams::DataReader,
    Win32::{
        Foundation::*,
        Graphics::{Dwm::*, Gdi::*},
        Media::Audio::{Endpoints::IAudioEndpointVolume, *},
        Storage::{EnhancedStorage::PKEY_AppUserModel_ID, FileSystem::*},
        System::{Com::*, Power::*, Registry::*, SystemInformation::*, Threading::*},
        UI::{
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
/// Runs as a second, tiny process: if Facet dies for any reason, the taskbar comes back.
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
fn primary_rect() -> RECT {
    let mut mi = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    unsafe { let _ = GetMonitorInfoW(MonitorFromPoint(POINT::default(), MONITOR_DEFAULTTOPRIMARY), &mut mi); }
    mi.rcMonitor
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

pub fn windows_open(names: &mut Names) -> (Vec<Win>, Cover) {
    unsafe extern "system" fn each(h: HWND, l: LPARAM) -> BOOL {
        (*(l.0 as *mut Vec<HWND>)).push(h);
        true.into()
    }
    let mut all: Vec<HWND> = vec![];
    let me = std::process::id();
    let mut out = vec![];
    let (mut cover, mut top) = (Cover::None, true);
    let screen = primary_rect();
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
    (out, cover)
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
fn link_target(p: &Path) -> Option<String> {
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
pub struct Stats { pub cpu: u32, pub ram: u32, pub battery: Option<u8>, pub charging: bool, pub volume: Option<u32>, pub muted: bool }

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
pub fn stats(cpu: &mut Cpu) -> Stats {
    let mut m = MEMORYSTATUSEX { dwLength: size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    let mut p = SYSTEM_POWER_STATUS::default();
    unsafe { let _ = GlobalMemoryStatusEx(&mut m); let _ = GetSystemPowerStatus(&mut p); }
    let v = endpoint().ok();
    Stats {
        cpu: cpu.read(), ram: m.dwMemoryLoad,
        battery: (p.BatteryLifePercent <= 100 && p.BatteryFlag & 128 == 0).then_some(p.BatteryLifePercent),
        charging: p.ACLineStatus == 1,
        volume: v.as_ref().and_then(|v| unsafe { v.GetMasterVolumeLevelScalar() }.ok()).map(|x| (x * 100.).round() as u32),
        muted: v.and_then(|v| unsafe { v.GetMute() }.ok()).is_some_and(|b| b.as_bool()),
    }
}
fn endpoint() -> Result<IAudioEndpointVolume> {
    unsafe {
        let e: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        e.GetDefaultAudioEndpoint(eRender, eMultimedia)?.Activate(CLSCTX_ALL, None)
    }
}
pub fn set_volume(v: u32) {
    if let Ok(e) = endpoint() {
        unsafe { let _ = e.SetMasterVolumeLevelScalar(v.min(100) as f32 / 100., std::ptr::null()); let _ = e.SetMute(v == 0, std::ptr::null()); }
    }
}

#[derive(Serialize, Clone, Default, PartialEq, Debug)]
pub struct Media { pub title: String, pub artist: String, pub playing: bool, pub art: Option<String> }

fn session() -> Result<GlobalSystemMediaTransportControlsSession> {
    GlobalSystemMediaTransportControlsSessionManager::RequestAsync()?.join()?.GetCurrentSession()
}
/// `prev` lets us skip re-reading cover art while the same track plays.
pub fn media(prev: Option<&Media>) -> Option<Media> {
    let s = session().ok()?;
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
pub fn autostart(on: bool) {
    const KEY: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    unsafe {
        if on {
            let Ok(exe) = std::env::current_exe() else { return };
            let v = wide(format!("\"{}\" --quiet", exe.display()));
            let _ = RegSetKeyValueW(HKEY_CURRENT_USER, KEY, w!("Facet"), REG_SZ.0, Some(v.as_ptr() as _), (v.len() * 2) as u32);
        } else {
            let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, KEY, w!("Facet"));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const S: RECT = RECT { left: 0, top: 0, right: 1920, bottom: 1080 };
    fn c(l: i32, t: i32, r: i32, b: i32, zoomed: bool, top: bool) -> Cover { covering(RECT { left: l, top: t, right: r, bottom: b }, S, zoomed, top) }
    #[test]
    fn cover() {
        assert_eq!(c(100, 100, 900, 700, false, true), Cover::None);
        assert_eq!(c(-8, -8, 1928, 1088, true, true), Cover::Maximized);
        assert_eq!(c(0, 0, 1920, 1080, false, true), Cover::Full);
        assert_eq!(c(0, 0, 1920, 1080, false, false), Cover::None); // something else is in front
        assert_eq!(c(0, 0, 1920, 1079, false, true), Cover::None);
    }
}
