# BetterMutualServers

Open **Mutual servers & roles** from a user's context menu. The new viewer uses the same two-pane layout as Sunbird's Permissions Viewer. Select a server on the left to see the join date, nickname when available, and roles in rank order on the right. Search matches loaded server names, nicknames and role names.

## Install on Windows x64

1. Download [BetterMutualServers.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/profile-cards-v2.0.0/BetterMutualServers.js).
2. In **Sunbird Settings → Plugins → + File**, select the file. Replace the earlier version if installed and enable the plugin.
3. Right-click a user in the Friends list or a server. On builds without a user menu hook, try the menu on a message with a cached author.

The two-pane viewer requires [the Sunbird desktop change](https://github.com/sunbird-tools/sunbird/pull/950). Existing builds use a native dialog with a server dropdown. The original ZIP contains the earlier floating-panel version.

**Inline server cards are pending.** The [draft row API](https://github.com/sunbird-tools/sunbird/pull/951) still needs a reliable user and guild binding. The plugin includes a cache-only integration for that API. On today's builds the native Mutual Servers tab is unchanged.

## Data and permissions

Opening the viewer requests the profile's mutual server list. Only servers returned by Discord appear. **Load member details** or **Refresh member** requests the selected membership and, if needed, that server's role definitions. Discord may decline or rate-limit a request. Dates use UTC, so they can differ by one calendar day from local time.

- `discord-read` allows the profile and member lookups through Sunbird.
- `gateway` allows read-only queries against the current account's local cache. Cached roles and dates can be stale. Switching accounts or disabling the plugin clears the viewer.

The plugin writes no profile data and contacts no external service.

## Build and test

Use Node 24 or newer. From this folder in PowerShell, run

```powershell
Invoke-WebRequest "https://raw.githubusercontent.com/sunbird-tools/sunbird/3b302f7453b153f6c09f8a2223ecf631cc49bb5b/crates/runtime/phoenix.d.ts" -OutFile phoenix.d.ts
npm ci --ignore-scripts
npm run build
npm test
```

The installable file is `dist/BetterMutualServers.js`. The test suite uses in-memory SQLite and a standalone QuickJS VM. The desktop viewer was also checked on Windows with a friend who shared one server. Multiple servers and account changes were tested with fixtures.
