# BetterSearch for Sunbird

Type extra filters directly into Discord Phoenix message search on **Windows x64**. For example, search for `release attachmentExtension:pdf` to find PDFs alongside the word “release”, or `embedType:video embedProvider:YouTube` to filter embedded videos.

## Install

1. Download [BetterSearch.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/BetterSearch.js).
2. In Discord Phoenix, open **Settings → Sunbird → Plugins → + File** and select the downloaded file. Review the permission and enable BetterSearch.
3. Use message search as usual. For a list of filters, press the **BetterSearch filters** button in a supported channel header or open **Copy a search filter** on the plugin settings page. Select a template to copy it, paste it into search and fill in any IDs or names.

The external JavaScript plugin targets stock [Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b). It needs no custom loader or separate service.

## Search syntax

| Example | What it matches |
| --- | --- |
| `repliedToMessageId:ID` | Replies to a particular message |
| `repliedToUserId:ID` | Replies to a user's messages |
| `mentionsRoleId:ID` | Messages that mention a role |
| `mentionEveryone:false` | Messages without an everyone mention. Use `true` for the reverse |
| `embedType:gif` | Embed type. Other values are `image`, `video`, `sound` and `article` |
| `embedProvider:Tenor` | Case-sensitive embed provider |
| `commandId:ID commandName:NAME` | Application command. Provide both values together |
| `red fox slop:0` | Words with no intervening words. Choose a gap from 0 through 100 |
| `includeNsfw:false` | Excludes age-restricted channels. With `true`, Discord still enforces eligibility and permissions |
| `attachmentFilename:"release notes.pdf"` | An attachment name, including spaces |
| `attachmentExtension:png` | A file extension without the leading dot |
| `linkHostname:github.com` | The host of a link |

Replace `ID` with a 17–20 digit Discord ID and `NAME` with the command name. Filter names ignore case. You can repeat list filters such as `embedType:image embedType:video`. The last value wins for a single setting such as `slop`. To search for the literal characters in a filter, quote the whole expression, for example `"slop:0"`.

## Behavior and limits

- Sunbird requires [`discord-write` for outgoing request hooks](https://github.com/sunbird-tools/sunbird/blob/3b302f7453b153f6c09f8a2223ecf631cc49bb5b/crates/runtime/src/discord.rs#L1093-L1106). BetterSearch uses that grant to edit outgoing message search parameters only. It makes no extra requests, reads no results, and stores no searches. The picker writes to the clipboard only after you choose a filter.
- Both GET searches and tabbed POST searches are supported, including tokenized terms. The plugin only sees what Phoenix sends. Native autocomplete, highlighting and search history remain under Phoenix's control. Some channels lack the toolbar button, so the same picker is in settings.
- The server determines matching behavior. [Discord Userdoccers](https://docs.discord.food/resources/message#search-guild-messages) describes the parameters and marks command search as unstable. The channel eligibility setting applies across all tabs of a single search.
- Invalid values stay literal. A search missing half of the command pair is left unchanged. Overlong GET rewrites above Sunbird's 2,048-byte limit are skipped with a notice. Large unquoted numeric IDs that cannot be safely reserialized also leave a tab request unchanged.
- Tested offline using synthetic requests in QuickJS and type-checked against Sunbird's published declarations. Live Phoenix UI, client tokenization and actual server responses have not been verified.

## Build and test

Use Node.js 22 or newer and a checkout of the Sunbird revision linked above. From this directory, with Sunbird checked out in a sibling directory named `sunbird`, run

```sh
npm ci --ignore-scripts
npm run build -- ../sunbird/crates/runtime/phoenix.d.ts
npm test
```

The build emits the installable `dist/BetterSearch.js`. Tests run that file in QuickJS using a simulated Sunbird bridge and cover both request formats, ID precision, invalid inputs, escaping, request limits, unrelated routes and the filter picker. To check a release file instead, set the `PLUGIN_FILE` environment variable to its path before running the tests.

## Credits and license

This is an independent Sunbird implementation. The original ten filter names follow [theo's BetterSearch for Vencord](https://github.com/Vendicated/Vencord/tree/main/src/plugins/betterSearch). [GPL-3.0-or-later](LICENSE).
