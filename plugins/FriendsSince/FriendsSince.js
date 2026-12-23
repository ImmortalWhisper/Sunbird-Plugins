// @description Place Discord's native Friends Since alongside Member Since on full profiles.
// @version 2.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @enabled false

(() => {
  const layout = /** @type {{setProfileCardLayout?:(options:{inlineDates?:boolean})=>boolean}} */ (phoenix.ui);
  if (!layout.setProfileCardLayout?.({inlineDates: true})) {
    phoenix.ui.toast("Discord already shows Friends Since on full profiles. Side-by-side dates require Sunbird profile card support.");
    return;
  }
  // Keep the original localized dates, icons and tooltips, including Discord's
  // decision to omit the field. Never duplicate a date beside a name.
  phoenix.onUnload(() => layout.setProfileCardLayout?.({}));
})();
