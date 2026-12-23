# ShowHiddenThings

Inspect server defaults and channel settings that Phoenix already holds for your account. Open either context menu without leaving your current channel.

- Right-click a server and choose **Inspect Server Settings** for its default notifications, preferred language, moderation settings, limits, suppressed system notices, features and a channel breakdown by type.
- Right-click a server channel and choose **Inspect Channel Details** for its posting defaults, age restriction and type-specific settings. Voice channels can show bitrate, region, video quality and capacity. Forum and media channels can show the number of tags, required tags, layout and sort order.
- Press **Show numbers** to add IDs, flags and sort positions. This preference persists. **Refresh** reads the local cache again. The plugin settings also let you hide the server feature list.

## Install on Windows x64

1. [Download show-hidden-things.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/show-hidden-things.js).
2. Open **Settings → Sunbird → Plugins → + File** and pick the download.
3. Review the permission request and enable the plugin.

The source is the installable JavaScript file. It targets the stock QuickJS API in [Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b). No runtime patch or build step is required.

## Scope and privacy

Sunbird requires the broad `gateway` grant for read-only cache queries. This plugin uses no network requests, gateway hooks, message queries or Discord writes. The query checks the current account, restricts lookups to cached servers, and excludes obfuscated channels, entries with missing flags, DMs and threads. A switch of account closes the panel and invalidates outstanding results.

The panel is a local snapshot. Missing fields are generally omitted, and cache entries can be incomplete or stale. The server breakdown counts only qualifying channel rows, so it can differ from a server-wide total. The plugin cannot inspect content or recover undisclosed details. Field meanings follow the Discord documentation for [guilds](https://docs.discord.com/developers/resources/guild) and [channels](https://docs.discord.com/developers/resources/channel).

## Verification

Use Node 24 or newer to run `node --test test.mjs`. These tests run the plugin with a simulated host and in-memory SQLite fixtures. They cover account isolation, field selection, type-specific settings, stale results, malformed targets and failure handling.

To check the JavaScript against a Sunbird checkout with TypeScript 5.9, run

```sh
tsc --allowJs --checkJs --noEmit --target es2022 --lib es2022 /path/to/sunbird/crates/runtime/phoenix.d.ts show-hidden-things.js
```

An isolated QuickJS smoke test also exercised the channel menu and panel. Native rendering and a live Discord account were outside the test scope.
