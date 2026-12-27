# Screens

Switchable desktop styles for Windows: 7 layouts and 15 skins that sit over the standard taskbar, and 16 living wallpapers with a clock in the scene, app shelves in 5 designs and 11 desktop pets. Up to 0.2 the app was called Facet.

## Building
Tauri 2 app. `ui/` is plain HTML, CSS and JavaScript; `src-tauri/` is Rust.

- On Windows: install Rust, then run `cargo build --release` in `src-tauri`.
- From Linux: add the `x86_64-pc-windows-gnu` target and mingw-w64, then `cargo build --release --target x86_64-pc-windows-gnu`. Ship `WebView2Loader.dll` beside the exe.
- Open `ui/index.html` in a browser to work on styles without the app.
- `screens.exe --selftest` writes `screens-selftest.json` with what each Windows call returned.

Add a preset: one line in `PRESETS` in `ui/data.js`. Add a pet: a drawing function in `ui/pets.js`. Shelf contents come from `src-tauri/src/shelves.rs`. Add a skin: a name in `SKINS`, variables in `ui/skins.css`, a painter in `ui/walls.js`.
Fonts in `ui/fonts` are from Fontsource under the SIL Open Font License.
