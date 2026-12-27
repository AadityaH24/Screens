//! What goes on the shelves: installed games, work apps and the files opened last.
use crate::win;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::Serialize;
use std::{collections::HashSet, fs, path::{Path, PathBuf}, sync::Mutex, time::{Duration, Instant, SystemTime}};

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Item { pub name: String, pub target: String }
#[derive(Serialize, Clone, Debug, Default)]
pub struct Shelves { pub games: Vec<Item>, pub work: Vec<Item>, pub recent: Vec<Item> }

const LAUNCHERS: [&str; 13] = ["minecraft launcher", "minecraft", "roblox player", "valorant", "league of legends", "steam", "epic games launcher", "xbox", "gog galaxy", "battle.net", "ea", "ubisoft connect", "riot client"];
const WORK: [&str; 26] = ["word", "excel", "powerpoint", "outlook", "outlook (classic)", "onenote", "microsoft teams", "slack", "zoom", "zoom workplace", "notion", "obsidian", "visual studio code", "cursor", "visual studio 2022", "intellij idea", "pycharm", "figma", "adobe photoshop", "adobe illustrator", "adobe premiere pro", "adobe acrobat", "blender", "libreoffice writer", "calculator", "notepad"];

pub fn load() -> Shelves {
    let apps = apps();
    let named = |list: &[&str]| list.iter().filter_map(|n| apps.iter().find(|a| { let a = a.name.to_lowercase(); a == *n || (n.starts_with("adobe") && a.starts_with(n)) }).cloned()).collect::<Vec<_>>();
    let mut games: Vec<Item> = steam_games().into_iter().map(|g| Item { target: format!("steam://rungameid/{}", g.id), name: g.name }).collect();
    games.extend(epic_games().into_iter().map(|g| Item { name: g.name, target: g.target }));
    games.truncate(12);
    games.extend(named(&LAUNCHERS));
    games.truncate(12);
    let mut work: Vec<Item> = win::documents().into_iter().map(|d| Item { name: "Documents".into(), target: d }).collect();
    work.extend(named(&WORK));
    work.truncate(12);
    Shelves { games, work, recent: recent() }
}

/// Everything in the Start menu. Reading it takes a moment, so keep the answer for a while.
pub fn apps() -> Vec<Item> {
    static KEPT: Mutex<Option<(Instant, Vec<Item>)>> = Mutex::new(None);
    let mut k = KEPT.lock().unwrap();
    if let Some((t, v)) = &*k { if t.elapsed() < Duration::from_secs(600) { return v.clone(); } }
    let mut v = win::installed_apps();
    v.retain(|a| { let n = a.name.to_lowercase(); !["uninstall", "readme", "release notes", "website", "documentation"].iter().any(|w| n.contains(w)) });
    v.sort_by_key(|a| a.name.to_lowercase());
    v.dedup_by(|a, b| a.name == b.name);
    *k = Some((Instant::now(), v.clone()));
    v
}

// ---------- recent files ----------

fn recent_links() -> Vec<(SystemTime, PathBuf)> {
    let dir = std::env::var("APPDATA").map(|a| Path::new(&a).join(r"Microsoft\Windows\Recent")).unwrap_or_default();
    let mut v: Vec<_> = fs::read_dir(dir).into_iter().flatten().flatten().filter(|e| e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk")))
        .filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path()))).collect();
    v.sort_by(|a, b| b.cmp(a));
    v
}
/// Changes whenever a file is opened.
pub fn recent_stamp() -> Option<(SystemTime, usize)> { let v = recent_links(); v.first().map(|f| (f.0, v.len())) }
fn recent() -> Vec<Item> {
    let mut seen = HashSet::new();
    recent_links().into_iter().take(40).filter_map(|(_, l)| win::link_target(&l))
        // Looking for a file on a network drive that is switched off would hang for many seconds.
        .filter(|t| !t.is_empty() && !t.starts_with(r"\\") && seen.insert(t.to_lowercase()) && Path::new(t).exists())
        .filter_map(|t| Some(Item { name: Path::new(&t).file_name()?.to_string_lossy().into_owned(), target: t })).take(10).collect()
}

