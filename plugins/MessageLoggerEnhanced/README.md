# MessageLoggerEnhanced

Review edited and deleted text and find removed direct mentions in Sunbird on Windows x64. This is an independent local companion to [Sunbird's Message Logger](https://github.com/sunbird-tools/plugins/tree/main/message-logger). You can run it by itself. The two plugins keep separate histories and settings.

## Install

1. Download [message-logger-enhanced.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/message-logger-enhanced.js).
2. In **Settings → Sunbird → Plugins → + File**, select the file and enable it.
3. Open the plugin settings to check exclusions, background mentions and alerts. Bots and webhooks are excluded by default. If you also use Message Logger, apply your exclusions separately in each plugin.

The target is [stock Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b). No native changes or other plugins are required.

## Using local history

- Click **Local history** in a channel header to see changes in that channel. In plugin settings, **Browse changes** opens the full list and **Review ghost pings** narrows it to removed mentions.
- Search earlier versions, author names or IDs. Filter by ghost ping, edit or deletion. **View versions** shows the most recent text first, with observation times in UTC. **Forget** removes that history entry.
- Right-click a changed message and choose **View local history**. You can hide the change counts in chat if another logger already marks edits.
- A ghost ping means that a direct mention of you disappeared in an edit or the message was deleted. Mentions come from message metadata. Role mentions, everyone pings, self-mentions and messages flagged as silent on first observation do not raise alerts. Bulk deletes produce one count. A ghost ping does not prove a notification was delivered.
- The notification contains no message content. The history panel reveals text when you choose a version, so consider who can see your screen.

## Privacy and coverage

The sole grant is `gateway`. The plugin observes gateway events and uses read-only queries against Phoenix's active local account cache. It makes no network requests and never writes chat text to plugin storage. It leaves message rendering and retention in Discord to the client and any other installed plugins. It does not restore deleted rows, fetch old history or download attachments.

Capture covers new messages in the selected channel and cached messages seen by Sunbird's message accessory. The selected channel can lag by about a second during navigation. Optional background tracking requires a direct mention and an exact message match in the active account's local cache. Cache reads are batched after 200 ms. Uncached messages, changes before a baseline exists, rapid deletions during that delay, events filtered by other plugins and changes made while offline can be missed. Only normal messages and replies are tracked. Text changes and direct mention changes count as edits.

In-memory limits are 600 unchanged messages and 120 changed messages, with the first observed version plus eight latest edits, each limited to 4,000 UTF-16 code units. **Clear local history**, a capture filter change, pausing, switching accounts, or unloading clears this plugin's history. While capture stays enabled, visible messages may become fresh baselines. The plugin does not erase the client's cache or data stored by another logger.

## Verification

The release is the JavaScript source, ready to install without a bundler. Node 26 runs the offline fixtures, including in-memory SQLite cache queries.

```sh
node --check message-logger-enhanced.js
node --test message-logger-enhanced.test.mjs
# With TypeScript 5.9 and a checkout of the targeted Sunbird commit
tsc --allowJs --checkJs --noEmit --strict --target es2022 ../sunbird/crates/runtime/phoenix.d.ts message-logger-enhanced.js
```

The fixtures cover revisions, missing and duplicate events, single and bulk deletion, mention removal, account changes, cache reads, exclusions, limits, search and panel controls. Live Discord behavior and live interaction with other plugins have not been verified.
