# FixSpotifyEmbeds

Right-click a Spotify preview in a message and choose **Open Spotify embed with volume**. The plugin opens the official [Spotify Embed](https://developer.spotify.com/personal/documentation/embeds) in a separate Windows player. If the message contains several embeds, choose one from the list. Press Play and use the slider when the player has an active Windows audio session.

**The original inline player is unchanged.** Pause it first to avoid overlapping playback. This plugin opens one player at a time. Close the window before selecting a different embed.

## Install

Requires Windows x64, the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) and Sunbird's native plugin support. The API target is [Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b).

1. Download **fix-spotify-embeds.js** from [Releases](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/tag/windows-2026.12.22). The source template plugin.js does not contain a DLL hash and cannot be installed directly.
2. Choose **Open Plugins Folder** in Sunbird's Plugins settings and copy the release JS there. Reload plugins or restart the client.
3. Enable the plugin. Review its code and accept Sunbird's native code prompt only if you trust it. The plugin requests SpotifyPlayer.dll from the matching GitHub release on first use. Sunbird checks its SHA-256 against the hash in the JS before loading it.

## Permissions and limitations

Native code runs inside the Discord process with the user's privileges. The plugin uses no Discord API calls or client hooks. Its message action looks for Spotify track, album, artist, playlist, show and episode embeds. It passes only the resource type and 22-character ID to the DLL. The native player validates them again and constructs its own Spotify URL.

The player uses an exclusive WebView2 data directory under `%LOCALAPPDATA%\FixSpotifyEmbeds\WebView2` and opens an InPrivate profile. Spotify receives a web request when the player opens. It can load its own resources. Top-level navigation is restricted to the selected embed. New windows, downloads and web permission requests are declined. The player has no access to your normal browser's Spotify login. Provider playback limits, previews, availability and rights still apply.

The slider adjusts an active, single-process Windows audio session whose process belongs to this WebView2 environment. It does not set device volume or adjust the Spotify desktop app. The control stays disabled if there is no matching session on the default multimedia output. The initial audio level comes from Windows. Audio routing overrides and some browser builds may prevent a match.

## Build and test

Use PowerShell 7, Node 22 or newer and Visual Studio Build Tools with the x64 desktop C++ workload. Run `./build.ps1` from this directory. The script verifies the pinned WebView2 SDK, compiles and runs a hidden offline player test, builds the release DLL, inserts its hash into the JS, then runs the Node tests. Files appear under build. To distribute a new build, update the release URL and version and publish exactly the matching pair.

Tests cover resource validation, the native ABI version, an isolated silent audio session, Windows volume set and readback, WebView2 navigation and process ownership, SHA-256 pinning, multiple embeds, rejected native access and unloading. The JS also passed strict TypeScript checks against the target and an offline rquickjs 0.15 smoke test. WebView2 and volume control were tested separately. The hidden browser did not start audio automatically. Live Spotify playback, browser audio-session matching during playback and the complete Discord integration remain unverified.

The DLL links Microsoft's WebView2 loader. See [license](WEBVIEW2-LICENSE.txt) and [notices](WEBVIEW2-NOTICE.txt).