// ---------- Steam ----------

struct Steam { id: String, name: String, played: u64 }

/// Steam's text format: `"key" "value"` pairs and braces. Returns the pairs in order.
fn pairs(text: &str) -> Vec<(String, String)> {
    let mut out = vec![];
    for line in text.lines() {
        let (mut words, mut word, mut inside, mut chars) = (vec![], String::new(), false, line.chars());
        while let Some(c) = chars.next() {
            match c {
                '\\' if inside => if let Some(n) = chars.next() { word.push(n) },
                '"' => { if inside { words.push(std::mem::take(&mut word)); } inside = !inside; }
                _ if inside => word.push(c),
                _ => {}
            }
        }
        if let [k, v] = &words[..] { out.push((k.to_lowercase(), v.clone())); }
    }
    out
}
fn steam_game(manifest: &str) -> Option<Steam> {
    let p = pairs(manifest);
    let get = |k: &str| p.iter().find(|(n, _)| n == k).map(|(_, v)| v.clone());
    let (id, name) = (get("appid")?, get("name")?);
    // Shared files that Steam installs beside games.
    if id == "228980" || name.starts_with("Proton ") || name.starts_with("Steam Linux Runtime") || !id.bytes().all(|b| b.is_ascii_digit()) { return None; }
    Some(Steam { id, name, played: get("lastplayed").and_then(|v| v.parse().ok()).unwrap_or(0) })
}
fn steam_dir() -> Option<PathBuf> { win::registry_text(r"Software\Valve\Steam", "SteamPath").map(PathBuf::from).filter(|p| p.is_dir()) }
fn steam_games() -> Vec<Steam> {
    let Some(root) = steam_dir() else { return vec![] };
    let mut dirs = vec![root.clone()];
    if let Ok(t) = fs::read_to_string(root.join("steamapps/libraryfolders.vdf")) { dirs.extend(pairs(&t).into_iter().filter(|(k, _)| k == "path").map(|(_, v)| PathBuf::from(v))); }
    let mut seen = HashSet::new();
    let mut v: Vec<Steam> = dirs.iter().flat_map(|d| fs::read_dir(d.join("steamapps")).into_iter().flatten().flatten())
        .filter(|e| { let n = e.file_name().to_string_lossy().to_lowercase(); n.starts_with("appmanifest_") && n.ends_with(".acf") })
        .filter_map(|e| steam_game(&fs::read_to_string(e.path()).ok()?)).filter(|g| seen.insert(g.id.clone())).collect();
    v.sort_by(|a, b| b.played.cmp(&a.played).then(a.name.cmp(&b.name)));
    v
}
/// Steam keeps its box art on disk. Older versions name the file after the game, newer ones give each game a folder.
fn steam_art(cache: &Path, id: &str) -> Option<PathBuf> {
    fn find(d: &Path, name: &str, deep: u32) -> Option<PathBuf> {
        if d.join(name).is_file() { return Some(d.join(name)); }
        if deep == 0 { return None; }
        fs::read_dir(d).ok()?.flatten().filter(|e| e.path().is_dir()).find_map(|e| find(&e.path(), name, deep - 1))
    }
    let old = cache.join(format!("{id}_library_600x900.jpg"));
    if old.is_file() { return Some(old); }
    ["library_600x900.jpg", "library_capsule.jpg", "header.jpg"].iter().find_map(|n| find(&cache.join(id), n, 2))
}

// ---------- Epic ----------

