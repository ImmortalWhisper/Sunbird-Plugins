// @description Open video attachments in a resizable, always-on-top Windows player
// @version 1.0.0
// @platform windows-x86_64
// @author ImmortalWhisper
// @permissions native

(() => {
  const libraryUrl = "https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/pip.dll";
  const sha256 = "42cf49120b6428d90cf66b44126a5dc2eff762a462926d0cdf93d5f54445c84e";
  const native = phoenix.native;
  /** @type {Promise<number> | undefined} */
  let library;
  let active = true;
  let request = 0;

  /** @param {unknown} url */
  function supported(url) {
    return typeof url === "string" && url.length <= 4096 &&
      !/[^!-~]|[\\#]/.test(url) && !url.split("?")[0].includes("/../") &&
      /^https:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net)\/attachments\//.test(url) &&
      /\.(mp4|m4v|mov|webm|wmv)$/i.test(url.split("?")[0]);
  }

  /** @param {Phoenix.MessageContext} ctx */
  function videos(ctx) {
    /** @type {{url:string, label:string, spoiler:boolean}[]} */
    const items = [];
    for (const a of ctx.message?.attachments ?? []) {
      if (!a || (a.content_type && !a.content_type.startsWith("video/") &&
          a.content_type !== "application/octet-stream")) continue;
      const url = [a.url, a.proxy_url].find(supported);
      if (!url || items.some(v => v.url === url)) continue;
      const label = String(a.filename || "Video").replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, "").slice(0, 90);
      const spoiler = label.startsWith("SPOILER_") || !!((a.flags || 0) & 8);
      items.push({ url, label: spoiler ? "Spoiler video" : label, spoiler });
    }
    return items;
  }

  /** @param {Phoenix.MessageContext} ctx */
  async function open(ctx) {
    const id = ++request;
    const items = videos(ctx);
    if (!items.length) return phoenix.ui.toast("Video unavailable. Reopen the message.");
    if (!native) return phoenix.ui.toast("PiP needs native code approval in Sunbird.");
    const index = items.length === 1 ? 0 : await phoenix.ui.choose({
      title: "Choose a video", options: items.map((item, i) => (i + 1) + ". " + item.label),
    });
    const selected = items[index];
    if (!selected || !active || request !== id) return;
    if (selected.spoiler && await phoenix.ui.choose({
      title: "Spoiler video", message: "Show this video above your other windows?",
      options: ["Play", "Cancel"],
    }) !== 0) return;
    if (!active || request !== id) return;
    if (!library) {
      library = native.load(libraryUrl, sha256).catch(error => {
        library = undefined;
        throw error;
      });
    }
    const player = await library;
    if (!active || request !== id) return;
    if (native.call(player, "play_video", selected.url) !== "ok") {
      phoenix.ui.toast("Windows could not open the video player.");
    }
  }

  phoenix.ui.addMessageAction({
    label: "Picture in Picture",
    visible: ctx => videos(ctx).length > 0,
    onPress: ctx => open(ctx).catch(() => {
      if (active) phoenix.ui.toast("PiP unavailable. Check native approval and Windows media support.");
    }),
  });

  phoenix.onAccountSwitch(() => {
    ++request;
    if (native && library) {
      library.then(player => {
        if (active) native.call(player, "close_video");
      }).catch(() => {});
    }
  });
  phoenix.onUnload(() => { active = false; });
})();
