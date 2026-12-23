# ShowHiddenChannels

Browse the types of locked channels that Phoenix has already cached for a server. The plugin displays a compact preview above your account row in the sidebar. **Back** and **Next** page through the entries. Press **Details** or right-click a server and choose **Show Hidden Channels** to see the full list grouped by category.

## Install on Windows x64

1. [Download show-hidden-channels.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/show-hidden-channels.js).
2. In Discord Phoenix, open **Settings → Sunbird → Plugins → + File** and select the download.
3. Review the permissions and enable the plugin. Use its settings to turn off the sidebar preview or show numeric IDs in the details panel.

The release file is the JavaScript source. It runs directly in stock Sunbird QuickJS. The target is [Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b).

## How to read the list

Entries are numbered by cache order within each category. **01 Voice** represents a type and list position. The plugin cannot identify a hidden channel by name or open it. A visible parent category can supply its name. Hidden parents use numbered placeholders. Empty hidden categories remain visible. **Show IDs** is optional and off by default.

The sidebar shows up to three entries at a time below the native list. Stock Sunbird has no slot for inserting individual hidden rows among the client's own channels. Preview selection follows the open channel with a two-second check. Cached results refresh every 30 seconds, or after 12 seconds for an empty result. Use **Refresh** in the panel for an immediate read. The right-click action works independently of the preview.

## Scope and privacy

Only cached server channels marked obfuscated (flag bit 17) are listed. The list can be incomplete or stale. DMs, threads, messages, voice participants and hidden names are excluded. No Discord API requests, gateway handlers, cache writes or plugin data files are used. Sunbird requires its broad `gateway` permission to enable the read-only SQL API. The plugin checks the cache account ID and clears views when accounts change.

Selene's Show Hidden Channels plugin was the reference for obfuscation flags, category grouping and the menu workflow. This independent implementation uses stock Sunbird's JavaScript UI and storage APIs.

## Verification

Run `node --test test.mjs` with Node 24 or newer. Tests execute the plugin in a simulated UI against in-memory SQLite tables, including delayed reads, account switches, navigation and malformed data. For static API checking with TypeScript 5.9 and a Sunbird checkout, run

```sh
tsc --allowJs --checkJs --noEmit --target es2022 --lib es2022 /path/to/sunbird/crates/runtime/phoenix.d.ts show-hidden-channels.js
```

No live Discord account or native rendering was used in verification.