struct Epic { name: String, target: String, exe: String }
fn epic_game(manifest: &str) -> Option<Epic> {
    let j: serde_json::Value = serde_json::from_str(manifest).ok()?;
    let s = |k: &str| j[k].as_str().filter(|s| !s.is_empty()).map(str::to_string);
    if j["bIsApplication"] == false { return None; }
    let app = s("AppName")?;
    let id = match (s("CatalogNamespace"), s("CatalogItemId")) { (Some(n), Some(i)) => format!("{n}%3A{i}%3A{app}"), _ => app };
    Some(Epic { name: s("DisplayName")?, target: format!("com.epicgames.launcher://apps/{id}?action=launch&silent=true"), exe: Path::new(&s("InstallLocation")?).join(s("LaunchExecutable")?).to_string_lossy().into_owned() })
}
fn epic_games() -> Vec<Epic> {
    let d = std::env::var("PROGRAMDATA").unwrap_or(r"C:\ProgramData".into());
    fs::read_dir(Path::new(&d).join(r"Epic\EpicGamesLauncher\Data\Manifests")).into_iter().flatten().flatten().filter(|e| e.path().extension().is_some_and(|x| x == "item"))
        .filter_map(|e| epic_game(&fs::read_to_string(e.path()).ok()?)).collect()
}

/// The picture for a game that starts through a launcher. `art:` marks box art, which fills its tile.
pub fn cover(target: &str) -> Option<String> {
    let png = |f: &str| win::icon_png(f).map(|b| format!("data:image/png;base64,{}", B64.encode(b)));
    if let Some(id) = target.strip_prefix("steam://rungameid/").filter(|i| !i.is_empty() && i.bytes().all(|b| b.is_ascii_digit())) {
        let root = steam_dir()?;
        let art = steam_art(&root.join("appcache/librarycache"), id).and_then(|f| image::open(f).ok()).and_then(|i| {
            let mut out = std::io::Cursor::new(vec![]);
            i.thumbnail(300, 270).to_rgb8().write_to(&mut out, image::ImageFormat::Jpeg).ok()?;
            Some(format!("art:data:image/jpeg;base64,{}", B64.encode(out.into_inner())))
        });
        return art.or_else(|| png(&root.join("steam.exe").to_string_lossy().replace('/', "\\")));
    }
    png(&epic_games().into_iter().find(|g| g.target == target)?.exe.replace('/', "\\"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_steam_files() {
        let lib = "\"libraryfolders\"\n{\n\t\"0\"\n\t{\n\t\t\"path\"\t\t\"D:\\\\Games\\\\Steam\"\n\t\t\"apps\"\n\t\t{\n\t\t\t\"440\"\t\t\"123\"\n\t\t}\n\t}\n}";
        assert_eq!(pairs(lib)[0], ("path".into(), r"D:\Games\Steam".into()));
        let g = steam_game("\"AppState\"\n{\n\"appid\"\t\"440\"\n\"name\"\t\"The \\\"Best\\\" Game\"\n\"LastPlayed\"\t\"17\"\n}").unwrap();
        assert_eq!((g.id.as_str(), g.name.as_str(), g.played), ("440", "The \"Best\" Game", 17));
        assert!(steam_game("\"appid\" \"228980\"\n\"name\" \"Steamworks Common Redistributables\"").is_none());
        assert!(steam_game("\"appid\" \"../1\"\n\"name\" \"x\"").is_none() && steam_game("").is_none());
    }
    #[test]
    fn finds_box_art_in_both_layouts() {
        let t = std::env::temp_dir().join(format!("screens-art-{}", std::process::id()));
        fs::create_dir_all(t.join("20/abc")).unwrap();
        fs::write(t.join("10_library_600x900.jpg"), "x").unwrap();
        fs::write(t.join("20/abc/library_600x900.jpg"), "x").unwrap();
        assert!(steam_art(&t, "10").is_some() && steam_art(&t, "20").is_some() && steam_art(&t, "30").is_none());
        let _ = fs::remove_dir_all(t);
    }
    #[test]
    fn reads_epic_files() {
        let g = epic_game(r#"{"bIsApplication":true,"DisplayName":"Kite","AppName":"Kt","CatalogNamespace":"n","CatalogItemId":"i","InstallLocation":"C:\\G","LaunchExecutable":"k.exe"}"#).unwrap();
        assert_eq!((g.name.as_str(), g.target.as_str(), g.exe.as_str()), ("Kite", "com.epicgames.launcher://apps/n%3Ai%3AKt?action=launch&silent=true", r"C:\G\k.exe"));
        assert!(epic_game("{}").is_none() && epic_game("oops").is_none());
    }
}
