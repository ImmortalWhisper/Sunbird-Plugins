// @description Local edit history, deleted text and ghost ping alerts for observed messages.
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions gateway

(() => {
  /**
   * @typedef {{ at: number, text: string, ping: boolean, ghost: boolean }} Version
   * @typedef {{
   *   id: string, channel: string, author: string, name: string,
   *   versions: Version[], edits: number, removed: number, ghost: boolean, silent: boolean, editedAt: number
   * }} Entry
   */
  const options = phoenix.settings.define({
    history: { type: "button", title: "Browse changes", onPress() { openHistory("all"); } },
    ghosts: { type: "button", title: "Review ghost pings", onPress() { openHistory("ghost"); } },
    privacy: {
      type: "notice", title: "In memory on this device",
      description: "Stores text while enabled. Changing capture filters, pausing or switching accounts clears all history."
    },
    capture: { type: "switch", title: "Capture changes", default: true, onChange: reset },
    alerts: { type: "switch", title: "Notify me about ghost pings", default: true },
    labels: {
      type: "switch", title: "Show change counts in chat", default: true,
      onChange() { accessory.update?.(); }
    },
    background: {
      type: "switch", title: "Check direct mentions in other channels",
      description: "Requires the mentioned message in the current account's local cache.",
      default: true, onChange: reset
    },
    skipBots: { type: "switch", title: "Ignore bots and webhooks", default: true, onChange: reset },
    skipSelf: { type: "switch", title: "Ignore my own messages", default: false, onChange: reset },
    exclude: {
      type: "text", title: "Excluded channel and author IDs",
      description: "Separate IDs with commas or spaces.", default: "", onChange: reset
    },
    clear: { type: "button", title: "Clear local history", onPress() {
      reset();
      phoenix.ui.toast("Local history cleared.");
    } }
  });

  /** @type {Map<string, Entry>} */
  const baseline = new Map();
  /** @type {Map<string, Entry>} */
  const changed = new Map();
  /** @type {Map<string, string>} */
  const pending = new Map();
  /** @type {Phoenix.FloatingPanelHandle | undefined} */
  let panel;
  let location = phoenix.here?.();
  let owner = location?.userId;
  let checked = Date.now();
  let epoch = 0;
  let stopped = false;
  let loading = false;
  let view = "all", focus = "", channel = "", search = "", page = 0;

  function reset() {
    epoch++;
    pending.clear();
    baseline.clear();
    changed.clear();
    panel?.close();
    panel = undefined;
    search = focus = channel = "";
    if (!stopped) accessory.update?.();
  }

  /** @param {string} id */
  function find(id) { return changed.get(id) ?? baseline.get(id); }

  /** @param {string} id */
  function key(id) { return id.padStart(20, "0"); }

  /** @param {string} text */
  function clip(text) {
    if (text.length <= 4000) return text;
    return text.slice(0, 3999).replace(/[\ud800-\udbff]$/, "") + "…";
  }

  /** @param {Phoenix.User[]} mentions */
  function mentionsMe(mentions) {
    return !!owner && Array.isArray(mentions) && mentions.some(user => user?.id === owner);
  }

  /** @param {string} id @param {string} cid @param {Pick<Phoenix.User,"id"|"username"|"bot">} author
   * @param {string} text @param {boolean} ping @param {number} type
   * @param {number} flags @param {boolean} webhook */
  function remember(id, cid, author, text, ping, type, flags, webhook) {
    if (!owner || !options.capture || find(id) || !author?.id || typeof text !== "string") return;
    if ((type !== 0 && type !== 19) || (flags & 64)) return;
    if (options.skipBots && (author.bot || webhook)) return;
    if (options.skipSelf && author.id === owner) return;
    const ignored = options.exclude.split(/[\s,]+/);
    if (ignored.includes(cid) || ignored.includes(author.id)) return;
    baseline.set(id, {
      id, channel: cid, author: author.id, name: author.username || author.id,
      versions: [{ at: Date.now(), text: clip(text), ping: ping && !(flags & 4096), ghost: false }],
      edits: 0, removed: 0, ghost: false, silent: !!(flags & 4096), editedAt: 0
    });
    if (baseline.size > 600) baseline.delete(/** @type {string} */ (baseline.keys().next().value));
  }

  // Desktop supplies only the message ID to accessories. Batch exact-key lookups
  // instead of reading the entire cache or doing a scan for each row.
  /** @param {string} id @param {string} [cid] */
  function queue(id, cid = "") {
    if (stopped || !options.capture || find(id) || pending.size >= 300 || !/^\d+$/.test(id)) return;
    if (!pending.has(id) || cid) pending.set(id, cid);
    if (!loading) void loadRows();
  }

  async function loadRows() {
    loading = true;
    try {
      while (!stopped && pending.size) {
        await phoenix.sleep(200);
        if (!pending.size || stopped) break;
        const here = location = phoenix.here?.();
        if (!here?.userId || (owner && owner !== here.userId)) {
          pending.clear();
          break;
        }
        owner = here.userId;
        const version = epoch;
        const keys = [];
        for (const [id, channelId] of pending) {
          pending.delete(id);
          const cid = channelId || here.channelId;
          if (cid && !find(id)) keys.push(key(cid) + ":" + key(id));
          if (keys.length === 75) break;
        }
        if (!keys.length) continue;
        const sql = "SELECT json_extract(body, '$.id') AS id, json_extract(body, '$.channel_id') AS channel," +
          " json_extract(body, '$.author.id') AS author, json_extract(body, '$.author.username') AS name," +
          " json_extract(body, '$.author.bot') AS bot, json_extract(body, '$.content') AS content," +
          " json_extract(body, '$.type') AS kind, json_extract(body, '$.flags') AS flags," +
          " json_extract(body, '$.webhook_id') AS webhook, json_extract(body, '$.mentions') AS mentions" +
          " FROM (SELECT CAST(v AS TEXT) AS body FROM messages WHERE k IN (" + keys.map(() => "?").join(",") + "))" +
          " WHERE (SELECT CAST(json_extract(CAST(v AS TEXT), '$.id') AS TEXT) FROM meta WHERE k = 'me') = ?";
        const rows = await phoenix.stores.sql(sql, ...keys, owner);
        if (version !== epoch || stopped || phoenix.here?.().userId !== owner) continue;
        for (const row of rows) {
          if (typeof row.id !== "string" || typeof row.channel !== "string" ||
              typeof row.author !== "string" || typeof row.content !== "string" || row.kind == null) continue;
          let ping = false;
          try { ping = mentionsMe(JSON.parse(String(row.mentions))); } catch { /* No mention metadata. */ }
          if (row.channel !== here.channelId && (!ping || !options.background)) continue;
          remember(row.id, row.channel, {
            id: row.author, username: String(row.name || row.author), bot: !!row.bot
          }, row.content, ping, Number(row.kind), Number(row.flags), !!row.webhook);
        }
      }
    } catch {
      // A locked or unavailable cache should not disrupt gateway observation.
      pending.clear();
    } finally {
      loading = false;
    }
  }

  /** @param {Entry} entry */
  function record(entry, redraw = true) {
    baseline.delete(entry.id);
    changed.delete(entry.id);
    changed.set(entry.id, entry);
    if (changed.size > 120) {
      const first = /** @type {string} */ (changed.keys().next().value);
      changed.delete(first);
      if (redraw) accessory.update?.(first);
    }
    if (redraw) accessory.update?.(entry.id);
  }

  /** @param {number} count */
  function alertGhosts(count) {
    if (!count || !options.alerts) return;
    phoenix.ui.toast(count === 1 ? "Ghost ping detected. Open local history for details."
      : count + " ghost pings detected. Open local history for details.");
  }

  /** @param {Phoenix.GatewayMessage} msg */
  function edit(msg) {
    const entry = find(msg.id);
    if (!entry || entry.removed || msg.channel_id !== entry.channel ||
        (msg.author?.id && msg.author.id !== entry.author)) return;
    if (msg.edited_timestamp) {
      const at = Date.parse(msg.edited_timestamp);
      if (Number.isFinite(at)) {
        if (at < entry.editedAt) return;
        entry.editedAt = at;
      }
    }
    const previous = entry.versions[entry.versions.length - 1];
    const text = typeof msg.content === "string" ? clip(msg.content) : previous.text;
    const ping = Array.isArray(msg.mentions)
      ? mentionsMe(msg.mentions) && !entry.silent : previous.ping;
    if (text === previous.text && ping === previous.ping) return;
    const ghost = previous.ping && !ping && entry.author !== owner;
    entry.ghost ||= ghost;
    entry.edits++;
    entry.versions.push({ at: Date.now(), text, ping, ghost });
    if (entry.versions.length > 9) entry.versions.splice(1, 1);
    record(entry);
    if (ghost) alertGhosts(1);
    refreshPanel();
  }

  /** @param {string} cid @param {string[]} ids */
  function remove(cid, ids) {
    let ghosts = 0;
    let touched = false;
    for (const id of ids) {
      pending.delete(id);
      const entry = find(id);
      if (!entry || entry.channel !== cid || entry.removed) continue;
      entry.removed = Date.now();
      touched = true;
      if (entry.versions[entry.versions.length - 1].ping && entry.author !== owner) {
        entry.ghost = true;
        ghosts++;
      }
      record(entry, ids.length === 1);
    }
    if (touched && ids.length > 1) accessory.update?.();
    alertGhosts(ghosts);
    if (touched) refreshPanel();
  }

  /** @param {Entry} entry */
  function label(entry) {
    const parts = [];
    if (entry.ghost) parts.push("Ghost ping");
    if (entry.removed) parts.push("Deleted");
    if (entry.edits) parts.push(entry.edits === 1 ? "1 edit" : entry.edits + " edits");
    return parts.join(" · ");
  }

  const accessory = phoenix.ui.addMessageAccessory({
    render({ messageId }) {
      const entry = changed.get(messageId);
      if (!entry) queue(messageId);
      if (!entry || !options.labels) return null;
      return { text: label(entry), color: entry.ghost ? 0xffffab70 : 0xffadadff };
    }
  });

  /** @param {number} at */
  function stamp(at) { return new Date(at).toISOString().slice(0, 19).replace("T", " ") + " UTC"; }

  /** @param {Entry} entry @returns {Phoenix.PageSection[]} */
  function details(entry) {
    /** @type {Phoenix.PageSection[]} */
    const rows = [
      { type: "buttons", buttons: [
        { label: "Back to changes", onPress() { focus = ""; refreshPanel(); } },
        { label: "Forget", danger: true, onPress() {
          changed.delete(entry.id);
          accessory.update?.(entry.id);
          focus = "";
          refreshPanel();
        } }
      ] },
      { type: "text", title: entry.name + " · " + label(entry),
        text: "Author " + entry.author + "\nChannel " + entry.channel + "\nMessage " + entry.id }
    ];
    if (entry.removed) rows.push({ type: "notice", title: "Deleted", text: stamp(entry.removed) });
    for (let i = entry.versions.length - 1; i >= 0; i--) {
      const version = entry.versions[i];
      const n = entry.edits - entry.versions.length + i + 1;
      rows.push({ type: "code", monospace: false, highlight: false,
        title: (i ? "Edit " + n : "First observed") + " · " + stamp(version.at) +
          (version.ghost ? " · Ping removed" : version.ping ? " · Mentioned you" : ""),
        text: version.text || "(No text)" });
      if (i === 1 && n > 1) rows.push({ type: "text", text: "Earlier edits have expired." });
    }
    return rows;
  }

  /** @returns {Phoenix.PageSection[]} */
  function sections() {
    const selected = changed.get(focus);
    if (selected) return details(selected);
    const term = search.trim().toLowerCase();
    const matches = [...changed.values()].reverse().filter(e =>
      view === "ghost" ? e.ghost : view === "deleted" ? e.removed :
      view === "edits" ? e.edits : view === "channel" ? e.channel === channel : true)
      .filter(e => !term || e.name.toLowerCase().includes(term) || e.author.includes(term) ||
        e.channel.includes(term) || e.id.includes(term) ||
        e.versions.some(v => v.text.toLowerCase().includes(term)));
    const pages = Math.max(1, Math.ceil(matches.length / 6));
    page = Math.min(page, pages - 1);
    /** @type {Phoenix.PageSection[]} */
    const rows = [{ type: "select", title: "Show changes", value: view, options: [
      { value: "all", label: "All channels" }, { value: "channel", label: "Channel at opening" },
      { value: "ghost", label: "Ghost pings" }, { value: "edits", label: "Edits" },
      { value: "deleted", label: "Deletions" }
    ], onChange(value) { view = value; page = 0; refreshPanel(); } }];
    rows.push({ type: "field", title: "Search versions, author or ID", value: search,
      onInput(value) { search = value; page = 0; refreshPanel(); } });
    if (!matches.length) rows.push({ type: "text",
      text: options.capture ? "No matching changes observed yet." : "Capture is paused in settings." });
    if (pages > 1) {
      /** @type {Phoenix.PageButton[]} */
      const buttons = [];
      if (page > 0) buttons.push({ label: "Newer", onPress() { page--; refreshPanel(); } });
      if (page + 1 < pages) buttons.push({ label: "Older", onPress() { page++; refreshPanel(); } });
      rows.push({ type: "buttons", title: "Page " + (page + 1) + " of " + pages, buttons });
    }
    for (const entry of matches.slice(page * 6, page * 6 + 6)) {
      const last = entry.versions[entry.versions.length - 1];
      rows.push({ type: "text", title: entry.name + " · " + label(entry),
        text: stamp(entry.removed || last.at) + "\nChannel " + entry.channel });
      rows.push({ type: "buttons", buttons: [
        { label: "View versions", onPress() { focus = entry.id; refreshPanel(); } }
      ] });
    }
    return rows;
  }

  function refreshPanel() {
    if (panel && !panel.update({ sections: sections() })) panel = undefined;
  }

  /** @param {string} filter @param {string} [id] */
  function openHistory(filter, id = "") {
    const here = phoenix.here?.();
    if (!owner || owner !== here?.userId) {
      phoenix.ui.toast("Waiting for the current account's cache. Try again in a moment.");
      return;
    }
    channel = here.channelId || "";
    view = filter;
    focus = id;
    search = "";
    page = 0;
    if (panel) {
      panel.minimize(false);
      refreshPanel();
      if (panel) return;
    }
    panel = phoenix.ui.showFloatingPanel({
      title: "Local history", width: 440, sections: sections(),
      onClose() { panel = undefined; }
    });
  }

  phoenix.ui.addHeaderButton({
    label: "Local history", icon: "res://ic_mana_history", onPress() { openHistory("channel"); }
  });
  phoenix.ui.addMessageAction({
    label: "View local history",
    visible({ messageId }) { return changed.has(messageId); },
    onPress({ messageId }) { openHistory("channel", messageId); }
  });
  phoenix.onAccountSwitch(id => { owner = id; location = undefined; reset(); });
  phoenix.on(phoenix.gateway.ready, () => {
    location = phoenix.here?.();
    const me = location?.userId;
    if (me && me !== owner) { owner = me; reset(); }
  });
  phoenix.on(phoenix.gateway.messageCreate, msg => {
    if (!options.capture || find(msg.id)) return;
    // here() reads desktop metadata synchronously. Bound reads during event bursts.
    if (!location || Date.now() - checked > 1000) {
      location = phoenix.here?.();
      checked = Date.now();
    }
    const here = location;
    if (!here?.userId) return;
    if (!owner) owner = here.userId;
    if (here.userId !== owner) return;
    const ping = mentionsMe(msg.mentions);
    if (msg.channel_id === here.channelId) {
      remember(msg.id, msg.channel_id, msg.author, msg.content, ping, msg.type, msg.flags, !!msg.webhook_id);
    } else if (ping && options.background) queue(msg.id, msg.channel_id);
  });
  phoenix.on(phoenix.gateway.messageUpdate, edit);
  // JS before hooks run before the optional WASM logger retains a deleted row.
  // Return nothing and leave the event object untouched.
  phoenix.hook(phoenix.gateway.messageDelete, { before(msg) { remove(msg.channel_id, [msg.id]); } });
  phoenix.hook(phoenix.gateway.messageDeleteBulk, { before(msg) { remove(msg.channel_id, msg.ids); } });
  phoenix.onUnload(() => { stopped = true; reset(); });
})();
