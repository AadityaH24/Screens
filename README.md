# Screens

**Make your Windows desktop look like something else entirely.** Screens replaces the look of the standard taskbar with designed bars, docks and islands, and fills the empty desktop with living wallpapers, app shelves and small pets.

![Six Screens presets, one after another](docs/images/styles.gif)

### [Download the latest version](https://github.com/AadityaH24/Screens/releases/latest) · [What it does](#what-it-does) · [Questions](#questions)

> Screens is an early build. It has been tested in a browser and a Windows emulator but not yet fully on real PCs, so expect some rough edges. Quitting puts your own taskbar and wallpaper back.

## What it does

**15 presets, one shortcut.** Press Ctrl+Alt+Right for the next look. Mix any of 7 layouts with any of 15 skins, change the colour, size and roundness, and save your own. The **Custom** tab has a page for each part (bar and dock, skin, wallpaper, clock, shelves and pets) and a preview, so nothing on your desktop changes until you press **Apply**.

| | |
|---|---|
| ![Glass Island](docs/images/glass-island.jpg) **Glass Island** | ![Night City](docs/images/night-city.jpg) **Night City** |
| ![Green Hills](docs/images/green-hills.jpg) **Green Hills** | ![Loud Rail](docs/images/loud-rail.jpg) **Loud Rail** |
| ![Quiet Notch](docs/images/quiet-notch.jpg) **Quiet Notch** | ![Drafting Table](docs/images/drafting-table.jpg) **Drafting Table** |
| ![Toybox](docs/images/toybox.jpg) **Toybox** | ![Soft Island](docs/images/soft-island.jpg) **Soft Island** |

**Only the parts you want.** Use just an island, just a dock or just a clock, or build your own desktop from the top bar of one preset, the dock of another and the wallpaper of a third.

**Living wallpapers.** 16 moving scenes, each with a clock drawn into it: written in fog, pressed into sand, made of cloud. They stop when windows cover the desktop, during games and while you are away, and slow down on battery.

**App shelves.** Games, Work and Recent sit on your desktop in five designs. Games come from Steam and Epic by themselves. Drag a shelf anywhere and it stays there, also when you switch style.

**Pets.** Pick them up, throw them, play ball or give them a treat. They walk along the dock, dance to your music and nap when you are away.

![The 11 pets: Byte, Jelly, Volt, Wisp, Bubbles, Mochi, Quack, Fold, Tock, Tilde and Floppy](docs/images/pets.jpg)

**Share mode.** One switch, or Ctrl+Alt+H, hides recent files, window and song titles and the pets before others see your screen.

**Out of the way when you work.** Apps still maximize and go fullscreen over the whole screen.

*Pictures are from the app's built-in preview, with sample apps and files.*

## Install

1. Download `Screens-0.6-windows.zip` from the [latest release](https://github.com/AadityaH24/Screens/releases/latest) and unzip the whole folder.
2. Open `screens.exe`. Nothing is installed.
3. Pick a preset, then turn the **Windows taskbar** switch off when you are happy. In version 0.6 it is under **Settings**.

Windows may say the publisher is unknown, because this build is not signed yet. If you downloaded it from this page and want to go ahead, choose **More info**, then **Run anyway**. The release lists a SHA-256 checksum, so you can check your copy first.

Made for 64-bit Windows 11.

## Shortcuts

| Keys | What happens |
|---|---|
| Ctrl+Alt+Right / Left | Next or previous style |
| Ctrl+Alt+S | Style window |
| Ctrl+Alt+Space | App ring at the pointer |
| Ctrl+Alt+T | Windows taskbar on or off |
| Ctrl+Alt+B | Bar and dock on or off |
| Ctrl+Alt+H | Share mode on or off |

## Questions

**How do I get my normal desktop back?** Right-click the Screens tray icon and choose **Quit and restore Windows**. If the taskbar is ever missing, press Ctrl+Alt+T.

**Does it send anything anywhere?** Screens itself sends nothing. Your settings, recent files and game list are read on your PC and stay there. Its windows are drawn by Microsoft's WebView2, which is part of Windows 11. See the [privacy policy](PRIVACY.md).

**What is missing?** It works on the main screen only and does not show other apps' tray icons.

**How do I remove it?** Turn off **Start with Windows** under **Settings** in the style window, quit, then delete the folder and `%APPDATA%\app.screens.desktop`.

## Build it yourself

See [BUILDING.md](BUILDING.md). Screens is made with [Tauri 2](https://tauri.app): plain HTML, CSS and JavaScript in `ui/`, and Rust in `src-tauri/`.

## License

Copyright (C) 2026 AadityaH24. Screens is free software under the [GNU General Public License, version 3](LICENSE). You may use, study, share and change it. If you share a changed version, it has to be open source under the same license. It comes with no warranty.

The fonts in `ui/fonts` are from [Fontsource](https://fontsource.org) and keep their own license, the SIL Open Font License.
