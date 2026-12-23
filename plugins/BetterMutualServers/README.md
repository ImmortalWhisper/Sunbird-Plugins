# BetterMutualServers

Right-click another user and choose **Mutual servers & roles** to see their nicknames, roles and UTC join dates in the servers you share. Search by server, nickname, role or server ID. Each page holds up to five servers.

This is an independent implementation of [Z1xus's BetterMutualServers for Equicord](https://github.com/Equicord/Equicord/tree/main/src/equicordplugins/betterMutualServers). It targets [stock Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) on Windows x64. It uses a separate floating panel. Discord's built-in profile stays unchanged.

## Install

1. Download [BetterMutualServers.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/BetterMutualServers.js).
2. In Discord Phoenix, open **Settings → Sunbird**, choose the local plugin file installer, select the downloaded JavaScript file and enable it.
3. Right-click a name in the member list or a message author's name. If your build lacks the user menu hook, try the menu on a message with a cached author.

## Data and limitations

Opening the panel requests the selected user's profile with mutual servers. An empty list and a missing or inaccessible list have separate states. Only servers listed by Discord enter the panel.

The panel first checks the Phoenix cache for the selected member in those servers. Cached information can be stale. **Load member details** or **Refresh member** requests current details for one server. If a name or role definition is missing, it also requests that server's details. The plugin makes no automatic per-server requests or retries. If Discord limits access, it shows an error. Unknown roles and servers can appear as IDs. Role search covers loaded data only. The join date describes the selected user's current membership.

- `discord-read` allows GET requests through Sunbird. The plugin uses the [profile](https://docs.discord.food/resources/user) and [guild member and server](https://docs.discord.food/resources/guild) endpoints.
- `gateway` provides Sunbird's read-only cache queries. The query checks the cache account against the menu's current user ID. The plugin subscribes to no gateway events. It closes its panel on account switch and unload.
- The plugin writes no account or plugin data and contacts no external service.

## Build and test

Use Node 24 or newer with npm. In PowerShell, from this repository, run

```powershell
Invoke-WebRequest "https://raw.githubusercontent.com/sunbird-tools/sunbird/3b302f7453b153f6c09f8a2223ecf631cc49bb5b/crates/runtime/phoenix.d.ts" -OutFile phoenix.d.ts
npm ci --ignore-scripts
npm run build
npm test
```

The installable file is `dist/BetterMutualServers.js`. The build checks the TypeScript source against Sunbird's API declarations. The tests run that JavaScript with synthetic accounts, an in-memory SQLite cache and simulated Discord responses. A standalone QuickJS test exercises the no-cache path. Live rendering and requests in Discord Phoenix remain unverified.
