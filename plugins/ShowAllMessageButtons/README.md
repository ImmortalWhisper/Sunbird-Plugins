# ShowAllMessageButtons

Hover over a message to see the controls Phoenix normally offers when Shift is held. Phoenix chooses the available actions for each message. This can replace quick reactions with other actions and change whether More or Delete appears. The actual Shift key and unrelated keyboard shortcuts are unaffected.

**Requires [Sunbird PR #946](https://github.com/sunbird-tools/sunbird/pull/946) on Windows x64.** The [stock prerelease at 3b302f74](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) lacks this switch. The plugin reports an error if the runtime cannot provide it. The [proposed runtime change](https://github.com/ImmortalWhisper/sunbird/tree/6f51fe71ed52d2444d1586235d4b7a5e84747fd8) includes the Windows layout check.

## Install

1. Use a Windows x64 Sunbird build containing the runtime change.
2. [Download show-all-message-buttons-win.wasm](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/show-all-message-buttons-win.wasm).
3. Open **User Settings → Sunbird Settings → Plugins → Install from File**, select the file and enable it. Reopen the channel if the previous toolbar was already drawn.
4. Disable the plugin to restore the usual toolbar when no other plugin holds this switch.

The plugin holds one Sunbird tweak. It has no network or native plugin grants, reads no message contents and sends no requests. The runtime selects Phoenix's own expanded layout and leaves action eligibility to the client.

Inspired by [Nuckyz’s ShowAllMessageButtons for Vencord](https://github.com/Vendicated/Vencord/tree/main/src/plugins/showAllMessageButtons) and the layout description in the [Sunbird macOS plugin](https://github.com/sunbird-tools/plugins/tree/main/show-all-message-buttons). This separate Windows implementation uses a distinct plugin ID.

## Build and test

Run `./build.ps1` in PowerShell 7 with Git, stable Rust via Rustup, a native linker and Binaryen 134.a on PATH or `WASM_OPT` pointing to `wasm-opt`. The script fetches the pinned SDK and packages `dist/show-all-message-buttons-win.wasm`. The stock SDK accepts new tweak names as strings. Runtime support still requires the PR.

Run the following in a checkout of the linked Sunbird change on Windows x64 with its build dependencies installed. Set `$fixture` to the path to an offline Windows x64 Discord executable.

```powershell
cargo test --locked -p phoenix-runtime -p phoenix-runtime-desktop --lib expanded_message_toolbar
cargo run --locked -p sigscan -- $fixture check --only 'expanded message toolbar'
```

The WASM package built successfully. Standalone Rust checks found one matching layout builder and verified its entry with Sunbird’s hookability check on Windows x64 2.0.101321, 2.0.101652 and 2.0.101989. The forwarding test verified the layout selector, other arguments and release behavior. Live rendering remains unverified.
