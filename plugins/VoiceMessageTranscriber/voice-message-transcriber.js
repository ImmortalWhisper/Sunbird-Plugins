// @description Transcribe a selected voice message with a paired local Whisper helper
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions http

(() => {
  const settings = phoenix.settings.define({
    pairing: {
      type: "secret",
      title: "Helper pairing code",
      description: "Run start.cmd and paste its code here. Update it after restarting the helper.",
      default: "",
    },
    language: {
      type: "text",
      title: "Spoken language",
      description: "Leave blank to detect automatically, or enter a Whisper language code such as en, de or ja.",
      default: "",
    },
  });

  const endpoint = "http://127.0.0.1:48962";
  const voiceFlag = 1 << 13;
  const cdn = /^https:\/\/cdn\.discordapp\.com\/attachments\/([0-9]{1,20})\/([0-9]{1,20})\/[a-zA-Z0-9_-]+\.ogg(?:\?[a-zA-Z0-9._~%&=+-]+)?$/;
  /** @param {Phoenix.MessageContext} ctx */
  function voice(ctx) {
    const m = ctx.message;
    if (!m || m.id !== ctx.messageId || m.attachments?.length !== 1) return;
    const a = m.attachments[0];
    if (!(m.flags & voiceFlag) && !(a.waveform && a.duration_secs)) return;
    const match = cdn.exec(a.url);
    if (match && match[1] === m.channel_id && match[2] === a.id) return a;
  }

  let generation = 0;
  let busy = false;
  function reset() {
    generation++;
    busy = false;
  }
  phoenix.onAccountSwitch(reset);
  phoenix.onUnload(reset);

  /** @param {string} path @param {string} key @param {object} body */
  function post(path, key, body) {
    return phoenix.fetch(endpoint + path, {
      method: "POST",
      headers: { "X-Voice-Pair": key },
      body,
      redirectHosts: [],
    });
  }

  /** @param {Phoenix.MessageContext} ctx */
  async function transcribe(ctx) {
    const toast = (/** @type {string} */ text) => phoenix.ui.toast(text);
    const attachment = voice(ctx);
    if (!attachment) return toast("Reopen the voice message and try again.");
    if (busy) return toast("A voice transcription is already open.");
    if (attachment.size > 12 * 1024 * 1024 || (attachment.duration_secs ?? 0) > 600)
      return toast("Voice messages can be up to 12 MiB and 10 minutes.");
    const pair = settings.pairing.trim();
    if (!/^[a-f0-9]{48}$/.test(pair)) return toast("Enter the code from start.cmd in the plugin settings.");
    const language = settings.language.trim().toLowerCase();
    if (language && !/^[a-z]{2,3}$/.test(language))
      return toast("Use a Whisper language code such as en or leave it blank.");

    busy = true;
    const mine = generation;
    const key = pair.slice(0, 24);
    try {
      // Require the helper's half of the pairing code before sharing the signed URL.
      const hello = await post("/ready", key, {});
      if (mine !== generation) return;
      if (!hello.ok || hello.text() !== pair.slice(24)) return toast("Check your helper pairing code.");
      toast("Transcribing on this PC…");
      const job = await post("/start", key, { url: attachment.url, language });
      if (mine !== generation) return;
      if (job.status === 409) return toast("Whisper is still processing the previous clip.");
      if (job.status === 400) return toast("Check the language code and voice message.");
      const id = job.text();
      if (!job.ok || !/^[a-f0-9]{32}$/.test(id)) return toast("Whisper could not start this job.");
      for (let count = 0; count < 600; count++) {
        await phoenix.sleep(1000);
        if (mine !== generation) return;
        const result = await post("/result", key, { id });
        if (mine !== generation) return;
        if (result.status === 202) continue;
        if (result.status === 410) return toast("Voice link expired or unavailable. Reopen the message.");
        if (result.status === 413) return toast("The voice message is too large or too long.");
        if (!result.ok) return toast("Whisper could not decode or transcribe this clip.");
        const text = result.text().trim();
        if (!text) return toast("Whisper detected no speech.");
        const selected = await phoenix.ui.showSheet({
          title: "Voice transcript · Local Whisper",
          text,
          options: ["Copy transcript", "Close"],
        });
        if (mine === generation && selected === 0) phoenix.ui.copy(text);
        return;
      }
      toast("Whisper timed out. Try a shorter message.");
    } catch {
      if (mine === generation) toast("Check that the local Whisper helper is running.");
    } finally {
      if (mine === generation) busy = false;
    }
  }

  phoenix.ui.addMessageAction({
    label: "Transcribe voice message locally",
    visible: ctx => !!voice(ctx),
    onPress: ctx => { void transcribe(ctx); },
  });
})();
