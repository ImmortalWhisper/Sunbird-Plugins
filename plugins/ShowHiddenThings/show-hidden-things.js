// @description Inspect cached server settings and channel details from their context menus.
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions gateway
// @enabled false

(() => {
  const settings = phoenix.settings.define({
    technical: { type: "switch", title: "Show numeric details", default: false,
      description: "Include IDs, raw flag values and channel sort positions." },
    features: { type: "switch", title: "List server features", default: true,
      description: "Include feature names reported in the local server cache." }
  });

  const kinds = new Map([[0, "Text"], [2, "Voice"], [4, "Category"], [5, "Announcement"],
    [13, "Stage"], [14, "Directory"], [15, "Forum"], [16, "Media"]]);
  const valid = id => typeof id === "string" && /^[1-9][0-9]{0,19}$/.test(id);
  const clean = value => typeof value === "string"
    ? value.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, " ").trim().slice(0, 120) : "";
  const key = id => id.padStart(20, "0");
  const known = n => Number.isSafeInteger(n) && n >= 0;
  const choice = (n, labels) => known(n) ? labels[n] ?? "Code " + n : null;
  const duration = n => !known(n) ? null : n === 0 ? "Off" :
    [86400, 3600, 60].map((size, i) => n % size ? null : n / size + [" d", " h", " min"][i])
      .find(Boolean) || n + " s";
  const line = (label, value) => value != null && value !== "" ? label + "    " + value : "";
  /** @returns {{type:"text", title:string, text:string}} */
  const section = (title, ...rows) => ({ type: "text", title, text: rows.filter(Boolean).join("\n") });

  // Only constant field names enter the SQL projection. IDs are always bound.
  const serverFields = ["name", "preferred_locale", "default_message_notifications",
    "afk_timeout", "nsfw_level", "explicit_content_filter", "verification_level", "mfa_level",
    "max_members", "max_video_channel_users", "max_stage_video_channel_users",
    "features", "system_channel_flags"];
  const channelFields = ["name", "type", "guild_id", "flags", "nsfw", "position",
    "rate_limit_per_user", "default_thread_rate_limit_per_user", "default_auto_archive_duration",
    "bitrate", "user_limit", "rtc_region", "video_quality_mode", "default_forum_layout",
    "default_sort_order"];
  const owner = "(SELECT json_extract(CAST(v AS TEXT),'$.id') FROM meta WHERE k='me') = ?";
  const doc = "CASE WHEN json_valid(CAST(v AS TEXT)) THEN CAST(v AS TEXT) END AS j";
  const guildSql = `
    WITH server AS (SELECT ${doc} FROM guilds WHERE k=? AND ${owner})
    SELECT ${serverFields.map(f => "coalesce(json_extract(j,'$.properties." + f +
      "'),json_extract(j,'$." + f + "')) AS " + f).join(", ")}
    FROM server WHERE j IS NOT NULL`;
  const visible = `json_extract(j,'$.type') IN (0,2,4,5,13,14,15,16)
    AND json_type(j,'$.flags')='integer' AND (json_extract(j,'$.flags') & 131072)=0`;
  const channelSql = `
    WITH channel AS (SELECT substr(k,1,20) AS server_key, ${doc} FROM channels
      WHERE k IN (SELECT k || ':' || ? FROM guilds) AND ${owner})
    SELECT ${channelFields.map(f => "json_extract(j,'$." + f + "') AS " + f).join(", ")},
           json_array_length(j,'$.available_tags') AS tags
    FROM channel WHERE ${visible} AND json_extract(j,'$.id') = ?
      AND json_extract(j,'$.guild_id') = ltrim(server_key, '0') LIMIT 1`;
  const countsSql = `
    WITH scoped AS (SELECT ${doc} FROM channels WHERE k GLOB ? AND ${owner})
    SELECT json_extract(j,'$.type') AS kind, count(*) AS total FROM scoped
      WHERE ${visible} AND json_extract(j,'$.guild_id') = ?
    GROUP BY kind ORDER BY kind`;

  async function server(id, user, token) {
    /** @type {(Record<string, unknown> & {system_channel_flags?: number})[]} */
    const [g] = await phoenix.stores.sql(guildSql, key(id), user);
    if (!g || revision !== token) return [];
    const sections = [
      section(clean(g.name) || "Server", line("Language", clean(g.preferred_locale)),
        line("Notifications", choice(g.default_message_notifications, ["All messages", "Mentions only"])),
        line("AFK timeout", duration(g.afk_timeout))),
      section("Moderation",
        line("Verification", choice(g.verification_level, ["None", "Low", "Medium", "High", "Very high"])),
        line("Moderator 2FA", choice(g.mfa_level, ["Optional", "Required"])),
        line("Media filter", choice(g.explicit_content_filter, ["Off", "Members without roles", "Everyone"])),
        line("Age rating", choice(g.nsfw_level, ["Default", "Explicit", "Safe", "Age restricted"]))),
      section("Limits", line("Members", g.max_members), line("Video users", g.max_video_channel_users),
        line("Stage video users", g.max_stage_video_channel_users))
    ];
    if (known(g.system_channel_flags)) {
      const muted = ["Member joins", "Server boosts", "Setup tips", "Join sticker replies",
        "Role subscriptions", "Subscription sticker replies"].filter((_, i) => g.system_channel_flags & (1 << i));
      sections.push(section("Suppressed system notices", ...muted));
    }
    /** @type {{kind:number,total:number}[]} */
    const counts = await phoenix.stores.sql(countsSql, key(id) + ":*", user, id);
    sections.push(section("Cached channels by type", ...counts.map(r => line(kinds.get(r.kind), r.total))));
    if (settings.features && typeof g.features === "string" && g.features.startsWith("[")) {
      let list;
      try { list = JSON.parse(g.features); } catch { list = []; }
      if (Array.isArray(list)) {
        const names = list.map(clean).filter(Boolean).sort().map(f => f.replace(/_/g, " ").toLowerCase());
        sections.push(section("Server features", ...new Set(names)));
      }
    }
    if (settings.technical) {
      sections.push(section("Numeric details", line("Server ID", id), line("System flags", g.system_channel_flags)));
    }
    // Keep the server name even on a sparse cache.
    if (!sections[0].text) sections[0].text = "Local server settings";
    return sections;
  }

  async function channel(id, user) {
    /** @type {(Partial<Phoenix.Channel> & {flags:number,type:number,tags:number|null})[]} */
    const [c] = await phoenix.stores.sql(channelSql, key(id), user, id);
    if (!c || !valid(c.guild_id)) return [];
    const sections = [
      section(clean(c.name) || "Channel", kinds.get(c.type),
        line("Age restricted", choice(c.nsfw, ["No", "Yes"])),
        c.flags & (1 << 21) ? "Spoiler channel" : ""),
      section("Posting defaults", line("Slowmode", duration(c.rate_limit_per_user)),
        line("Thread slowmode", duration(c.default_thread_rate_limit_per_user)),
        line("Archive after", known(c.default_auto_archive_duration) ? duration(c.default_auto_archive_duration * 60) : null))
    ];
    if (c.type === 2 || c.type === 13) {
      sections.push(section("Voice and video",
        line("Bitrate", known(c.bitrate) ? c.bitrate / 1000 + " kbps" : null),
        line("User limit", c.user_limit === 0 ? "Unlimited" : c.user_limit),
        line("Region", clean(c.rtc_region)),
        line("Video quality", choice(c.video_quality_mode, [null, "Automatic", "Full"]))));
    }
    if (c.type === 15 || c.type === 16) {
      sections.push(section("Post options", line("Available tags", c.tags),
        line("Tag required", c.flags & 16 ? "Yes" : "No"),
        line("Layout", choice(c.default_forum_layout, ["Default", "List", "Gallery"])),
        line("Sort by", choice(c.default_sort_order, ["Recent activity", "Creation time"])),
        c.flags & (1 << 15) ? "Media download options hidden" : ""));
    }
    if (settings.technical) {
      sections.push(section("Numeric details", line("Channel ID", id), line("Server ID", c.guild_id),
        line("Sort position", c.position), line("Flags", c.flags)));
    }
    return sections;
  }

  let revision = 0, stopped = false;
  /** @type {Phoenix.FloatingPanelHandle | undefined} */
  let panel;
  function clear() {
    revision++;
    panel?.close();
    panel = undefined;
  }
  phoenix.onUnload(() => { stopped = true; clear(); });
  phoenix.onAccountSwitch(clear);

  async function inspect(target, id, user) {
    if (stopped || !valid(id)) return;
    clear();
    if (!valid(user) || phoenix.here?.().userId !== user) {
      phoenix.ui.toast("Wait for the active account to finish loading.");
      return;
    }
    const token = revision;
    const isServer = target === "guild";
    try {
      const data = isServer ? await server(id, user, token) : await channel(id, user);
      if (revision !== token || phoenix.here?.().userId !== user) return;
      /** @type {Phoenix.PageSection[]} */
      const sections = data.filter(s => s.text);
      if (!sections.length) {
        sections.push({ type: "notice", title: "No details available",
          text: "Only cached servers and unobscured server channels can be inspected." });
      }
      sections.push({ type: "buttons", buttons: [
        { label: "Refresh", onPress: () => inspect(target, id, user) },
        { label: settings.technical ? "Hide numbers" : "Show numbers", onPress() {
          settings.technical = !settings.technical;
          inspect(target, id, user);
        } }
      ] });
      panel = phoenix.ui.showFloatingPanel({ title: isServer ? "Server settings" : "Channel details",
        width: 388, sections, onClose() { if (revision === token) panel = undefined; } });
    } catch {
      if (revision === token) phoenix.ui.toast("Couldn’t read local details. Try again after the cache syncs.");
    }
  }
  for (const target of /** @type {const} */ (["guild", "channel"])) {
    phoenix.ui.addMenuAction?.({
      target, label: target === "guild" ? "Inspect Server Settings" : "Inspect Channel Details",
      onPress({ id, currentUserId }) { inspect(target, id, currentUserId || phoenix.here?.().userId); }
    });
  }
})();
