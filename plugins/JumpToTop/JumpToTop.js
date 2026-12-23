// @description Jump to the first readable message in this channel from the toolbar or a message menu.
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions discord-read

(() => {
  const label = "Jump to first message";
  const icon = "res://ic_mana_arrow_up";
  let generation = 0;
  /** @type {string | null} */
  let pending = null;

  function cancel() {
    generation++;
    pending = null;
  }
  phoenix.onAccountSwitch(cancel);
  phoenix.onUnload(cancel);

  /** @param {unknown} value @returns {value is string} */
  function snowflake(value) {
    return typeof value === "string" && /^[1-9][0-9]{0,19}$/.test(value)
      && (value.length < 20 || value <= "18446744073709551615");
  }

  /** @param {number} status */
  function unavailable(status) {
    if (status === 403) return "You don't have access to this history.";
    if (status === 404) return "Channel unavailable.";
    if (status === 429) return "Discord is busy. Try again later.";
    return "Could not load channel history.";
  }

  /** @param {string | null} [fromMessage] */
  async function jump(fromMessage) {
    // The desktop header callback currently has a null channelId.
    const start = phoenix.here?.();
    const channel = start?.channelId;
    if (!snowflake(channel) || !snowflake(start?.userId)) {
      phoenix.ui.toast("Open a channel first.");
      return;
    }
    if (fromMessage && fromMessage !== channel) {
      phoenix.ui.toast("Open that message's channel first.");
      return;
    }
    if (pending === channel) return;
    pending = channel;
    const ticket = ++generation;
    const current = () => {
      if (ticket !== generation) return false;
      const here = phoenix.here?.();
      return here?.channelId === channel && here.userId === start.userId;
    };
    try {
      const path = `/channels/${channel}`;
      // A single forward page with a cursor below real message snowflakes.
      const response = await phoenix.discord.get(path + "/messages?after=1&limit=1");
      if (!current()) return;
      if (!response.ok) return phoenix.ui.toast(unavailable(response.status));
      /** @type {Phoenix.GatewayMessage[]} */
      const rows = response.json();
      if (Array.isArray(rows) && !rows.length) {
        return phoenix.ui.toast("No readable messages in this channel.");
      }
      const first = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
      if (!first || first.channel_id !== channel || !snowflake(first.id)) {
        return phoenix.ui.toast("Could not identify the first message.");
      }

      // Desktop here() often omits guildId even for guild channels.
      let guild = start.guildId ?? first.guild_id;
      if (!guild) {
        const meta = await phoenix.discord.get(path);
        if (!current()) return;
        if (!meta.ok) return phoenix.ui.toast(unavailable(meta.status));
        /** @type {Phoenix.Channel} */
        const info = meta.json();
        if (info?.id !== channel) return phoenix.ui.toast("Channel unavailable.");
        guild = info.type === 1 || info.type === 3 ? "@me" : info.guild_id;
      }
      if (guild !== "@me" && !snowflake(guild)) {
        return phoenix.ui.toast("Could not identify the server.");
      }
      if (!phoenix.ui.openUrl) return phoenix.ui.toast("Discord links are unavailable.");
      try {
        phoenix.ui.openUrl(`discord://-/channels/${guild}/${channel}/${first.id}`);
      } catch {
        phoenix.ui.toast("Could not open the Discord link.");
      }
    } catch {
      if (current()) phoenix.ui.toast("Could not read history. Try again after Discord connects.");
    } finally {
      if (ticket === generation) pending = null;
    }
  }

  phoenix.ui.addHeaderButton({ label, icon, onPress: () => jump() });
  // Some layouts, including DMs, omit the member list toolbar.
  phoenix.ui.addMessageAction({
    label, icon,
    onPress: ctx => jump(ctx.message?.channel_id ?? ctx.channelId),
  });
})();
