# ExpressionManager

Browse custom emoji and stickers, copy details, save files and manage server expressions. This independent Sunbird WebAssembly plugin targets Windows x64 on the [pinned prerelease](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b).

## Pick one build

| File | Runtime | Features |
| --- | --- | --- |
| **expression-manager.wasm** | Stock prerelease | Copy and save both kinds, clone custom emoji, edit or delete server emoji and stickers |
| **expression-manager-sticker.wasm** | Requires [Sunbird PR 943](https://github.com/sunbird-tools/sunbird/pull/943) | Everything above plus direct sticker cloning |

Install **one** file from Releases in the plugins folder for your active Sunbird data directory. Standalone installs typically use %LOCALAPPDATA%\DiscordPhoenix\sunbird\plugins. Restart Sunbird and enable the plugin. The extended file requires a runtime built with the new sticker import. On stock, use Save as and upload the sticker through Server Settings.

## Usage

Right-click a message and select **Manage expressions**. Choose a custom emoji from the message text or reactions, or a sticker attached to the message. Copy its ID, name, link or emoji markup. **Save as** fetches the asset from Discord and prompts for a new file. **Clone to server** shows destinations with Create Expressions permission. Confirm the target before creating the copy. Only copy artwork you have permission to use.

Run **/expressions** in a server to browse its emoji or stickers. Use the optional **filter** field for a name fragment or exact ID. To edit, include **name**, **tags** or **description** in that command, select the item and choose **Review edits**. Tags and descriptions apply to stickers only. The confirmation shows exactly which fields will change. Deletion has its own confirmation and cannot be undone.

## Permissions and limits

The plugin uses the Discord write grant for server lists, metadata and confirmed changes, HTTP for assets from Discord's CDN and media hosts, and the write-only files grant for Save As. It never overwrites a file. Server checks use the first 200 guilds returned for the account. Managed items cannot be edited. Server owners, administrators and moderators with Manage Expressions can edit or remove other people's expressions. Create Expressions alone allows changing your own when Discord supplies the creator ID. Discord enforces the final decision.

Cloning uses the current asset and its name. Sticker copies also use the original tags and description. Role restrictions and server-specific settings are not copied. There is no resizing or transcoding. Downloads use PNG, GIF or Lottie JSON as appropriate. Some animated emoji cannot be converted by the CDN to GIF. This plugin rejects files above 256 KiB for emoji and 512 KiB for stickers. Server slots and Lottie eligibility still apply.

See Discord's [emoji](https://docs.discord.com/developers/resources/emoji), [sticker](https://docs.discord.com/developers/resources/sticker), [permissions](https://docs.discord.com/developers/topics/permissions) and [CDN](https://docs.discord.com/developers/reference#image-formatting) references.

## Build and test

Use PowerShell 7, Git, rustup, a working Rust host linker and Binaryen wasm-opt. From a fresh checkout run ./build.ps1 for stock. For the extended build, use ./build.ps1 -StickerUpload in a separate fresh checkout. The script pins the matching SDK and writes to dist. Run the following from the repository root after fetching the SDK.

    cargo +stable test --manifest-path plugins/Cargo.toml --locked

Four offline Rust tests cover message extraction and deduplication, permission checks, sparse edit payloads, and media validation and encoding. Both components were built and checked for the expected sticker import. The matching runtime multipart test also passed. The Windows UI, live Discord changes and downloads were not exercised.
