# WhoReacted

Browse the people who reacted to a message in Discord Phoenix on Windows x64. Each row shows an avatar, a display name when available and a username. A dropdown separates emoji and super reactions. Use **Next** and **Previous** to move through twelve people at a time.

## Install and use

1. Download [who-reacted.wasm](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/who-reacted.wasm).
2. In **Settings → Sunbird → Plugins → + File**, select the WASM file and enable the plugin.
3. Right-click a message and choose **Who reacted?** Choose an emoji to load its first page. **Refresh** reloads the displayed page. Reopen the dialog to refresh the emoji choices and counts.

## What you can expect

The dialog uses stock [Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b). Stock does not draw avatars inside the reaction buttons. The menu action also appears on messages without reactions, where it shows a brief notice.

The plugin uses **Discord read** to check the exact message in the selected channel, then [request the selected reaction](https://docs.discord.com/developers/resources/message#get-reactions). Reads start only when you open the dialog or use its controls. A forbidden or deleted message cannot be browsed. The plugin does not retry rate limits automatically. [Avatar images](https://docs.discord.com/developers/reference#image-formatting) use static Discord CDN URLs, including default avatars. No external server or persistent history is used.

The **gateway** permission lets the plugin discard data for deleted messages and invalidate previews when reactions change. It also gives access to the drawn message for the optional preview. Switching accounts clears the gallery.

**Experimental inline preview.** On a host implementing [Sunbird PR 874](https://github.com/sunbird-tools/sunbird/pull/874), the plugin also offers the first three avatars from each inspected emoji's first page for the last message opened. This is an optional integration with an unmerged proposal. It only draws if the displayed message still matches the reaction snapshot. Opening a different message, an account switch or a new reaction clears cached previews. The stock build does not require the proposal. No live UI or patched-host test has been performed.

## Build and test

Use PowerShell 7, Git, Rustup and Binaryen with `wasm-opt` on PATH. Run `./build.ps1` to fetch the pinned SDK into `.sunbird`, build with Sunbird's plugin-pack and print the SHA-256 of the WASM in `dist`.

The standalone tests cover route encoding, normal and burst separation, avatar hashes, default avatars, name handling and cursor navigation.

```powershell
rustc +stable --edition 2024 --test plugins/who-reacted/src/model.rs -o dist/model-tests.exe
./dist/model-tests.exe
```

For optional offline integration tests, use the pinned SDK checkout created by the build. Prepare [Sunbird's plugin harness](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b/crates/plugin-harness) with `SUNBIRD_STAND_IN` set to its stand-in library and `SUNBIRD_EVENTS` pointing to a directory containing the Windows event list as `windows.events`. Then run

```powershell
$env:SUNBIRD_PLUGINS = (Resolve-Path dist).Path
Copy-Item tests/gallery.rs .sunbird/crates/plugin-harness/tests/gallery.rs
Push-Location .sunbird
try { cargo +stable test --locked -p plugin-harness --test gallery }
finally { Pop-Location }
```

These scenarios use scripted replies and no real account. The release was built and its standalone tests run offline. No live Discord connection was made.
