# JumpToTop

Jump to the first message you can read in the current channel. Click **Jump to first message** in the channel toolbar, or right-click a message and choose the same action. The menu works in layouts without a member list button, including DMs.

## Install

Download [JumpToTop.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/JumpToTop.js). In Discord Phoenix on Windows x64, open **Settings → Sunbird → Plugins → + File**, select the file and enable the plugin. The JavaScript source is the installable build. It targets [stock Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b).

## Behavior and limits

The plugin uses the `discord-read` grant only on demand. It requests a single [history entry](https://docs.discord.com/developers/resources/message#get-channel-messages) after snowflake 1. It reads channel metadata if needed to distinguish servers, threads, DMs and group DMs. It passes the returned message ID to a `discord://` link. It stores no history and sends no edits. Repeated clicks during a lookup share one request.

History permissions apply. Empty channels and unavailable history may look identical. Windows must associate the Discord protocol with your intended Phoenix installation. If another client owns that association, the link may open there. Sunbird cannot confirm which window handled the link. The toolbar position and icon depend on Phoenix's current layout and icon set.

## Verification

Run from this directory with Node.js 22 or later. Replace `$sunbird` with the path to the pinned Sunbird checkout.

```powershell
node --check JumpToTop.js
node --test tests.mjs
npx --yes -p typescript@5.9.3 tsc --target es2020 --strict --allowJs --checkJs --noEmit "$sunbird/crates/runtime/phoenix.d.ts" JumpToTop.js
```

The tests run the plugin in an isolated JavaScript context with simulated Sunbird callbacks. They check request paths, routing, mismatches, errors and cancellation. No live account, Discord API or Windows protocol handler was used.
