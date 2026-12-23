# Sunbird Plugins

Windows x64 plugins for Sunbird. Each of the 34 projects has a [separate folder](plugins) with source, setup instructions and tests or build information. The tables also cover existing catalog options and requests that could not be reproduced.

**[Original ZIP with 17 plugins](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/Sunbird-Windows-stable.zip)** · [All builds, including experiments](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/Sunbird-Windows-plugins.zip) · [Individual files and checksums](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/tag/windows-2026.12.22)

## Profile plugins v2

[FriendsSince](plugins/FriendsSince) uses Discord's own dates. [BetterMutualServers](plugins/BetterMutualServers) opens a native details dialog. **Side-by-side dates and the two-pane viewer require [Sunbird #950](https://github.com/sunbird-tools/sunbird/pull/950) on Windows x64 Phoenix 2.0.101989.** The [inline server row proposal](https://github.com/sunbird-tools/sunbird/pull/951) is unfinished. The ZIPs above still contain the earlier versions. The compatibility counts describe those original offline checks.

## Install

1. Extract the ZIP or download one plugin from the tables below.
2. Open **Sunbird Settings → Plugins → + File** and select its `.js` or `.wasm` file. Review its permissions and settings before enabling it.
3. Read the individual README before enabling native code or destructive actions. DLLs are loaded by the corresponding plugin. Do not launch them manually.

## Windows compatibility

| Build | Target Discord | Standalone plugins |
| --- | --- | ---: |
| [Stable v0.8.7](https://github.com/sunbird-tools/sunbird/releases/tag/v0.8.7) · 8e0c24c29 | 2.0.101652 | 17 |
| [Prerelease 3b302f745](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) | 2.0.101989 | 17 |

The original 17 plugins passed offline checks on both builds. The stable ZIP contains only those plugins. Additional options below cover helpers, limited features and existing catalog entries. [Full compatibility report and test notes](Sunbird-compatibility.csv)

Tests used both Sunbird runtime revisions offline. Each installer accepted 35 of 38 plugin files, including some that still need an additional runtime feature. Eleven WebAssembly files passed start, stop and restart checks on both Windows simulators. JavaScript parsing and local tests do not confirm live Discord behavior. The original checks used no signed-in account. See the v2 plugin folders for live test results.


## Plugins from the original standalone bundle

| Plugin | Stable | Prerelease | Scope | Files and reviews |
| --- | --- | --- | --- | --- |
| [BetterForwards](plugins/BetterForwards) | Compatible | Compatible | Review one forward, choose media, change channels or forward silently. Live sending remains untested. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/BetterForwards.js) |
| [BetterMutualServers](plugins/BetterMutualServers) | Dialog only | Dialog only | Native server picker with join dates and roles. Two-pane viewer requires #950. Inline cards pending. | [v2 download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/profile-cards-v2.0.0/BetterMutualServers.js) · [#950](https://github.com/sunbird-tools/sunbird/pull/950) |
| [BetterSearch](plugins/BetterSearch) | Compatible | Compatible | Apply 13 search filters from settings or the picker. No native inline autocomplete. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/BetterSearch.js) |
| [DirectFileDownload](plugins/DirectFileDownload) | Compatible | Compatible | Choose a message attachment and use Save As. Up to 64 MiB. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/direct-file-download.wasm) |
| [DuplicateCategory](plugins/DuplicateCategory) | Compatible | Compatible | Review and duplicate an empty category with its permission overwrites. Channels aren’t copied. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/DuplicateCategory.js) |
| [FriendsSince](plugins/FriendsSince) | Needs PR | Needs PR | Native Friends Since beside Member Since on Windows Phoenix 2.0.101989. Requires #950. | [v2 download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/profile-cards-v2.0.0/FriendsSince.js) · [#950](https://github.com/sunbird-tools/sunbird/pull/950) |
| [Ghosted](plugins/Ghosted) | Compatible | Compatible | Identify unanswered DMs using the latest cached messages. Sunbird also shares those markers with other name views. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/ghosted.js) |
| [JumpToTop](plugins/JumpToTop) | Compatible | Compatible | Jump to the first readable message from the toolbar or message menu. Windows must route Discord links to Phoenix. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/JumpToTop.js) |
| [MessageClickActions](plugins/MessageClickActions) | Compatible | Compatible | Configure message click actions. Check the settings before enabling optional delete gestures. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/message-click-actions.wasm) |
| [MessageLinkEmbeds](plugins/MessageLinkEmbeds) | Compatible | Compatible | Compact previews of links to readable messages, with text and attachment counts. No rich media preview. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/MessageLinkEmbeds.js) |
| [MessageLoggerEnhanced](plugins/MessageLoggerEnhanced) | Compatible | Compatible | Local, in-memory history and ghost ping detection. Rapid or uncached edits and deletions can be missed. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/message-logger-enhanced.js) |
| [NewPluginsManager](plugins/NewPluginsManager) | Compatible | Compatible | Track new Windows catalog listings after an initial baseline. Stable and prerelease histories are separate. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/new-plugins-manager.js) |
| [QuickMention](plugins/QuickMention) | Compatible | Compatible | Adds a hover toolbar button. The bundled Quick Mention offers a menu command. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/quick-mention-toolbar.wasm) |
| [ShowHiddenChannels](plugins/ShowHiddenChannels) | Compatible | Compatible | Lists delivered channel metadata at the sidebar foot and in the server menu. Hidden names and messages stay private. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/show-hidden-channels.js) |
| [ShowHiddenThings](plugins/ShowHiddenThings) | Compatible | Compatible | Read cached, permitted server and channel details. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/show-hidden-things.js) |
| [WhoReacted](plugins/WhoReacted) | Compatible | Compatible | Browse avatars in a message-menu gallery. Optional inline avatars need the separate reactions PR. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/who-reacted.wasm) · [PR #874](https://github.com/sunbird-tools/sunbird/pull/874) |
| [WhosWatching](plugins/WhosWatching) | Compatible | Compatible | Show viewers of your own guild or call screen share from a panel or slash command. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/whos-watching.js) |

