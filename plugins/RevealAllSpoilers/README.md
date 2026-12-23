# RevealAllSpoilers

Read a message's text spoilers together or reveal text spoilers throughout one channel. A separate preview opens the message's spoiler images and text together. This is a partial port for Windows x64 on [stock Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b).

## Install and use

Download [reveal-all-spoilers.wasm](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/reveal-all-spoilers.wasm). In Discord Phoenix, choose **Settings → Sunbird → Plugins → + File**, select the component and enable it.

- Right-click a message and choose **Reveal text spoilers in this message**. A line below the message shows each hidden passage. Use the same menu to hide those lines.
- Use the channel toolbar button or **Reveal text spoilers in this channel** in a message menu. This applies to rows as they appear, including new messages. You can hide individual previews. Toggling the channel again clears individual choices.
- On eligible messages, **Preview spoiler images and text** opens a page with the hidden passages and all eligible images. Close the page to dismiss it.

## Scope and privacy

Sunbird's message decorations supply the previews. Discord's original masks remain in place. The channel action covers text only. The image page accepts explicitly named `SPOILER_` JPEG, PNG, GIF and WebP attachments with known dimensions and matching Discord CDN URLs. It skips attachments flagged for explicit media, gore or self-harm. It excludes videos, embeds, forwarded snapshots and other file types. Expired attachments may fail to load.

The gateway grant gives the plugin access to drawn messages and edit notifications. It reads local message rows and requests redraws after edits when available. Phoenix loads eligible pictures when you open their preview. No message writes, history downloads or saved spoiler choices. One channel can be selected at a time. Its selection lasts until you change it, choose another channel, switch accounts or unload the plugin. Unusual Markdown or stale rendered rows can affect previews.

## Build and test

Use PowerShell 7, Git, Rustup with stable Rust, and Binaryen's `wasm-opt` on PATH. The build script checks out the pinned SDK under `.sunbird` and uses the plugin workspace's pinned nightly toolchain.

```powershell
./build.ps1
rustc +stable --edition=2024 --test plugins/reveal-all-spoilers/src/logic.rs -o dist/logic-tests.exe
./dist/logic-tests.exe
```

The release component was built and validated by Sunbird's plugin-pack. Nine native Rust tests cover spoiler parsing, code spans, channel isolation, individual overrides, image eligibility and sizing. No live Discord or Windows UI testing was performed.
