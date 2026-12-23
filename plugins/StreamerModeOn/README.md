# StreamerModeOn for Sunbird

**Partial port for Windows x64.** When your Discord voice state starts showing a screen share, this plugin temporarily mutes app sounds and collapses the channel list. You can also hide the friend and message request counters. Each control is independent. Ending the share, leaving the call, switching accounts or disabling the plugin releases its effects. Other plugins can continue to hold the same controls.

## Privacy limits
Sunbird at [3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) does not expose a built-in Streamer Mode switch. This plugin applies only the local controls above. Current conversations, personal details, invite links, desktop notifications and other information can still appear on screen. Sound suppression includes call rings but leaves voice, media and system sounds alone. Choose a safe window before sharing. Detection follows the voice state event, so the first frames may precede any change.

## Install

1. Download [streamer-mode-on.wasm](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/streamer-mode-on.wasm).
2. In Windows x64 Sunbird prerelease, go to Settings → Sunbird → Plugins → + File. Select the download and enable the plugin.
3. Choose your controls on its settings page. For best detection enable it before connecting, then restart the client before the first share.

The gateway grant observes READY and voice state updates. No account settings are written. No events or identifiers are logged or saved. The active account and session are compared in memory. If installed after READY or after switching accounts, detection relies on account ID alone until another READY and may respond to the same account on another device. An existing share may go undetected until a new update. A missing end event can leave controls active until you disable the plugin.

## Build and check

Run `./build.ps1` from PowerShell 7 with Git, Rustup (stable plus the nightly and components in `plugins/rust-toolchain.toml`) and Binaryen's `wasm-opt` on PATH. The script checks out the pinned Sunbird SDK and calls its plugin packer. Output goes to `dist`.

Run the state tests independently from the repository root.

```powershell
New-Item -ItemType Directory -Force target | Out-Null
rustc +stable --edition 2024 --test plugins/streamer-mode-on/src/share.rs -o target/share-tests.exe
./target/share-tests.exe
```

The package was built against the pinned SDK. Three offline tests cover start/stop, duplicate and irrelevant events, disconnect, other devices, late enable and switching accounts. Live Discord behavior has not been tested.
