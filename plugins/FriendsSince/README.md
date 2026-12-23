# FriendsSince

FriendsSince shows **Friends since YYYY-MM-DD** beside a friend's name in Sunbird on Windows x64. Right-click the person and choose **Friends since** for details. Switch off **Show dates beside names** in plugin settings for menu access only.

## Install

1. Download [FriendsSince.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/FriendsSince.js).
2. Open Settings → Sunbird → Plugins and install the local JavaScript file. Review the gateway permission and enable FriendsSince.

This external plugin targets [Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b). No custom loader is required. Desktop name decorations can appear in profiles, the member list, DMs and the friends widget. Text can be clipped in narrow rows. Menu access depends on Sunbird recognizing the user menu for your build.

## What the date means

The date is the UTC calendar day of the [relationship's optional since timestamp](https://docs.discord.food/resources/relationships). Discord may record when the request was sent. The timestamp does not independently establish the moment the other person accepted it.

Only friendships involving the active account with a valid cached date qualify. Missing dates, pending requests, blocks and friendships between other people are omitted. Sunbird requires the gateway grant to read its local cache and observe relationship changes. FriendsSince sends no requests and keeps dates in memory. It refreshes after relationship events, on account changes and periodically. A stale cache can delay updates.

## Verify

The single JavaScript file runs directly in Sunbird. With Node 24 or newer, run the following in this directory.

```sh
node --check FriendsSince.js
node --test test.mjs
```

With TypeScript 5.9 and the pinned Sunbird checkout, also run the API check below, replacing the final path with your checkout's path.

```sh
tsc --allowJs --checkJs --strict --noEmit --target ES2022 --lib ES2022 FriendsSince.js ../sunbird/crates/runtime/phoenix.d.ts
```

Tests run the plugin against in-memory SQLite and simulated Sunbird callbacks. They cover date validity, UTC rollover, relationship filters, menu-only mode, account changes and unavailable data. No live Discord client or account was used.
