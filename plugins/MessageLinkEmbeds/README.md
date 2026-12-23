# MessageLinkEmbeds for Sunbird

A local text preview under a message that links to another Discord message. Each excerpt shows the author, channel name when available, and counts of files, embeds and stickers. Use the original link to jump to the message.

Built for the [Sunbird prerelease at 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) on Windows x64. This is an independent JavaScript implementation inspired by [Equicord’s MessageLinkEmbeds](https://github.com/Equicord/Equicord/tree/main/src/plugins/messageLinkEmbeds).

## Install

1. Download [MessageLinkEmbeds.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/MessageLinkEmbeds.js). The file itself is the plugin.
2. In Discord Phoenix, open Settings → Sunbird → Plugins → **+ File** and select it.
3. Open the plugin settings to choose the preview scope, exclude IDs, or change the excerpt length and number of links. Same-server links are enabled by default. A private conversation can only preview itself.

## What it reads

The gateway permission allows access to Phoenix’s local cache and message events. Sunbird also grants rewrite capability with this permission. This plugin only observes events, using them to refresh previews. The discord-read permission lets it request the linked message via Sunbird. It checks the exact channel and message ID in the result and skips unavailable messages. There are no outgoing messages, external hosts or plugin storage writes.

Plain text stays local. Image downloads and recursive previews are omitted. Links inside spoilers, code or angle brackets are skipped. A target containing spoiler delimiters gets a spoiler label. The plugin skips cached blocks, ignored users, missing channels, channels marked age-restricted, and threads without parent information. Cache metadata can be incomplete.

The desktop renderer supplies a message ID. The corresponding host message must already be cached in the open channel. Requests are paced and bursts may skip links. A rate limit pauses reads for at least a minute. Preview results are reused for up to 45 seconds in memory. Sunbird keeps already drawn rows until invalidated, so missed changes or a permission change may leave an older excerpt visible. **Clear previews and refresh** discards the plugin cache and redraws the rows.

## Verification

Run the following in this directory with Node 24 or later and a checkout of the Sunbird revision above. Replace the declarations path to match the checkout.

~~~sh
node --check MessageLinkEmbeds.js
node --test test.mjs
npx --yes --package typescript@5.9.3 tsc --target es2022 --noEmit --allowJs --checkJs ../sunbird/crates/runtime/phoenix.d.ts MessageLinkEmbeds.js
~~~

The tests run the released script in a Node VM against an in-memory SQLite database and simulated Sunbird callbacks and responses. They cover exact matching, visibility filters, stale and deleted messages, account switches, duplicate reads, DMs and rate limiting. No live Discord session or Windows UI test was used. No bundler or dependencies are needed to install the script.
