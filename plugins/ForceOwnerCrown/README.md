# Force Owner Crown

Enables Discord’s built-in owner crown in the server member list on Windows x64. Discord provides the icon, translated tooltip, spacing and theme. Version 2 removes the custom SVG and channel polling from version 1.

> **Requires [Sunbird PR #940](https://github.com/sunbird-tools/sunbird/pull/940).** The unmodified Sunbird prerelease at `3b302f74` lacks the required API. Use a build containing the [native crown change](https://github.com/ImmortalWhisper/sunbird/tree/2f4b403f883eb9c4ec4b554dd13e7f0cd372a3a3). The Windows x64 layout check passed for Discord 2.0.101989. Versions 2.0.101652 and 2.0.101321 are unsupported.

**[Download Force Owner Crown v2.0.0](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/force-owner-crown.wasm)**

## Install

1. On a compatible Sunbird build, disable any earlier copy of Force Owner Crown.
2. Choose **User Settings → Sunbird Settings → Plugins → Install from File**.
3. Select `force-owner-crown.wasm`, review the Gateway permission and enable the plugin.
4. Open a server’s member list and find its owner. Disable the plugin to restore Discord’s usual visibility rule.

## How it works

Adapted from Selene’s Always Owner Crown. The Gateway grant lets the plugin read guild and owner IDs from the local guild cache and observe server changes. It passes these pairs to Sunbird’s `ui.set-member-owners` API. On account switches it clears the previous mapping before loading the new one.

The runtime fills an empty owner indicator only for a matching server and member. Existing crowns, group DMs and chat headers stay untouched. Everything is local. The plugin makes no network requests, stores no personal data and changes no server permissions.

## Build and test

Use PowerShell 7, Git, Rustup with stable Rust, a native linker, and Binaryen 134.a with `wasm-opt` on PATH or `WASM_OPT` set to its path. Rustup installs the plugin’s pinned nightly toolchain.

```powershell
./build.ps1
python tests/test_owner.py -v
```

The build script fetches the pinned Sunbird PR revision into `.sunbird` and writes `dist/force-owner-crown.wasm`. The Python tests run the plugin’s actual query against a synthetic SQLite cache.

A separate Windows runtime test loaded the packaged component with simulated guilds and a recording implementation of the native mount. It checked that a new account received a fresh owner map, the previous map was cleared and no member-name decoration was registered. Live Discord rendering remains unverified.


## Previous release

[Legacy v1 download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/force-owner-crown-legacy.wasm) adds a separate gold icon and can show two crowns. It does not enable the native crown. Install only one version.
