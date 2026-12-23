// @description Open Spotify embeds in a Windows player with its own volume slider.
// @version 0.1.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions native
// @warning Runs a native WebView2 player after approval. The inline player is unchanged.
(() => {
    const dll = "https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/SpotifyPlayer.dll";
    const hash = "285d7e084e96b9df6cbe58296fe8acfa5c5887f276de27ebec61701f3fae37cc";
    let loaded;
    let disposed = false;
    phoenix.onUnload(() => { disposed = true; });

    /** @param {Phoenix.MessageContext} ctx */
    function paths(ctx) {
        /** @type {Set<string>} */
        const choices = new Set();
        const message = ctx.message;
        if (!message || ((message.flags || 0) & 4)) return [];
        for (const embed of message.embeds || []) {
            for (const url of [embed.url, embed.video?.url]) {
                if (typeof url !== "string") continue;
                const match = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(?:embed\/)?((?:track|album|artist|playlist|episode|show)\/[a-zA-Z0-9]{22})\/?(?:[?#][^\s]*)?$/.exec(url);
                if (match) {
                    choices.add(match[1]);
                    break;
                }
            }
        }
        return [...choices];
    }

    /** @param {Phoenix.MessageContext} ctx */
    async function launch(ctx) {
        const native = phoenix.native;
        if (!native) {
            phoenix.ui.toast("Enable native code for Fix Spotify Embeds to open the player.");
            return;
        }
        const options = paths(ctx);
        if (!options.length) return;
        const index = options.length === 1 ? 0 : await phoenix.ui.choose({
            title: "Choose Spotify embed",
            options
        });
        if (!options[index] || disposed) return;
        try {
            const id = await (loaded ??= native.load(dll, hash));
            if (disposed) return;
            const result = native.call(id, "open_player", options[index]);
            if (result === "busy") phoenix.ui.toast("Close the open Spotify player first.");
            else if (result !== "ok") phoenix.ui.toast("Could not open this Spotify embed.");
        } catch {
            loaded = undefined;
            if (!disposed) phoenix.ui.toast("Player unavailable. Check native approval and download access.");
        }
    }

    phoenix.ui.addMessageAction({
        label: "Open Spotify embed with volume",
        visible: ctx => paths(ctx).length > 0,
        onPress: ctx => { launch(ctx).catch(() => phoenix.ui.toast("Player unavailable.")); }
    });
})();