## Already available on both builds

| Plugin | Stable | Prerelease | Scope | Files and reviews |
| --- | --- | --- | --- | --- |
| [ImageZoom](https://github.com/sunbird-tools/sunbird/tree/prerelease/plugins/image-zoom) | Catalog | Catalog | Already in the catalog. Hold the left mouse button over an image or GIF and scroll to zoom. Shift + scroll resizes the lens. | [Download](https://assets.sunbird.tools/plugins/image-zoom.wasm) |
| [NoSystemBadge](https://github.com/sunbird-tools/sunbird/blob/3b302f7453b153f6c09f8a2223ecf631cc49bb5b/crates/runtime-desktop/src/unread_badge.rs) | Taskbar setting | Taskbar setting | Turn off Enable Unread Message Badge under Notifications. The taskbar badge clears. A separate Phoenix tray indicator remains unverified. PR #639 is optional. | [PR #639](https://github.com/sunbird-tools/sunbird/pull/639) |
| [PreviewMessage](https://github.com/sunbird-tools/sunbird/tree/prerelease/plugins/preview-message) | Catalog | Catalog | Already in the catalog. The composer action previews what your enabled plugins would send. | [Download](https://assets.sunbird.tools/plugins/preview-message.wasm) |
| [ServerInfo](https://github.com/sunbird-tools/plugins/tree/main/server-details) | Catalog | Catalog | Install Server Details from the official plugin registry and right-click a server. | [Download](https://plugins.sunbird.tools/server-details/1.0.8/plugin.wasm) |

## Additional setup

| Plugin | Stable | Prerelease | Scope | Files and reviews |
| --- | --- | --- | --- | --- |
| [PictureInPicture](plugins/PictureInPicture) | Extra setup | Extra setup | Play supported video attachments in a floating Windows player. Playback starts from the beginning. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/picture-in-picture.js) |
| [VoiceMessageTranscriber](plugins/VoiceMessageTranscriber) | Extra setup | Extra setup | Use the Windows ZIP with Python 3.12 and the paired local Whisper helper. Selected Ogg/Opus voice messages only. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/VoiceMessageTranscriber-windows-x64.zip) |

## Partial implementations

| Plugin | Stable | Prerelease | Scope | Files and reviews |
| --- | --- | --- | --- | --- |
| [AlwaysTrust](plugins/AlwaysTrust) | Partial | Partial | Remember approved HTTPS hosts for 30 days via a message menu. Normal link clicks keep Discord’s warnings. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/AlwaysTrust.js) |
| [BetterYouTubeEmbeds](plugins/BetterYouTubeEmbeds) | Partial | Partial | Normalize YouTube links, timestamps and privacy options. Poster mode avoids automatic playback. In-player ads remain. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/better-youtube-embeds.js) |
| [CancelFriendRequest](plugins/CancelFriendRequest) | Partial | Partial | Cancel from a user menu with confirmation. If the request is accepted during cancellation, Discord could remove the new friendship. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/CancelFriendRequest.js) |
| [ClipUpload](plugins/ClipUpload) | Partial | Partial | Send an existing Discord MP4 clip up to 10 MiB. Ordinary local videos cannot be converted into clips. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/clip-upload.wasm) |
| [FixSpotifyEmbeds](plugins/FixSpotifyEmbeds) | Partial | Partial | Use a separate Windows player with volume control. Inline Spotify embed controls stay unchanged. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/fix-spotify-embeds.js) |
| [OpenInApp](plugins/OpenInApp) | Partial | Partial | Confirm a supported app handoff from the message menu. Regular link clicks stay unchanged. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/OpenInApp.js) |
| [RevealAllSpoilers](plugins/RevealAllSpoilers) | Partial | Partial | Show text previews by message or channel, plus eligible spoiler images per message. Native spoiler masks stay in place. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/reveal-all-spoilers.wasm) |
| [StreamerModeOn](plugins/StreamerModeOn) | Partial | Partial | Temporarily suppress selected sounds and interface elements while sharing. Discord’s built-in streamer mode stays unchanged. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/streamer-mode-on.wasm) |

