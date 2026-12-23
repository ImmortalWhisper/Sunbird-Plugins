# ImageFilename

ImageFilename is a local Sunbird plugin for Windows x86-64. Right-click a message and choose **Image filenames** to see its image and GIF filenames. Choose **Copy filename** or **Copy filenames** to put the names on your clipboard.

**Hover needs [Sunbird PR #941](https://github.com/sunbird-tools/sunbird/pull/941).** On [stock prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b), the menu is available and hover is unavailable. The plugin detects `phoenix.ui.showImageFilenames` on a [compatible build](https://github.com/ImmortalWhisper/sunbird/tree/desktop/ports-image-filename) and registers the hover label automatically.

## Install

1. Download [ImageFilename.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/ImageFilename.js).
2. In Discord Phoenix open **Settings → Sunbird** and install the plugin from that file.
3. Enable **ImageFilename**. Use the message menu to see full filenames. If the runtime supports hover, move the pointer over an image or GIF in chat to see its label.

## Limits and privacy

- The menu needs message metadata supplied by Sunbird. It lists image attachments and eligible image previews. Hidden previews, spoiler-prefixed attachments and malformed filenames are skipped.
- Hover uses the favorite star layer and also enables the star on still images. A label requires a recognizable image filename in the media URL. A provider page or video without an image filename can have no label. The label shortens long filenames and keeps the extension. On small tiles it may be clipped.
- The plugin requests no extra permissions. It performs no downloads and stores no messages. It removes URL queries and fragments before displaying a filename and copies text only when asked.

## Verification

The release is the standalone `ImageFilename.js` file. There is no bundler or package dependency.

```sh
node --check ImageFilename.js
node --test test.mjs
```

The Node tests exercise both API variants using fixtures, including menu visibility, filename decoding, spoilers, the copy button, and hover registration and cleanup. The code was type-checked against stock and proposed Sunbird declarations. Neither path was exercised in a live Discord client.
