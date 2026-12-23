# BetterForwards for Sunbird

Choose individual files and embeds, suppress push and desktop notifications, or forward back into the channel you are reading. Forwarded messages also get a **Copy original message link** menu item when their original identifiers are available.

This is an independent JavaScript implementation inspired by [Equicord’s BetterForwards](https://github.com/Equicord/Equicord/tree/main/src/equicordplugins/betterForwards). It targets the stock [Sunbird prerelease at 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) on Windows x64.

## Install and use

1. Download [BetterForwards.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/BetterForwards.js). In Discord Phoenix, open Settings → Sunbird → Plugins → **+ File** and select it.
2. Right-click a regular message or reply, then choose **Forward with options…**.
3. Leave **Choose files and embeds only** off for the entire message. Turn it on to leave out the text and select one or more media items. **Send silently** is independent of this choice.
4. Leave the panel open and navigate to one destination channel or DM. Stay in place to forward to the source channel.
5. Press **Review destination**, check the displayed channel ID and selected content, then press **Forward once** to submit. Use Back to revise, or cancel before submitting.

The optional **Stay after a native forward** setting applies to Discord’s own single-destination Forward dialog when Sunbird recognizes it. It does not change the destination you opened manually.

## Behavior and permissions

The gateway permission gives read access to the local Phoenix channel cache. Sunbird bundles a gateway rewrite grant with it, though the plugin installs no rewrite hooks. The discord-read permission lets the plugin check the source when the panel opens and again before submission. The discord-write permission is used for one [Discord forward request](https://docs.discord.com/developers/resources/message#message-reference-object) after confirmation. Selective forwarding uses [the forward_only reference fields](https://docs.discord.food/resources/message#message-forward-only-structure). Those fields are documented by the community and may change across Discord builds.

The plugin never retries failures or sends a copy of message text. It disables mention parsing on the request. If delivery is uncertain, check the destination before starting a new forward. Closing the panel cannot recall a submitted request.

- One regular message or reply to one destination per confirmation. System messages, existing forwards, polls, calls, activities, interactive components and ephemeral messages are excluded.
- The source and destination need recognizable cache entries. Age-restricted channels and threads without sufficient parent metadata are skipped. Server permissions, restrictions and rate limits still apply.
- The panel stops accepting a draft after five minutes or an account change. Channel changes after review require another review. A changed source cancels the send, including changes to attachment metadata.
- The review shows a short text excerpt and media counts. A full forward includes the entire message, including any spoiler text. Selective mode uses Discord’s attachment IDs and original embed positions.
- Requires Sunbird’s floating panels and message menus. It leaves Discord’s built-in picker available separately.

## Offline checks

Run with Node 24 or later. Adjust the declarations path for your checkout of the linked Sunbird revision.

~~~sh
node --check BetterForwards.js
node --test test.mjs
npx --yes --package typescript@5.9.3 tsc --target es2022 --noEmit --allowJs --checkJs ../sunbird/crates/runtime/phoenix.d.ts BetterForwards.js
~~~

The tests run the installable script with an in-memory SQLite cache and simulated Sunbird UI and network callbacks. They cover the outgoing request shape, media selection, cancellation, navigation, duplicate clicks, eligibility, account changes, failure handling, original links and the optional native tweak. No live Discord session, Windows UI or server acceptance test was used. No bundler or dependencies are required to install the plugin.