## Features that require Sunbird changes

A linked PR must be included in the installed runtime for its feature to work. **ExpressionManager** already supports the standard actions and **ImageFilename** already offers its menu. The extended sticker build and hover labels require their respective PRs.

| Plugin | Stable | Prerelease | Scope | Files and reviews |
| --- | --- | --- | --- | --- |
| [BetterUploadButton](plugins/BetterUploadButton) | PR needed | PR needed | Adds an upload arrow with a left-click file picker and right-click media choices. The original plus menu stays intact. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/BetterUploadButton.js) · [PR #945](https://github.com/sunbird-tools/sunbird/pull/945) |
| [ExpressionManager](plugins/ExpressionManager) | Standard only | Standard only | On stock, copy, save, edit or delete expressions and clone emoji. Only sticker cloning needs the PR and extended build. Install only one variant. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/expression-manager.wasm) · [Sticker build](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/expression-manager-sticker.wasm) · [PR #943](https://github.com/sunbird-tools/sunbird/pull/943) |
| [ForceOwnerCrown](plugins/ForceOwnerCrown) | PR needed | PR needed | Use the native crown with the PR build on Windows x64 Discord 2.0.101989. The old SVG version is a different implementation. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/force-owner-crown.wasm) · [PR #940](https://github.com/sunbird-tools/sunbird/pull/940) |
| [ImageFilename](plugins/ImageFilename) | Menu only | Menu only | Copy or list names through the message menu on stock. Hover labels need the linked change. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/ImageFilename.js) · [PR #941](https://github.com/sunbird-tools/sunbird/pull/941) |
| [LimitlessScreenshare](plugins/LimitlessScreenshare) | PR needed | PR needed | Uses the proposed Go Live quality API. This build caps resolution and frame rate at 720p and 30 FPS. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/limitless-screenshare.js) · [PR #329](https://github.com/sunbird-tools/sunbird/pull/329) |
| [NoTypingAnimation](plugins/NoTypingAnimation) | PR needed | PR needed | Keep the typing indicator visible and stop its dots. Requires the proposed runtime tweak or updated No Animations. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/no-typing-animation.wasm) · [PR #944](https://github.com/sunbird-tools/sunbird/pull/944) |
| [ShowAllMessageButtons](plugins/ShowAllMessageButtons) | PR needed | PR needed | Show the extended Shift-hover message actions on Windows. The existing registry version is for macOS ARM64. | [Download](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/show-all-message-buttons-win.wasm) · [PR #946](https://github.com/sunbird-tools/sunbird/pull/946) |
| [VolumeBooster](https://github.com/01M/sunbird/tree/volume-booster/plugins/volume-booster) | PR needed | PR needed | The existing PR bundles its own plugin and reserves the gain control for it. No standalone replacement. | [PR #762](https://github.com/sunbird-tools/sunbird/pull/762) |
| FixCodeblockGap | PR needed | PR needed | The patch fixes extra rows after code fences in Sunbird-rendered markup. Native chat behavior remains unverified. This is a runtime fix without a separate plugin. | [PR #942](https://github.com/sunbird-tools/sunbird/pull/942) |

## Issues that could not be confirmed

| Plugin | Stable | Prerelease | Scope | Files and reviews |
| --- | --- | --- | --- | --- |
| FixImagesQuality | Unconfirmed | Unconfirmed | Couldn’t establish a current forced resolution reduction on the Windows client. | — |
| [FixYoutubeEmbeds](https://github.com/ImmortalWhisper/Sunbird-Plugins/tree/main/plugins/BetterYouTubeEmbeds) | Unconfirmed | Unconfirmed | BetterYouTubeEmbeds offers a playback fallback. No verified native player repair. | — |
| SearchFix | Unconfirmed | Unconfirmed | Couldn’t reproduce the old high-offset error. Applying the legacy cutoff could hide valid results. | — |
| NoOnboardingDelay | Unconfirmed | Unconfirmed | Couldn’t isolate an unnecessary delay in the current guild welcome flow. No changes to onboarding. | — |

## Building from source

Use the instructions inside each plugin folder. Build tools vary by project. Plugin-specific licenses and notices are kept alongside their sources. The Windows release includes a checksum file for the downloadable assets.
