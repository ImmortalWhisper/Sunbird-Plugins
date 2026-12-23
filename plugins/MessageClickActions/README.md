# MessageClickActions

Double-click your own message to edit it or another person's message to reply. Choose **Edit**, **Reply** or **Do nothing** for your own messages. Replies to other people have an independent switch. You can require Ctrl, Shift, either one, both together or Alt.

**Backspace + click is off by default.** Enabling it immediately deletes your own clicked message without confirmation. The plugin needs the Discord write grant for this optional shortcut. It sends only a deletion request for the clicked message, checks ownership again before sending and allows just one pending deletion. The usual Delete menu is unchanged. It does not store message history.

Turn off TapTap and Quick Delete first to avoid duplicate handlers. Sunbird includes [TapTap](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b/plugins/taptap) and [Quick Delete](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b/plugins/quick-delete) as separate plugins. This independent implementation adds combined key choices and separate controls for your own messages. Inspired by [Ven’s MessageClickActions for Vencord](https://github.com/Vendicated/Vencord/tree/main/src/plugins/messageClickActions).

## Install

1. [Download message-click-actions.wasm](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/message-click-actions.wasm).
2. Open **User Settings → Sunbird Settings → Plugins → Install from File** and select the downloaded file.
3. Review the plugin and its permissions, then enable it. Disable the plugin to remove its shortcuts.

## Compatibility

Targeted at [Sunbird prerelease 3b302f74](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) on Windows x64. Native edit and reply require a supported message row. Loading and ephemeral messages are ignored. Reply mentions follow the client. The deletion shortcut excludes moderator and app-owned messages by design. Disabled shortcuts cannot undo a deletion already sent. Local tests cover modifier combinations, independent bindings, missing IDs and account changes.

## Build and test

Use PowerShell 7, Git, stable Rust via Rustup, a native linker and Binaryen 134.a. Put `wasm-opt` on PATH or set `WASM_OPT` to its path. The build script checks out the pinned SDK and uses Sunbird’s plugin packer. Rustup supplies the plugin’s pinned nightly toolchain.

```powershell
./build.ps1
rustc +stable --edition 2024 --test plugins/message-click-actions/src/binding.rs -o dist/spec.exe
./dist/spec.exe
```

These tests run the decision logic locally. The release was built with the pinned SDK. Live Discord interaction and rendering remain unverified.
