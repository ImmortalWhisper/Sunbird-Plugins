# BetterUploadButton

**Requires [Sunbird PR #945](https://github.com/sunbird-tools/sunbird/pull/945).** Stock Sunbird at 3b302f74 lacks this API. On that build the plugin displays a dependency notice and adds no buttons.

This Windows x64 plugin adds an upload arrow beside Discord's emoji button. It leaves the existing plus button and its full menu in place.

| Gesture | Result |
| --- | --- |
| Left-click the arrow | Ask Discord to open its own upload picker. Select files and send normally. |
| Right-click the arrow | Expand an inline menu with GIF and emoji buttons beside the upload arrow. |
| Left-click a picker in the row | Invoke the selected picker and collapse the menu. |
| Right-click again or wait ten seconds | Collapse the menu. |

The inline menu contains the three supported pickers. Other actions remain in Discord's plus menu. The plugin receives no selected paths or file contents and never sends a message.

## Install on a compatible build

1. Use a Windows x64 Sunbird build with the [composer picker API](https://github.com/ImmortalWhisper/sunbird/commit/97c58445) and its supporting hooks. The patch targets [Sunbird prerelease 3b302f74](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) and Discord Phoenix 2.0.101989.
2. Download [BetterUploadButton.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/BetterUploadButton.js).
3. In Sunbird's Plugins settings, install from a file, select the script and enable it. No native library or additional plugin grants are needed.

The host dispatches the [default Discord shortcuts](https://support.discord.com/hc/en-us/articles/31232432266647-Discord-Commands-Shortcuts-and-Navigation-Guide) for upload, GIFs and emoji in the current window. Unsupported or remapped shortcuts may have different effects. The button appears only when the required composer and shortcut hooks are available. No live client has been tested.

## Development

The source file is the complete plugin. Run the Node fixture tests and TypeScript check from this repository with Node 22 or newer and a checkout of Sunbird PR #945.

~~~powershell
node --test
npx --yes --package=typescript@5.9.3 tsc --allowJs --checkJs --noEmit --strict --skipLibCheck --target es2022 "path/to/sunbird/crates/runtime/phoenix.d.ts" BetterUploadButton.js
~~~

The six fixtures exercise dependency detection, left/right behavior, selection, cleanup, stale timers and failure recovery. The runtime patch has separate Rust tests for shortcut selection and mouse routing. The fixtures do not verify a live Discord keymap.
