// @description Upload on left-click. Right-click for the inline GIF and emoji menu.
// @author ImmortalWhisper
// @platform windows-x86_64
// @version 1.0.0
// @enabled false

(() => {
  const register = phoenix.ui.addComposerPickerButton;
  if (!register) {
    phoenix.ui.toast("BetterUploadButton needs Sunbird’s composer picker API.");
    return;
  }

  /** @param {string} path */
  function icon(path) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">'
      + '<path fill-rule="evenodd" d="' + path + '"/></svg>';
  }

  const uploadIcon = icon("M11 16V6.8L7.4 10.4 6 9 12 3 18 9 16.6 10.4 13 6.8V16ZM3 14H5V19H19V14H21V19Q21 21 19 21H5Q3 21 3 19Z");
  const gifIcon = icon("M3 3H21Q23 3 23 5V19Q23 21 21 21H3Q1 21 1 19V5Q1 3 3 3ZM3 5V19H21V5ZM5 8H10V10H7V14H8V13H7.5V11H10V16H5ZM11 8H13V16H11ZM14 8H19V10H16V11.5H18.5V13.5H16V16H14Z");
  const emojiIcon = icon("M12 1A11 11 0 1 0 12 23A11 11 0 1 0 12 1ZM12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3ZM7 9A1.5 1.5 0 1 0 10 9A1.5 1.5 0 1 0 7 9ZM14 9A1.5 1.5 0 1 0 17 9A1.5 1.5 0 1 0 14 9ZM6 13Q12 19 18 13Q17 18 12 18Q7 18 6 13Z");

  /** @type {Phoenix.ButtonRemover[]} */
  const menu = [];
  let generation = 0;
  let active = true;
  const upload = register({
    picker: "upload",
    label: "Upload file • Right-click for media",
    icon: uploadIcon,
    onPress(_ctx, button) {
      if (!active) return;
      // The host dispatches the picker itself only on left press.
      if (button === "left" || menu.length) close();
      else if (button === "right") expand();
    },
  });

  function close() {
    generation++;
    if (!menu.length) return;
    for (const remove of menu.splice(0)) remove();
    if (active) upload.update({ tint: null });
  }

  function expand() {
    if (!register) return;
    const session = ++generation;
    try {
      upload.update({ tint: 0xff99aaff });
      menu.push(register({ picker: "gif", label: "Choose GIF", icon: gifIcon, onPress: close }));
      menu.push(register({ picker: "emoji", label: "Choose emoji", icon: emojiIcon, onPress: close }));
      phoenix.sleep(10000).then(() => {
        if (active && session === generation) close();
      });
    } catch {
      close();
      phoenix.ui.toast("Unable to open the media menu.");
    }
  }

  phoenix.onUnload(() => {
    active = false;
    close();
    upload();
  });
})();
