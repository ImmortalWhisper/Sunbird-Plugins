# NoTypingAnimation

Keep the native typing indicator visible while its three dots stay still. This Windows x64 WASM plugin requests the Sunbird desktop tweak `no-animation-typing-dots`. It requires a build of Sunbird that implements that tweak. **Stock prerelease 3b302f74 cannot run this plugin.**

## Installation

1. Use a Windows x64 Sunbird build containing [the typing dots change](https://github.com/ImmortalWhisper/sunbird/tree/desktop/ports-no-typing-animation). That branch also adds a **Typing dots** switch to the bundled **No Animations** plugin. Either switch works independently.
2. For a standalone switch, download `no-typing-animation.wasm` from [Releases](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/tag/windows-2026.12.22).
3. In Settings → Sunbird → Plugins, select **+ File**, choose the WASM, and enable it. Disable it to release its request. If the bundled switch is also on, turn both off to restore motion.

The plugin requests no account, network or gateway permissions. It leaves typing notifications, usernames and the channel list decorations provided by other plugins alone. It controls the visible pose of the dots. The native motion function still runs, so this makes no claim about CPU usage.

## Building

Use PowerShell 7, Git, Rustup and Binaryen. Set `WASM_OPT` to the Binaryen executable if it is outside your PATH. Run `./build.ps1` to fetch the pinned upstream SDK and write the plugin to `dist`. The SDK includes the generic tweak API. The running host must provide the specific tweak.

## Testing

Run `./test.ps1` after building to check the component header, required interfaces, tweak name and target. To exercise startup, release and restart offline, pass paths from the modified Sunbird checkout to the same script.

```powershell
./test.ps1 -Harness ./plugin-harness.exe -StandIn ./stand_in.dll -Events ./windows.events
```

The harness uses a synthetic gateway and the event names produced by Sunbird's `sigscan <offline Windows build> events`. The desktop change includes tests for enabling and releasing the still pose, platform restrictions and the two independent settings. The native locator matched Windows Discord Phoenix builds 2.0.101321, 2.0.101652 and 2.0.101989 in offline checks. No live client verification has been performed. If the host cannot find the rendering path, activation returns an error.

## Credits and license

Built with the [Sunbird SDK and plugin packaging tools](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b). The toolchain and Cargo configuration follow that checkout. The bundled No Animations plugin was created by sin-ack. This standalone consumer and the SDK are provided under the [EUPL 1.2](LICENSE).
