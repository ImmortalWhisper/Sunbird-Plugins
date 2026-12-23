# LimitlessScreenshare

A Windows x64 Sunbird plugin for setting the size and frame rate of your next Go Live share.

**Requires [Sunbird PR #329](https://github.com/sunbird-tools/sunbird/pull/329).** The stock [prerelease checked here](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) lacks both the `go-live` permission and `phoenix.goLive`. Stock Sunbird cannot run this plugin. The release is for testing on a compatible runtime. I have not tested a live call, capture device or encoder. The PR targets an older Phoenix build and its availability on current clients is unverified.

## Install

1. Use a Windows x64 Sunbird runtime that implements the [PR's JavaScript API](https://github.com/MerkDesigns/sunbird/blob/caf7984c81e9af818866f04ead169df8746682d6/crates/runtime/phoenix.d.ts#L1057-L1144).
2. Download [limitless-screenshare.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/limitless-screenshare.js). In **Settings → Sunbird → Plugins**, install it from a file.
3. Review the `go-live` permission and enable the plugin. That grant includes encoder settings, stats and codec controls. The plugin sets only width, height and frame rate. It never starts, stops or switches a share.

## Use

Choose **Custom** or a preset, then press **Apply to future shares**. For custom settings, commit each number with Enter. Start your share normally through Discord. If you are already sharing, your edits take effect the next time you start sharing.

| Profile | Size | Frames per second |
| --- | --- | --- |
| Slides | 1280 × 720 | 10 |
| Motion | 960 × 540 | 30 |
| Compact | 640 × 360 | 15 |
| Custom | Even width 160–1280 and even height 90–720 | Integer 1–30 |

The plugin uses [Discord's published limit for all users](https://support.discord.com/hc/en-us/articles/360040816151-Go-Live-and-Screen-Share). It cannot verify higher account limits, so the same ceiling applies to everyone. It leaves access checks, audio, bitrate and codecs alone. Delivery depends on hardware, network conditions and the receiving client.

- **Check applied and last share settings** compares this plugin's next request with the last encoder request reported by the host.
- **Check live video** asks for sender measurements once. No statistics are collected in the background. Some hosts lack live measurements, and the sender can be idle until someone watches.
- **Use Discord defaults** releases the profile and clears the saved request. You can still edit your custom values. Disabling unloads the profile. Re-enabling restores the last applied values unless you cleared them.
- Only one plugin can own a profile. If another one holds it, release its profile and press **Apply** again. If the build has no supported sender, the plugin stops with a compatibility error.

## Verification

The JavaScript file is the installable plugin. No bundler or runtime dependency is required. From the repository root, use Node.js 22 or newer.

```sh
node --check limitless-screenshare.js
node --test plugin.test.mjs
```

The tests exercise the plugin in a Node VM with simulated host calls. They cover bounds, presets, saved state, rejection, ownership, unavailable measurements and unload. To type-check against PR #329, use its pinned declarations above as `phoenix.d.ts` with TypeScript 5.9.3.

```sh
npx -p typescript@5.9.3 tsc --allowJs --checkJs --noEmit --strict --target ES2020 --lib ES2020 phoenix.d.ts limitless-screenshare.js
```

The same check against the stock declarations reports that `Api.goLive` is missing. These checks establish the plugin's API requirements. They do not establish whether the native runtime works on a particular Phoenix release.

This is an independent implementation of custom sharing profiles. Credit to MerkDesigns for the proposed Sunbird API.
