// @description Live viewer list for your own screen share. Click the eye beside Mute.
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions gateway

(() => {
  "use strict";
  const title = "Who's watching?";
  const eye = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill-rule="evenodd" d="M1 12Q12 -5 23 12Q12 29 1 12ZM4 12Q12 0 20 12Q12 24 4 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const {streamCreate, streamUpdate, streamDelete, ready} = phoenix.gateway;
  if (!streamCreate || !streamUpdate || !streamDelete || !phoenix.here) {
    throw Error("This build cannot report screen share viewers.");
  }

  /** @typedef {{key:string, owner:string, ids:string[] | null, paused:boolean}} Share */
  /** @type {Share | null} */
  let share = null;
  /** @type {Phoenix.FloatingPanelHandle | null} */
  let panel = null;
  let revision = 0;
  const me = () => phoenix.here?.().userId;
  const button = phoenix.ui.addAccountButton({icon: eye, label: title, onPress: toggle});
  phoenix.commands.register({
    name: "whoswatching",
    description: "Toggle your screen share viewer list",
    execute: toggle
  });

  function toggle() {
    if (panel) return close();
    if (share && share.owner !== me()) clear();
    panel = phoenix.ui.showFloatingPanel({
      title, width: 340, maxHeight: 380, sections: [],
      onClose() { panel = null; revision++; }
    });
    refresh();
  }

  function close() {
    revision++;
    panel?.close();
    panel = null;
  }

  function clear() {
    share = null;
    refresh();
  }

  /** @param {unknown} value */
  function clean(value) {
    if (typeof value !== "string") return "";
    return value.replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, " ").trim().slice(0, 64);
  }

  /** @param {string[]} ids */
  async function resolveNames(ids) {
    const names = new Map();
    // Keys in the users cache are decimal snowflakes padded to 20 digits.
    const result = await phoenix.stores.sql(
      "SELECT k, json_extract(CAST(v AS TEXT), '$.username') AS username, " +
      "json_extract(CAST(v AS TEXT), '$.global_name') AS display FROM users WHERE k IN (" +
      ids.map(() => "?").join(",") + ")",
      ...ids.map(id => id.padStart(20, "0"))
    );
    for (const row of result) {
      const name = clean(row.display);
      const username = clean(row.username);
      if (username || name) names.set(String(row.k).replace(/^0+/, ""),
        name && username && name !== username ? name + "  @" + username : name || "@" + username);
    }
    return ids.map(id => names.get(id) || "User " + id);
  }

  function refresh() {
    const ticket = ++revision;
    const active = share;
    const ids = active?.ids;
    const count = ids ? ids.length + (ids.length === 1 ? " viewer" : " viewers") : "";
    button.update({label: count ? title + " · " + count : title, tint: active ? 0xff45bb87 : null});
    if (!panel) return;
    panel.setHeader(count ? [{type: "badge", text: count}] : null);
    /** @param {string} text */
    function draw(text) {
      if (!panel || ticket !== revision) return;
      panel.update({sections: [
        {type: "text", title: active ? (active.paused ? "Share paused" : "Your screen share") : "Waiting for a share", text},
        {type: "buttons", buttons: [{label: "Refresh names", onPress: refresh}]}
      ]});
    }
    if (!active) return draw("Start sharing your screen. If already live, wait for the next viewer update.");
    if (!ids) return draw("Discord has not reported a viewer list yet.");
    if (!ids.length) return draw("Nobody is watching right now.");
    draw(ids.map(id => "User " + id).join("\n"));
    resolveNames(ids).then(names => {
      if (ticket !== revision) return;
      if (active.owner !== me()) return reset();
      draw(names.join("\n"));
    }).catch(() => {}); // IDs remain visible if the local cache is unavailable.
  }

  function reset() {
    close();
    clear();
  }

  /** @param {unknown} event @param {boolean} fresh */
  function receive(event, fresh) {
    if (!event || typeof event !== "object" || !("stream_key" in event)) return;
    const key = event.stream_key;
    if (typeof key !== "string") return;
    const match = /^(?:guild:[1-9]\d{0,19}|call):[1-9]\d{0,19}:([1-9]\d{0,19})$/.exec(key);
    if (!match || match[1] !== me()) return;
    const prior = !fresh && share?.key === key ? share : null;
    let ids = prior?.ids ?? null;
    if ("viewer_ids" in event) {
      const raw = event.viewer_ids;
      // Never report an unavailable list as an empty one.
      ids = Array.isArray(raw) && raw.length <= 500 &&
        raw.every(id => typeof id === "string" && /^[1-9]\d{0,19}$/.test(id))
        ? [...new Set(raw)].filter(id => id !== match[1]) : null;
    }
    const paused = "paused" in event && typeof event.paused === "boolean" ? event.paused : prior?.paused ?? false;
    share = {key, owner: match[1], ids, paused};
    refresh();
  }

  phoenix.on(streamCreate, e => receive(e, true));
  phoenix.on(streamUpdate, e => receive(e, false));
  phoenix.on(streamDelete, e => {
    if (share && e && typeof e === "object" && "stream_key" in e && e.stream_key === share.key) clear();
  });
  if (ready) phoenix.on(ready, e => { if (share && e.user?.id === share.owner) clear(); });
  phoenix.onAccountSwitch(reset);
  phoenix.onUnload(() => { close(); share = null; });
})();
