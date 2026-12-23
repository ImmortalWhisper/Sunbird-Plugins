# NewPluginsManager

Get a Sunbird banner when a new plugin appears in the official Windows catalog. Open the banner or choose **Recent additions** in the plugin settings to see names and descriptions. Install anything you like through Sunbird’s Plugin Catalog.

## Install on Windows x64

1. Download [new-plugins-manager.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/new-plugins-manager.js).
2. Open **Settings > Sunbird > Plugins > Install from File**, select the file, review the HTTP permission and enable it.
3. In the plugin settings, choose your Sunbird channel. The default is **Prerelease**. Use **Check now** for an immediate check.

The first successful check records the existing names without sending a banner. Each channel keeps separate history. Automatic checks run 15 seconds after the plugin loads and hourly while it runs. Turn off **Check automatically** to use manual checks alone.

## What gets tracked

The plugin reads the [prerelease](https://assets.sunbird.tools/prerelease/plugins/index.json) or [stable](https://assets.sunbird.tools/plugins/index.json) site catalog and the [official registry](https://plugins.sunbird.tools/index.json). A registry listing takes precedence over the site copy. The plugin filters by declared Windows x64 support and counts each name once, even when several releases are listed. Updates and returning names stay quiet. A rename counts as a new plugin.

The HTTP permission lets the plugin request those two public JSON feeds per check. Requests refuse redirects. A failed or unreadable feed leaves the previous list intact until the next check. Plugin storage keeps known names, up to 50 recent additions and the most recent successful check time in UTC. No account data is needed. The plugin never installs or executes catalog entries.

User-added repositories are outside the scope of these alerts. Sunbird’s JavaScript API does not expose the selected loader channel or every local build compatibility check. An alert can therefore precede availability on your build. Use **Settings > Sunbird > Plugin Catalog** to check availability and permissions.

## Test and package

The source file is the installable plugin. The build checks its syntax and runs the tests before copying that same file to `dist/` and writing a SHA-256 checksum. Use Node.js 22 or newer.

```powershell
node --test
node build.mjs
```

To include the optional test against the three public Sunbird indexes, set `$env:CHECK_PUBLIC_CATALOG = '1'` before running the tests. The offline tests use a simulated Phoenix host to exercise the shipped script, including account-independent storage, notifications, restarts, network failures, overlapping checks and unloads.

Checked against the [JavaScript API at Sunbird 3b302f7](https://github.com/sunbird-tools/sunbird/blob/3b302f7453b153f6c09f8a2223ecf631cc49bb5b/crates/runtime/phoenix.d.ts). To repeat the type check, set `$sunbird` to a local checkout.

```powershell
npm exec --yes --package=typescript@5.9.3 -- tsc --allowJs --checkJs --noEmit --strict --target es2022 --lib es2022 "$sunbird\crates\runtime\phoenix.d.ts" new-plugins-manager.js
```

Testing covered the JavaScript API definitions, simulated callbacks and real public feed formats. The live Discord client and banner rendering remain untested.
