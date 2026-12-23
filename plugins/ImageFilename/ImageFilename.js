// @description Show image and GIF filenames in the message menu and on hover with a compatible media layer.
// @author ImmortalWhisper
// @version 1.0.0
// @platform windows-x86_64

(() => {
  "use strict";

  // Older Sunbird builds expose only the menu. Both paths are local.
  const ui = /** @type {Phoenix.Ui & { showImageFilenames?(): Phoenix.Remover }} */ (phoenix.ui);
  const release = ui.showImageFilenames?.();
  if (release) phoenix.onUnload(release);

  const image = /\.(?:apng|avif|bmp|gif|heic|heif|jfif|jpe?g|png|tiff?|webp)$/i;
  /** @param {unknown} name */
  function valid(name) {
    return typeof name === "string" && name.length <= 1024 && image.test(name)
      && !name.startsWith("SPOILER_") && name.slice(0, name.lastIndexOf(".")).trim() !== ""
      && !/[\\/?#\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/.test(name);
  }

  /** @param {string | undefined} url */
  function basename(url) {
    if (typeof url !== "string") return;
    const path = url.split(/[?#]/, 1)[0];
    if (!/^https?:\/\/[^/]+\//i.test(path)) return;
    const raw = path.slice(path.lastIndexOf("/") + 1);
    if (raw.length > 3072) return;
    try {
      const decoded = decodeURIComponent(raw);
      if (valid(decoded)) return decoded;
    } catch {
      // A malformed escape must not hide the other images in the message.
    }
  }

  /** @param {Phoenix.Message | undefined} message */
  function namesFor(message) {
    /** @type {string[]} */
    const names = [];
    if (!message) return names;
    for (const file of message.attachments ?? []) {
      if (!file || file.is_spoiler || !valid(file.filename)) continue;
      if (file.content_type && !/^image\//i.test(file.content_type)) continue;
      names.push(file.filename);
    }
    // Avoid displaying names of hidden link previews or spoiler-wrapped URLs.
    if (((message.flags ?? 0) & 4) || message.content?.includes("||")) return names;
    for (const embed of message.embeds ?? []) {
      if (!embed) continue;
      const linked = embed.type === "gifv" || embed.type === "image";
      const name = basename(embed.image?.url)
        ?? (linked ? basename(embed.url) ?? basename(embed.thumbnail?.url) : undefined);
      if (name) names.push(name);
    }
    return names;
  }

  ui.addMessageAction({
    label: "Image filenames",
    visible: ({ message }) => namesFor(message).length > 0,
    onPress({ message }) {
      const names = namesFor(message);
      if (!names.length) {
        ui.toast("Image filenames are no longer available.");
        return;
      }
      const text = names.join("\n");
      ui.openPage({
        title: names.length === 1 ? "Image filename" : "Image filenames",
        sections: [
          { type: "code", text, monospace: true, highlight: false },
          { type: "buttons", buttons: [{
            label: names.length === 1 ? "Copy filename" : "Copy filenames",
            onPress() {
              ui.copy(text);
              ui.toast(names.length === 1 ? "Copied filename" : "Copied filenames");
            }
          }] }
        ]
      });
    }
  });
})();
