# DirectFileDownload

Save an attachment from a message with **Download attachment…** in its context menu. If a message has several files, choose one. Once the transfer succeeds, Sunbird opens Windows Save As to create a new file. Cancel to discard the downloaded bytes. The plugin never launches the file or opens a browser.

## Install

1. Download [direct-file-download.wasm](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/direct-file-download.wasm).
2. In Sunbird's Plugins settings, install from a file and choose the downloaded component.
3. Review the Web requests and Save files grants, then enable DirectFileDownload.

The target is Windows x64 on [Sunbird prerelease 3b302f74](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) with Discord Phoenix 2.0.101989. This independent implementation uses the stock WASM SDK.

## Scope and limits

- The plugin reads attachment metadata supplied to the message menu. It only requests HTTPS attachment URLs on cdn.discordapp.com matching that channel and file ID. It preserves the signed query, sends no account headers, refuses redirects and never logs URLs.
- The menu action covers regular uploaded attachments. Expired links, missing metadata, embedded links, forwarded attachments from other channels and ephemeral attachment paths are unsupported.
- Sunbird buffers each response and limits downloads to **64 MiB**. Only one selection or transfer runs at once. Cancelling Save As still uses the transfer bandwidth. Existing files are never overwritten. If a write fails, Sunbird may leave an incomplete file.
- Ordinary media and text files keep their extension. Other names get a .download suffix or a neutral fallback. Save As allows you to choose the final name. Treat files from others as untrusted. The host's file API does not promise browser-style scanning or a Windows internet-zone marker.

## Build and check

Use PowerShell 7 with Git, Rustup, the Rust toolchains in plugins/rust-toolchain.toml and Binaryen's wasm-opt on PATH. Run the following from the repository root.

~~~powershell
./build.ps1
./test.ps1
~~~

The build fetches the pinned SDK into .sunbird and packs dist/direct-file-download.wasm. Tests check URI and ID validation, safe filename suggestions, cancellation, selection and response integrity. They also check the packed component for its expected interfaces. No live Discord, file-picker or CDN session was used for validation.
