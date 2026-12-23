# PictureInPicture for Sunbird

Right-click a message with a video attachment and choose **Picture in Picture**. Pick the clip if the message has several. A small Windows player stays above other windows and keeps playing while you change channels or applications. Opening another clip replaces the first one.

## Install

For Windows x64 with Windows Media Foundation and the Sunbird prerelease API at [3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b).

1. Download [picture-in-picture.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/picture-in-picture.js).
2. Open Settings → Sunbird → Plugins → + File and select that file.
3. Review Sunbird's native code prompt. Approve only if you trust this code. The plugin loads the release's **pip.dll** on first use through Sunbird's SHA-256 checked native loader. No separate DLL installation is needed.

Native code runs inside the Discord process. This library creates a separate player window using Windows Media Foundation. It does not install hooks. The selected HTTPS attachment URL, including its query, goes to the Windows media player API. The plugin does not log or store the URL. Windows may buffer media. Disabling the plugin or switching accounts closes its player.

## Controls

Drag the title bar to move the player. Drag the edges to resize it.

| Input | Action |
| --- | --- |
| Click the video or press Space | Pause or resume |
| Left / Right | Seek back or forward five seconds when available |
| M | Mute or unmute |
| Esc or the close button | Close |

Playback starts independently at the beginning. Pause any inline playback yourself. The action accepts Discord attachment paths on cdn.discordapp.com and media.discordapp.net ending in MP4, M4V, MOV, WebM or WMV. Codec availability depends on Windows. Some formats and network sources may fail, especially expired links or non-seekable files. There is no third-party site, livestream, arbitrary link or inline timeline integration. The action needs attachment metadata in the message menu.

## Build and test

From an x64 Native Tools Command Prompt with MSVC C++20 and the Windows SDK, run `build.cmd`. The DLL is in `dist\pip.dll`. For your own release, update the URL and SHA-256 constant in the JS to match your build. Use `Get-FileHash dist/pip.dll` in PowerShell. Different SDKs or compiler builds can produce different hashes.

The v1.0.0 release DLL SHA-256 is `42cf49120b6428d90cf66b44126a5dc2eff762a462926d0cdf93d5f54445c84e`.

The tests use a silent local fixture. The test executable sends it directly to the player routine with a hidden window. The DLL's public entry point accepts only validated HTTPS attachment URLs. With FFmpeg, Node 22+ and TypeScript available, run these commands in PowerShell after building. Point `$env:SUNBIRD` at a checkout of the pinned source.

```powershell
ffmpeg -f lavfi -i testsrc2=size=320x180:rate=30 -t 10 -an -c:v libx264 -pix_fmt yuv420p dist/sample.mp4
./dist/test.exe "$PWD/dist/sample.mp4"
node --test test.mjs
tsc --allowJs --checkJs --noEmit --strict --target es2022 "$env:SUNBIRD/crates/runtime/phoenix.d.ts" picture-in-picture.js
```

Offline verification covered H.264 playback, topmost style, pause and resume, a seek command, shutdown, URL filtering, menu selection, permission errors, cancellation, retry and the DLL pin. No live Discord client or CDN playback was tested.
