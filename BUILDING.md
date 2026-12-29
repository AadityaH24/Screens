# Building Screens

- **On Windows:** install Rust, then run `cargo build --release` in `src-tauri`.
- **From Linux:** add the `x86_64-pc-windows-gnu` target and mingw-w64, then run `cargo build --release --target x86_64-pc-windows-gnu`. Ship `WebView2Loader.dll` beside the exe.
- **Styles only:** open `ui/index.html` in a browser. It runs with sample apps.
- **Check the parts:** `node --test`.
- **Check a PC:** `screens.exe --selftest` writes `screens-selftest.json` with what each Windows call returned.

## Adding things

- **Preset:** one line in `PRESETS` in `ui/data.js`.
- **Part of a template:** a line in `PARTS` in `ui/compose.js`, which decides what every part looks like and whether it shows. Drawing code asks `COMPOSE.of(settings, part)` for its look.
- **Skin:** a name in `SKINS`, variables in `ui/skins.css`, a painter in `ui/walls.js`.
- **Pet:** a drawing function in `ui/pets.js`.
- **Living wallpaper:** a scene in `ui/live.js`.
- **Shelf contents:** `src-tauri/src/shelves.rs`.

## Microsoft Store package

`store/identity.env` holds the names from Partner Center. On Windows, `store\build.ps1` makes the package in `store\out`; GitHub does the same on every change and tries the result on a Windows machine (see **Actions**, *Store package*). The listing text is in `store/LISTING.md`.

To try the package without signing it, turn on **Developer Mode** in Windows settings, then run `Add-AppxPackage -Register store\out\package\AppxManifest.xml` in PowerShell.
