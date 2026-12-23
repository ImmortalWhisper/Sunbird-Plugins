# VoiceMessageTranscriber

Right-click one voice message in Sunbird and select **Transcribe voice message locally**. A private transcript opens in a scrollable dialog with **Copy transcript** and **Close**. The helper runs multilingual Whisper tiny on your CPU. No GPU or transcription API key is required.

Built for Windows x64 and the stock [Sunbird prerelease at 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b). The plugin needs the included Python helper. No runtime patch is required.

## Install

1. Install 64-bit [Python 3.12](https://www.python.org/downloads/windows/) with the Python launcher or add Python to PATH.
2. Download [VoiceMessageTranscriber-windows-x64.zip](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/VoiceMessageTranscriber-windows-x64.zip) and extract it to a writable local folder. Keep the extracted folder.
3. Run **setup.cmd** once. It creates a private Python environment, installs the packages from PyPI, then downloads and verifies the [pinned Whisper tiny model](https://huggingface.co/Systran/faster-whisper-tiny/tree/d90ca5fe260221311c53c58e660288d3deb8d356) from Hugging Face. The model files total about 78 MB.
4. Run **start.cmd** and leave the window open.
5. In **Settings → Sunbird → Plugins → + File** choose `voice-message-transcriber.js` from the folder. Enable the plugin and open its settings.
6. Paste the code from the helper window into **Helper pairing code** and press Enter. Each helper restart creates a new code. Stop the helper with Ctrl+C.
7. Right-click a voice message and select **Transcribe voice message locally**. For a short clip, setting **Spoken language** to a code such as `en` or `fr` can help. Leave it blank for automatic detection.

## Privacy and behavior

- Only the selected action initiates a request. The plugin asks for Sunbird's `http` permission to contact the paired service at `127.0.0.1:48962`. Sunbird uses Windows network settings. Keep loopback traffic local if using a proxy.
- After pairing, the plugin sends the selected signed attachment URL and language to the local helper. The helper downloads the Ogg file from `cdn.discordapp.com` over HTTPS, refuses redirects, and runs [faster-whisper](https://github.com/SYSTRAN/faster-whisper) locally. The helper never uploads the audio or transcript. The CDN sees the download.
- Audio and transcripts stay in memory during processing. The helper discards results on retrieval or after 30 seconds. Copying explicitly puts text on your clipboard, where your OS clipboard history or sync settings may apply. Sunbird stores the pairing code in a masked plugin setting.
- Account changes and disabling the plugin discard pending UI results. Inference already running in the helper may finish. No message is sent, edited or injected, and there is no automatic listening or microphone access.

## Limits

The menu needs a loaded message with one matching Discord CDN voice attachment and voice metadata. Only standard Ogg/Opus voice messages up to 12 MiB and ten minutes are supported. Expired links may require reloading the message. The helper handles one job at a time. After ten minutes of polling the plugin stops waiting. Whisper can miss speech, infer the wrong language, or produce inaccurate words. Check the original audio if accuracy matters.

## Verification and development

On Windows x64 with Python 3.12 and Node.js installed, run `setup.cmd` first. Then in PowerShell run

```powershell
node --test test.cjs
.\.venv\Scripts\python.exe -m unittest -v
.\smoke.ps1
```

The smoke test uses the default Windows speech synthesizer to create an English sample, encodes it to Ogg/Opus, then runs the plugin in a Node fixture against a real loopback helper on an ephemeral test port and real CPU Whisper inference. Only the attachment download is substituted in the helper. An English Windows voice is recommended. The tests never connect to Discord.

For a strict API check, set `$Sunbird` to the cited Sunbird checkout and run

```powershell
npx --yes -p typescript@5.9.3 tsc --strict --allowJs --checkJs --noEmit --target es2020 "$Sunbird/crates/runtime/phoenix.d.ts" voice-message-transcriber.js
```

To build the distribution from a committed checkout, run `git archive -o VoiceMessageTranscriber-windows-x64.zip HEAD`. The JavaScript runs directly in Sunbird. The archive includes the helper, setup scripts and tests. It excludes model weights and installed dependencies.

The plugin was type-checked against the pinned Sunbird API and tested with synthetic speech. The live client menu and real CDN downloads have not been exercised.
