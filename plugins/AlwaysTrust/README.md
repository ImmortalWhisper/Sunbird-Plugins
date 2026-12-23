# AlwaysTrust for Sunbird

Remember a site you approve when opening a plain HTTPS page from a message menu. This is a **menu-only** adaptation for stock Windows x64 Sunbird. Regular clicks, Discord warnings, attachment handling and server deletion controls are unchanged.

## Install and use

1. Download [AlwaysTrust.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/AlwaysTrust.js) and install the file from Sunbird’s Plugins page. Enable it if needed.
2. Right-click a message consisting of one visible HTTPS address and choose **Open HTTPS link with AlwaysTrust**. Review the address. Open it once, cancel, or remember its exact hostname for 30 days.
3. The same menu action now opens pages on that host without repeating the plugin prompt. Subdomains have separate approvals. Review or clear approvals in the plugin settings.

## Limits and data

- The plugin accepts simple ASCII domain names and extensionless page paths with an optional simple fragment. It leaves links with surrounding text, Markdown, query strings, file extensions, ports, IDNs, IPs, credentials or encoded characters to Discord. Only the original HTTPS location is checked. Sites can redirect, serve files or change content.
- Sunbird's **http** permission allows external links. This script only calls the system URL opener when you choose the menu action. It never requests the page in the background. Windows can fail to open a link after Sunbird accepts it.
- Local plugin storage holds up to 64 hosts with expiry times per account under an account-specific key. Expired entries are removed the next time that list is read. Paths and message contents are never saved. If an account cannot be confirmed, only one-time opening is available.

## Verification

The release is the plain source file. Run **node test.mjs** with Node 22 or newer to exercise the plugin against a fixture, including account changes, expiry, revocation, invalid destinations and dismissal. Type-checked against [Sunbird 3b302f7](https://github.com/sunbird-tools/sunbird/blob/3b302f7453b153f6c09f8a2223ecf631cc49bb5b/crates/runtime/phoenix.d.ts). There has been no live Discord test.

Original implementation inspired by [Equicord AlwaysTrust](https://github.com/Equicord/Equicord/tree/main/src/plugins/alwaysTrust), credited there to zt and Trwy. Licensed under [GPL-3.0-or-later](LICENSE).
