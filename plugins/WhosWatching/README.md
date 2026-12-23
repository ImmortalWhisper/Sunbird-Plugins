# WhosWatching

See who is watching **your own screen share** in a floating Sunbird panel. The viewer count updates even when the panel is minimized. You can drag the panel by its title bar.

## Install and use

1. Download [whos-watching.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/whos-watching.js).
2. Open **Settings → Sunbird → Plugins → + File** and select the file. Enable the plugin and review the gateway permission.
3. Start a screen share. Click the eye next to Mute or use `/whoswatching` to toggle the panel. **Refresh names** checks the local user cache again.

## Scope and privacy

Targets Windows x64 [Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b). The plugin observes [stream events](https://docs.discord.food/gateway/gateway-events#stream-create) delivered by the client and checks the owner against the account in front. It uses Discord's viewer list for guild and DM shares. Voice channel membership alone never counts as watching.

The gateway permission includes read access to Phoenix's cache. The plugin looks up only the reported viewers in the users table while the panel is open. Missing names fall back to IDs. It saves no viewer history, sends no requests, and clears its state on account switch. It never subscribes to the stream server connection event.

The list is the last report from Discord. After enabling mid-share, reconnecting or switching accounts, wait for a stream update or start a new share. A missed end event can leave the last report visible until the next share or reconnect. Missing or malformed viewer data and lists over 500 entries are treated as unavailable.

## Build and verification

Run `node build.mjs` from the repository root with Node 24 or newer. This runs the offline tests and writes the installer file and SHA-256 checksum to `dist`. The plugin itself has no Node dependency.

The tests execute the plugin with synthetic events and a temporary in-memory SQLite users table. They cover guild and DM shares, precise IDs, owner filtering, account switches, partial updates, failed reads and stale replies. The JavaScript was also checked against the pinned Sunbird declarations. From PowerShell, set `$sdk` to the Sunbird checkout and run

```powershell
npx --yes --package typescript@5.9.3 tsc --target es2022 --lib es2022 --allowJs --checkJs --strict --noEmit "$sdk/crates/runtime/phoenix.d.ts" src/whos-watching.js
```

Sunbird's offline event registry tool listed the three stream events on Phoenix Windows 2.0.101989. No live Discord account or actual screen share was used to test the panel.
