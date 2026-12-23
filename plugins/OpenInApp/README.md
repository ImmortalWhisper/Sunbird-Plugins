# OpenInApp for Sunbird

Right-click a message and choose **Open in app…** to review and open supported page links in Windows apps. This is a **message menu** adaptation for stock Windows x64 Sunbird. Normal clicks and profile buttons keep Discord's behavior.

## Install

1. Install the apps you use and check their Windows protocol associations.
2. Download [OpenInApp.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/OpenInApp.js) and install it through Sunbird’s Plugins page. Enable it and review the native access request.
3. Approve **native** access only if you trust this plugin. Native code runs inside the client with its privileges. Declining leaves this plugin inactive. The first menu use asks Sunbird to load the matching [Windows x64 DLL](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/OpenInApp.dll) from the GitHub release. Sunbird checks the SHA-256 pinned in the script. You only install the JS file.
4. In the plugin settings, turn off any apps you do not want in the menu.

## Supported pages

| App | HTTPS pages |
| --- | --- |
| Spotify | Tracks, albums, artists, playlists, episodes, shows, user profiles and prereleases on open.spotify.com |
| Steam | Store app, package and bundle pages, Steam Community groups and profiles |
| Epic Games Launcher | Product pages on store.epicgames.com |
| TIDAL | Tracks, albums, artists, playlists, users, videos and mixes |
| iTunes | Apple Music albums, songs, artists, playlists and curators with simple names and IDs |
| VRCX | VRChat home pages for users, worlds, avatars and groups with standard IDs |
| Telegram | Public t.me usernames of 5 to 32 characters |

The plugin considers the first 12 distinct candidate URLs in a message. Use whitespace-separated, visible HTTPS links. A matching domain can show the menu even if the page is unsupported. The helper checks the page type and ID before showing the final confirmation and again before handoff. It constructs the app URI locally and requests [Windows URI activation](https://learn.microsoft.com/en-us/uwp/api/windows.system.launcher.launchuriasync) on a worker thread. No link resolution, shell commands, Discord hooks or background message scans are used.

Only simple ASCII paths are supported. Short links, Markdown links, encoded names, unusual query syntax, invite tokens and Steam run/install commands are outside scope. Query strings and fragments are discarded, so a song selection inside an album query opens the album. The confirmation shows the normalized page and app URI. Windows chooses the registered handler. Acceptance cannot guarantee that an app displayed the requested page.

## Build and test

Use Windows x64, Rust stable with MSVC, Visual Studio C++ Build Tools, Node 22 or newer and Python 3. The GNU toolchain failed local ABI checks. Build with MSVC.

```powershell
$env:RUSTFLAGS = "-C target-feature=+crt-static"
cargo +stable-x86_64-pc-windows-msvc test --locked
cargo +stable-x86_64-pc-windows-msvc build --locked --release
node test.mjs
```

The DLL is built as `target/release/open_in_app.dll`. When making a new release, name the asset `OpenInApp.dll` and update both the exact release URL and the SHA-256 in the script. Run `py verify.py path/to/OpenInApp.dll OpenInApp.js` to check the pinned hash, load the library and exercise its ABI without opening any apps.

Tested with Rust unit tests, Node fixtures, and a local DLL smoke test. Type-checked against [Sunbird 3b302f7](https://github.com/sunbird-tools/sunbird/blob/3b302f7453b153f6c09f8a2223ecf631cc49bb5b/crates/runtime/phoenix.d.ts). No live Discord or third-party app handoffs were tested.

An original implementation inspired by [Equicord OpenInApp](https://github.com/Equicord/Equicord/tree/main/src/plugins/openInApp) by Ven and surgedevs. Licensed under [GPL-3.0-or-later](LICENSE).
