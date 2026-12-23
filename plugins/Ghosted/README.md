# Ghosted

A private reminder next to unanswered one-to-one DMs in Sunbird on Windows x64. A purple ghost means you have the next turn. Choose **I am waiting for them** to show a gold ghost when you sent the last message, or **Either person** to show both. The badge does not infer whether anyone read a message.

## Install

1. Download [ghosted.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/ghosted.js).
2. In **Settings → Sunbird → Plugins → + File**, select that file and enable Ghosted.
3. Open Ghosted settings to pick a direction, set a delay of 0–720 hours or exclude user IDs.

The target is [stock Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b). No native patch or additional plugin is required.

## What it sees

The only grant is `gateway`. A read-only query checks the active account's local cache for the most recent message advertised by each DM and its read state. No message bodies are returned to the plugin by this query. The plugin does not save chat data, send requests or change read states. A DM event triggers a refresh after 750 ms. A periodic refresh every 45 seconds also checks delays. **Refresh now** reruns the check immediately.

- A normal message or reply counts. Group DMs, bots and system events do not. If the latest message is absent from the cache, Ghosted leaves the row blank. Opening a conversation can populate the cache.
- Sunbird shares the same per-user decoration across DMs, server member lists, and some profile and friends views. The same ghost can appear there locally. Anyone viewing your screen can see the marker.
- The result depends on Phoenix cache freshness and desktop decoration support. Changes to the cache schema or UI can affect it.

## Verify

The release file is the plugin source itself. No dependencies or bundler are required. Node 26 runs the offline tests using synthetic in-memory SQLite tables.

```sh
node --check ghosted.js
node --test ghosted.test.mjs
# With TypeScript 5.9 and a checkout of the targeted Sunbird commit
tsc --allowJs --checkJs --noEmit --strict --target es2022 ../sunbird/crates/runtime/phoenix.d.ts ghosted.js
```

The tests exercise the SQL, direction, delay, exclusions, stale data, refresh scheduling and account switches. Live Discord rendering has not been tested.
