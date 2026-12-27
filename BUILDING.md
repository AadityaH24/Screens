# Building Facet
Tauri 2 app. `ui/` is plain HTML, CSS and JavaScript; `src-tauri/` is Rust.

- On Windows: install Rust, then run `cargo build --release` in `src-tauri`.
- From Linux: add the `x86_64-pc-windows-gnu` target and mingw-w64, then `cargo build --release --target x86_64-pc-windows-gnu`. Ship `WebView2Loader.dll` beside the exe.
- Open `ui/index.html` in a browser to work on styles without the app.
- `facet.exe --selftest` writes `facet-selftest.json` with what each Windows call returned.

Add a preset: one line in `PRESETS` in `ui/data.js`. Add a skin: a name in `SKINS`, variables in `ui/skins.css`, a painter in `ui/walls.js`.
Fonts in `ui/fonts` are from Fontsource under the SIL Open Font License.
