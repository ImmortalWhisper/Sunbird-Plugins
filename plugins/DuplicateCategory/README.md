# DuplicateCategory

Create one empty Discord category with the same role and member permission overwrites as an existing category in that server. The original category and all child channels stay in place.

## Install

1. Download [DuplicateCategory.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/DuplicateCategory.js).
2. Open **Settings → Sunbird → Plugins → + File** and select the file. Review the permissions and enable the plugin.
3. Right-click a server and choose **Duplicate Category…**, then select the source. Alternatively, use the same action on a category or on one of its channels.
4. Enter a name or leave the field blank for the “ (copy)” suffix. Click **Review**, check the server, name and permission count, then choose **Create category**. Cancel or dismiss to leave the server unchanged.

Targets the Windows x64 prerelease of [Sunbird at 3b302f74](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) and its Phoenix 2.0.101989 pin. This external JavaScript plugin uses the stock menu, form and Discord APIs.

## Permissions and limits

The plugin starts disabled. It requests **discord-read** and **discord-write**. It makes no network calls until you invoke the menu. Reads fetch the selected server, your own membership and relevant channel metadata. No data is saved. The menu can appear even where you lack permission. The plugin checks for ownership, Administrator, or server-wide Manage Channels with effective View Channel and Manage Channels on the source. Pending and timed-out members are declined. Discord enforces the final permissions, including any restrictions on copying particular overwrites.

The plugin checks the source again after confirmation. Both role and user IDs and all allow/deny masks are kept as decimal strings. One [create-channel request](https://docs.discord.com/developers/resources/guild#create-guild-channel) carries the new category and all its [permission overwrites](https://docs.discord.com/developers/resources/channel#overwrite-object). The plugin checks the returned permissions. On an uncertain result, inspect the new category before attempting another copy. The plugin never retries a write, removes a category or reorders channels.

## Verification

The distributed JavaScript file is the source. No bundler or runtime dependencies are required. These checks use Node 22+ and a local copy of the targeted Sunbird source.

```sh
node --check DuplicateCategory.js
node --test test.mjs
npx --yes --package=typescript@5.9.3 tsc --noEmit --checkJs --strict --target es2020 --lib es2020 DuplicateCategory.js ../sunbird/crates/runtime/phoenix.d.ts
```

Tests execute the installed script in a Node VM against simulated Sunbird controls and responses. They cover both entry points, numeric precision, permission precedence, confirmation, cancellation, source changes, account switching, repeated clicks and server errors. No live account or server was used. Native menu rendering and real server operations remain unverified.

Inspired by the DuplicateCategory feature credited to lethied. This implementation is original.
