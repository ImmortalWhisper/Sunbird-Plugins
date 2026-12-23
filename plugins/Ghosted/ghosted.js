// @description Mark unanswered one-to-one DMs with a small ghost.
// @version 1.0.0
// @author ImmortalWhisper
// @permissions gateway
// @platform windows-x86_64

(() => {
  const settings = phoenix.settings.define({
    direction: {
      type: "select", title: "Who is waiting?", default: "incoming",
      options: [
        { value: "incoming", label: "They are waiting for me" },
        { value: "outgoing", label: "I am waiting for them" },
        { value: "both", label: "Either person" }
      ],
      onChange: redraw
    },
    hours: {
      type: "number", title: "Hours before the ghost appears",
      min: 0, max: 720, step: 1, default: 0, onChange: redraw
    },
    ignored: {
      type: "text", title: "Ignore these user IDs",
      description: "Separate IDs with commas or spaces.", default: "", onChange: redraw
    },
    refresh: { type: "button", title: "Refresh now", onPress() { void refresh(true); } },
    key: {
      type: "notice", title: "Purple means your turn. Gold means their turn.",
      description: "Sunbird shares badges across DMs, member lists and profiles. Only you see them."
    }
  });

  // Prefer the newest advertised message. An older cached author can give the wrong answer.
  const query = `
    WITH direct AS (
      SELECT CAST(c.v AS TEXT) AS channel,
             printf('%020d', json_extract(CAST(c.v AS TEXT), '$.id')) AS cid
      FROM channels c WHERE json_extract(CAST(c.v AS TEXT), '$.type') = 1
    ), latest AS (
      SELECT channel, cid,
             max(printf('%020d', json_extract(channel, '$.last_message_id')),
                 printf('%020d', json_extract(CAST(r.v AS TEXT), '$.last_message_id'))) AS mid
      FROM direct LEFT JOIN read_states r ON r.k = cid
    )
    SELECT json_extract(channel, '$.recipient_ids') AS ids,
           json_extract(channel, '$.recipients') AS recipients,
           CAST(json_extract(CAST(m.v AS TEXT), '$.author.id') AS TEXT) AS author,
           ((CAST(mid AS INTEGER) >> 22) + 1420070400000) AS sent
    FROM latest JOIN messages m ON m.k = cid || ':' || mid
    WHERE json_extract(CAST(m.v AS TEXT), '$.type') IN (0, 19)
      AND coalesce(json_extract(CAST(m.v AS TEXT), '$.author.bot'), 0) = 0
      AND (SELECT CAST(json_extract(CAST(v AS TEXT), '$.id') AS TEXT) FROM meta WHERE k = 'me') = ?
  `;

  const ghost = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill-rule="evenodd" d="M3 11a9 9 0 0 1 18 0v10a1 1 0 0 1-1.7.7L17 19.4l-2 2-3-3-3 3-2-2-2.3 2.3A1 1 0 0 1 3 21ZM7 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0"/></svg>';
  /** @type {Map<string, {incoming: boolean, sent: number}>} */
  let conversations = new Map();
  let stopped = false;
  let generation = 0;
  let scheduled = false;
  if (!phoenix.ui.addMemberDecoration) throw new Error("Sunbird member decorations are required.");
  const badge = phoenix.ui.addMemberDecoration({
    render({ userId }) {
      const dm = conversations.get(userId);
      if (!dm || Date.now() - dm.sent < settings.hours * 3600000) return null;
      if (settings.ignored.split(/[\s,]+/).includes(userId)) return null;
      if (settings.direction !== "both" && dm.incoming !== (settings.direction === "incoming")) return null;
      const color = dm.incoming ? 0xffb69cff : 0xffffc665;
      return { text: "👻", color, icons: [{ svg: ghost, color }] };
    }
  });

  function redraw() {
    badge.update?.();
  }

  function clear() {
    generation++;
    conversations.clear();
    redraw();
  }

  /** @param {unknown} input @param {string} me @returns {string | undefined} */
  function peer(input, me) {
    if (typeof input !== "string") return;
    try {
      const users = JSON.parse(input);
      if (Array.isArray(users)) return users.map(u => u?.id ?? u)
        .find(id => typeof id === "string" && /^\d+$/.test(id) && id !== me);
    } catch { /* Try the alternative recipient field. */ }
  }

  async function refresh(manual = false) {
    if (stopped) return;
    const mine = ++generation;
    const me = phoenix.here?.().userId;
    if (!me) return clear();
    try {
      const rows = await phoenix.stores.sql(query, me);
      if (stopped || mine !== generation || phoenix.here?.().userId !== me) return;
      const next = new Map();
      for (const row of rows) {
        /** @type {string | undefined} */
        const user = peer(row.ids, me) ?? peer(row.recipients, me);
        if (!user || (row.author !== user && row.author !== me)) continue;
        const sent = Number(row.sent);
        if (Number.isFinite(sent)) next.set(user, { incoming: row.author === user, sent });
      }
      conversations = next;
      // A previously hidden badge may have crossed the time threshold.
      redraw();
      if (manual) phoenix.ui.toast(`Ghosted checked ${next.size} cached conversations.`);
    } catch {
      if (!stopped && mine === generation) {
        clear();
        if (manual) phoenix.ui.toast("Ghosted could not read the local cache. Try again later.");
      }
    }
  }

  function schedule() {
    if (scheduled || stopped) return;
    scheduled = true;
    phoenix.sleep(750).then(() => {
      scheduled = false;
      void refresh();
    });
  }
  phoenix.onAccountSwitch(() => { clear(); schedule(); });
  phoenix.on(phoenix.gateway.ready, schedule);
  phoenix.on(phoenix.gateway.messageCreate, m => { if (!m.guild_id) schedule(); });
  phoenix.on(phoenix.gateway.messageDelete, m => { if (!m.guild_id) schedule(); });
  phoenix.onUnload(() => { stopped = true; conversations.clear(); });

  void (async () => {
    while (!stopped) {
      await refresh();
      if (!stopped) await phoenix.sleep(45000);
    }
  })();
})();
