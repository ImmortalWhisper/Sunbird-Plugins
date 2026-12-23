// @description Browse locked channel types by category in the sidebar or server menu. Uses local metadata only.
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions gateway
// @enabled false

(() => {
  const kinds = new Map([[0, "Text"], [2, "Voice"], [5, "Announcement"],
    [13, "Stage"], [15, "Forum"], [16, "Media"]]);
  const valid = id => typeof id === "string" && /^[1-9][0-9]{0,19}$/.test(id);
  const clean = name => String(name || "").replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, " ").trim();
  const count = (n, one, many) => n + " " + (n === 1 ? one : many);

  // Return names only for visible categories. Never select whole cache records.
  const sql = `
    WITH docs AS (
      SELECT CASE WHEN json_valid(CAST(v AS TEXT)) THEN CAST(v AS TEXT) END AS j
      FROM channels WHERE k GLOB ?
        AND (SELECT json_extract(CAST(v AS TEXT), '$.id') FROM meta WHERE k='me') = ?
    )
    SELECT json_extract(j,'$.id') AS id, json_extract(j,'$.parent_id') AS parent,
           json_extract(j,'$.type') AS kind,
           (json_extract(j,'$.flags') & 131072) AS locked,
           CASE WHEN json_extract(j,'$.type')=4 AND (json_extract(j,'$.flags') & 131072)=0
                THEN json_extract(j,'$.name') END AS category
    FROM docs WHERE json_extract(j,'$.guild_id') = ?
      AND (json_extract(j,'$.type') = 4 OR (json_extract(j,'$.flags') & 131072) <> 0)
      AND json_extract(j,'$.type') IN (0,2,4,5,13,15,16)
    ORDER BY json_extract(j,'$.position'), length(id), id`;

  /** @typedef {{id:string,parent:string|null,kind:number,locked:number,category:string|null}} Row */
  async function read(guild, user) {
    /** @type {Row[]} */
    const rows = await phoenix.stores.sql(sql, guild.padStart(20, "0") + ":*", user, guild);
    const groups = new Map();
    let categories = 0, channels = 0;
    function group(key, title, id = "") {
      groups.set(key, { title, id, items: [] });
    }
    group("", "Uncategorized");
    for (const row of rows) {
      if (row.kind !== 4 || !valid(row.id)) continue;
      if (row.locked) group(row.id, "Hidden category " + ++categories, row.id);
      else group(row.id, clean(row.category) || "Unnamed category");
    }
    for (const row of rows) {
      if (!row.locked || !kinds.has(row.kind) || !valid(row.id)) continue;
      const key = valid(row.parent) ? row.parent : "";
      if (!groups.has(key)) group(key, "Unknown category");
      const items = groups.get(key).items;
      items.push({ label: String(items.length + 1).padStart(2, "0") + "   " + kinds.get(row.kind), id: row.id });
      channels++;
    }
    return { channels, categories, groups: [...groups.values()].filter(g => g.id || g.items.length) };
  }

  let stopped = false, generation = 0, request = 0;
  /** @type {Phoenix.FloatingPanelHandle | undefined} */
  let details;
  /** @type {Phoenix.UserPanelHandle | undefined} */
  let sidebar;
  let selected = "", channel = "", page = 0, nextRead = 0;
  const options = phoenix.settings.define({
    sidebar: { type: "switch", title: "Preview in the sidebar", default: true,
      description: "Show up to three entries at the foot of the channel list.",
      onChange: clearPreview },
    ids: { type: "switch", title: "Include IDs in details", default: false,
      description: "Show the numeric IDs of hidden categories and channels." }
  });

  function clearPreview() {
    channel = selected = "";
    page = nextRead = 0;
    sidebar?.update(null);
  }
  function reset() {
    generation++;
    request++;
    clearPreview();
    details?.close();
    details = undefined;
  }
  phoenix.onAccountSwitch(reset);
  phoenix.onUnload(() => { stopped = true; reset(); sidebar?.(); });

  async function open(guild, user) {
    if (stopped || !valid(guild) || !valid(user) || user !== phoenix.here?.().userId) return;
    const serial = ++request;
    details?.close();
    details = undefined;
    try {
      const data = await read(guild, user);
      if (serial !== request || phoenix.here?.().userId !== user) return;
      const suffix = id => options.ids && id ? "   ·   " + id : "";
      /** @type {Phoenix.PageSection[]} */
      const sections = [{
        type: "notice",
        title: count(data.channels, "channel", "channels") + "   ·   " +
               count(data.categories, "hidden category", "hidden categories"),
        text: data.groups.length
          ? "Numbers show list order within each category. Locked entries have no names or actions."
          : "No locked entries found in this server’s local cache."
      }, { type: "buttons", buttons: [
        { label: "Refresh", onPress: () => open(guild, user) },
        { label: options.ids ? "Hide IDs" : "Show IDs", onPress() {
          options.ids = !options.ids;
          open(guild, user);
        } }
      ] }];
      for (const group of data.groups) {
        sections.push({ type: "text", title: group.title + suffix(group.id),
          text: group.items.map(item => item.label + suffix(item.id)).join("\n") || "No locked channels cached here." });
      }
      details = phoenix.ui.showFloatingPanel({ title: "Hidden channels", width: 402, sections,
        onClose() { if (request === serial) details = undefined; } });
    } catch {
      if (serial === request) phoenix.ui.toast("Couldn’t open this server’s cached channel list.");
    }
  }
  phoenix.ui.addMenuAction?.({
    target: "guild", label: "Show Hidden Channels",
    onPress({ id, currentUserId }) { open(id, currentUserId || phoenix.here?.().userId); }
  });

  function preview(guild, user, data) {
    const lines = data.groups.flatMap(g => g.items.length
      ? g.items.map(item => item.label + "   ·   " + g.title)
      : [g.title]);
    if (!lines.length) { sidebar?.update(null); return; }
    const pages = Math.ceil(lines.length / 3);
    page %= pages;
    function draw() {
      if (stopped || selected !== guild || phoenix.here?.().userId !== user) return;
      /** @type {Phoenix.UserPanelButton[]} */
      const buttons = [{ label: "Details", onPress: () => open(guild, user) }];
      if (pages > 1) {
        buttons.unshift({ label: "Back", onPress: () => { page = (page + pages - 1) % pages; draw(); } });
        buttons.push({ label: "Next", onPress: () => { page = (page + 1) % pages; draw(); } });
      }
      const spec = {
        title: "Hidden channels" + (pages > 1 ? "   ·   " + (page + 1) + "/" + pages : ""),
        subtitle: lines.slice(page * 3, page * 3 + 3).join("\n"), buttons
      };
      if (sidebar) sidebar.update(spec);
      else sidebar = phoenix.ui.addUserPanel(spec);
    }
    draw();
  }

  // The Windows host can return a channel ID with no guild ID.
  async function serverOf(id, user) {
    const rows = await phoenix.stores.sql(`
      SELECT json_extract(CAST(v AS TEXT),'$.guild_id') AS guild FROM channels
      WHERE substr(k,-20) = ? AND json_valid(CAST(v AS TEXT))
        AND json_extract(CAST(v AS TEXT),'$.id') = ?
        AND (SELECT json_extract(CAST(v AS TEXT),'$.id') FROM meta WHERE k='me') = ?
      LIMIT 1`, id.padStart(20, "0"), id, user);
    return String(rows[0]?.guild || "");
  }

  // Stock Sunbird has no server-selection callback. Check selection separately
  // from the slower channel query and discard work if the account changes.
  async function watch() {
    while (!stopped) {
      try {
        const here = options.sidebar ? phoenix.here?.() : null;
        const id = here?.channelId, user = here?.userId;
        if (channel && (id !== channel || !valid(user))) clearPreview();
        if (valid(id) && valid(user) && (id !== channel || Date.now() >= nextRead)) {
          channel = id;
          const token = generation;
          const guild = here.guildId || await serverOf(id, user);
          const data = valid(guild) && token === generation ? await read(guild, user) : null;
          const after = phoenix.here?.();
          if (token === generation && channel === id && id === after?.channelId && user === after.userId) {
            selected = guild;
            nextRead = Date.now() + (data?.groups.length ? 30000 : 12000);
            if (data) preview(guild, user, data);
            else sidebar?.update(null);
          }
        }
      } catch {
        sidebar?.update(null);
        nextRead = Date.now() + 12000;
      }
      if (!stopped) await phoenix.sleep(2000);
    }
  }
  watch();
})();
