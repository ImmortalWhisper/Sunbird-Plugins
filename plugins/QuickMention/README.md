# QuickMention

Hover over a message and click **@ Mention author** to insert the author's mention and a space at the cursor. You can edit the draft before sending it. The plugin sends nothing, uses no network permissions and stores no data.

Sunbird's bundled [Quick Mention](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b/plugins/quick-mention) uses the context menu. This independent implementation uses `ui.add-message-button` and has a separate plugin ID so both can coexist. Inspired by [kemo’s QuickMention for Vencord](https://github.com/Vendicated/Vencord/tree/main/src/plugins/quickMention).

## Install

1. [Download quick-mention-toolbar.wasm](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/quick-mention-toolbar.wasm).
2. Open **User Settings → Sunbird Settings → Plugins → Install from File** and select the downloaded file.
3. Review the plugin and its permissions, then enable it. Disable the plugin to remove its shortcuts.

## Compatibility

Targeted at [Sunbird prerelease 3b302f74](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) on Windows x64. The button needs the desktop message toolbar and an author ID. It can be visible in read-only channels because the SDK does not expose per-channel send permissions. If the open channel cannot be identified or differs from the message's channel, the plugin refuses to insert anything. The local tests cover this check and exact mention formatting.

## Build and test

Use PowerShell 7, Git, stable Rust via Rustup, a native linker and Binaryen 134.a. Put `wasm-opt` on PATH or set `WASM_OPT` to its path. The build script checks out the pinned SDK and uses Sunbird’s plugin packer. Rustup supplies the plugin’s pinned nightly toolchain.

```powershell
./build.ps1
rustc +stable --edition 2024 --test plugins/quick-mention-toolbar/src/mention.rs -o dist/spec.exe
./dist/spec.exe
```

These tests run the decision logic locally. The release was built with the pinned SDK. Live Discord interaction and rendering remain unverified.
