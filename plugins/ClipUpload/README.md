# ClipUpload

Share an **existing MP4 recording from Discord Clips** with a local Sunbird command. This independent WebAssembly plugin targets Windows x64 and the [Sunbird prerelease SDK](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b).

## Install and use

1. Download **clip-upload.wasm** from Releases. Copy it to the plugins folder in the active Sunbird data directory (typically %LOCALAPPDATA%\DiscordPhoenix\sunbird\plugins for standalone installs). Restart Sunbird and enable Clip Upload in its plugin settings.
2. Open the destination channel and enter **/clipupload**. Optionally enter a title. Submit the local command to open the desktop file picker.
3. Pick an original .mp4 clip and review the channel ID, size, date and title. Choose **Send clip** to share it. Cancel closes the dialog without requesting an upload slot.

Share only recordings you have permission to distribute. The plugin sends the full file, including audio and embedded metadata. It uses clip.mp4 as the public filename. The participant field names only the sender. Creation time comes from the movie header when available, otherwise it falls back to the current time.

## Limits and permissions

The plugin accepts up to 10 MiB. It checks MP4 boxes for video, media data and an existing Discord clip identifier. It does not convert arbitrary video, add a clip identifier or increase upload limits. Discord controls attachment permissions and validates the recording. A server rejection or a changed upload endpoint can stop sharing.

The Discord write grant requests one attachment slot and posts one message after storage accepts the upload. The HTTP grant transfers unchanged bytes to the specific Discord attachment bucket over HTTPS, with redirects disabled. An account or channel change between stages stops subsequent requests. An interrupted upload may leave an unused temporary attachment. Check the channel before retrying an ambiguous network failure.

Protocol references [Clip attachments](https://docs.discord.food/resources/message#clips) and [cloud uploads](https://docs.discord.food/topics/cloud-uploads) are maintained by the Discord Userdoccers community. This is an unofficial client plugin.

## Build and verify

Run ./build.ps1 with PowerShell 7, Git, rustup, a working Rust host linker and Binaryen wasm-opt on PATH. The build fetches the pinned Sunbird SDK and writes dist/clip-upload.wasm. For local tests run the following from the repository root.

    cargo +stable test --manifest-path plugins/Cargo.toml --locked

Five offline tests cover MP4 checks, destination validation, cancellation, failure and account or channel changes, plus upload ordering and clip payloads. The service in tests is simulated. No live Discord upload, channel post or desktop UI test was performed.
