# FriendsSince

Places Discord’s existing **Friends Since** date alongside **Member Since** on a friend’s full profile. Discord supplies both localized dates and decides whether each is shown. This version has no sidebar labels, relationship lookups or plugin permissions.

## Requirements

Windows x64, Discord Phoenix 2.0.101989 and a Sunbird build containing [PR #950](https://github.com/sunbird-tools/sunbird/pull/950). On an older runtime the plugin displays a compatibility notice and leaves the profile alone. The original ZIP still contains the earlier version that adds labels next to names.

## Install and verify

1. Download [FriendsSince.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/profile-cards-v2.0.0/FriendsSince.js).
2. Choose **Sunbird Settings → Plugins → + File**, replace the earlier file if present and enable FriendsSince.
3. In **Friends**, right-click a friend and select **Profile**. Both original headings and their dates should share one row above Connections.
4. Disable the plugin to restore Discord's layout.

The date placement was checked on a live Windows profile at the default zoom with the proposed Sunbird build. Other zoom levels, locales and client versions remain unverified. Run `node --test test.mjs` to check activation, cleanup and fallback behavior.
