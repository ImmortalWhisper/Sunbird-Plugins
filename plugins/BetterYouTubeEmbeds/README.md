# BetterYouTubeEmbeds

A Windows x64 JavaScript plugin for [Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b). It repairs the local player URL of incoming YouTube video previews, including Shorts, live and shortened links. If Discord lost the start time in the preview but kept it in the message, the plugin takes it from the original link. Existing titles, thumbnails and message text stay in place.

If a video fails to load or has no preview, right-click the message and choose **Watch on YouTube in browser**. Select the video if the message contains several. The action builds a YouTube watch link from the validated video ID, playlist and timestamp. It opens a browser only when selected.

## Install

1. Download **better-youtube-embeds.js** from [Releases](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/tag/windows-2026.12.22).
2. In Sunbird's Plugins settings, choose **Open Plugins Folder** and copy the file there.
3. Reload plugins or restart the client. Enable Better YouTube Embeds and choose a preview mode in its settings.

## Preview modes

| Mode | Effect |
| --- | --- |
| Normalize player links | Use the [official embed format](https://developers.google.com/youtube/player_parameters) with supported start and end times. Preserve existing privacy-enhanced URLs. |
| Privacy-enhanced | Request YouTube's [privacy-enhanced player](https://support.google.com/youtube/answer/171780?hl=en) on youtube-nocookie.com. Some clients may decline that host. |
| Poster only | Convert video previews to link cards without a player. Thumbnail requests can still occur. Open the video from the message menu. |

**No in-player ad blocking.** Poster mode removes the embedded playback surface. YouTube still controls ads and playback restrictions when you watch a video. The plugin cannot repair provider errors involving identity, region, age, rights, disabled embedding or the client's browser engine.

## Data and permissions

Sunbird requires the gateway grant for incoming message and edit hooks and discord-write for changing the local result of a channel history GET. The plugin issues no Discord requests and modifies no outgoing messages. The http grant allows YouTube links and off-site player URLs. The plugin makes no fetch requests. The client or your browser contacts YouTube when loading media.

History pages with large unquoted integer fields are left unchanged to avoid rounding. Existing cached rows may keep the previous preview until refreshed. Suppressed embeds are left alone. Normalization skips mismatched IDs and media that already have a proxy URL. Other embed rewriting plugins can change the result.

## Test

The release JS is the source, with no bundler or external dependencies. Run `node --test plugin.test.cjs` with Node 22 or newer. Tests cover incoming messages, edits, history, player options, privacy and poster modes, malformed URLs, cancellation and the browser fallback. The plugin also passed a strict TypeScript check against the target's crates/runtime/phoenix.d.ts and an offline rquickjs 0.15 smoke test. No live Discord account or YouTube playback was used.
