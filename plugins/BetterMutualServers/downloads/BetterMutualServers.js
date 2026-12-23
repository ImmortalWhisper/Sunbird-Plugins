// @description See a user's roles and join dates in your mutual servers from their context menu.
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions discord-read gateway
(() => {
    const valid = (id) => typeof id === "string" && /^[1-9]\d{0,19}$/.test(id);
    const key = (id) => id.padStart(20, "0");
    const label = (s) => typeof s === "string" ? s.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, " ").trim() : "";
    function date(input) {
        if (!input)
            return undefined;
        const value = new Date(typeof input === "string" ? input.replace(/(\.\d{3})\d+/, "$1") : input);
        return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : undefined;
    }
    // Keep snowflakes in text form even when the cache stores numeric role IDs.
    // Phoenix stores the guild's role definitions as either an array or an object.
    const lookup = `
    SELECT g.k AS server, json_extract(CAST(g.v AS TEXT), '$.properties.name') AS name,
      coalesce(json_extract(CAST(m.v AS TEXT), '$.joined_at_ms'),
               json_extract(CAST(m.v AS TEXT), '$.joined_at')) AS joined,
      CASE WHEN json_type(CAST(m.v AS TEXT), '$.roles') = 'array' THEN
        (SELECT json_group_array(CAST(value AS TEXT))
         FROM json_each(CAST(m.v AS TEXT), '$.roles')) END AS assigned,
      (SELECT json_group_array(json_object(
          'id', coalesce(CAST(r.value ->> '$.id' AS TEXT), CAST(r.key AS TEXT)),
          'name', r.value ->> '$.name', 'position', r.value ->> '$.position'))
        FROM json_each(CAST(g.v AS TEXT), '$.roles') r) AS roles
    FROM guilds g LEFT JOIN members m ON m.k = g.k || ':' || ?
    WHERE g.k IN (SELECT value FROM json_each(?))
      AND (SELECT CAST(json_extract(CAST(v AS TEXT), '$.id') AS TEXT) FROM meta WHERE k='me') = ?`;
    function roleMap(roles) {
        const result = new Map();
        for (const role of roles) {
            if (valid(role?.id) && label(role.name))
                result.set(role.id, role);
        }
        return result;
    }
    function roleNames(server) {
        if (!server.assigned)
            return "Roles unavailable";
        const assigned = [...new Set(server.assigned)].filter(id => id !== server.id);
        if (!assigned.length)
            return "No additional roles";
        const rank = (id) => server.roles.get(id)?.position ?? -1;
        assigned.sort((a, b) => rank(b) - rank(a) || a.length - b.length || (a < b ? -1 : 1));
        return assigned.map(id => {
            const role = server.roles.get(id);
            return role ? "@" + label(role.name) : "Role " + id;
        }).join("  ·  ");
    }
    function problem(status) {
        if (status === 429)
            return "Rate limited. Try again later.";
        if (status === 403 || status === 404)
            return "Discord did not share these details.";
        return "Could not load details. Try again later.";
    }
    let active;
    function dismiss() {
        const panel = active;
        active = undefined;
        panel?.close();
    }
    async function open(user, account) {
        if (!valid(user))
            return;
        dismiss();
        const panel = phoenix.ui.showFloatingPanel({
            title: "Mutual servers", width: 450, maxHeight: 580,
            sections: [{ type: "text", text: "Loading shared servers…" }],
            onClose() { if (active === panel)
                active = undefined; }
        });
        active = panel;
        const servers = new Map();
        const pageSize = 5;
        let page = 0;
        let filter = "";
        let username = user;
        let busy = false;
        function draw() {
            if (active !== panel)
                return;
            const term = filter.toLowerCase().trim();
            const entries = [...servers.values()];
            const shown = !term ? entries : entries.filter(s => [s.name, s.id, s.nick, roleNames(s)].some(field => field.toLowerCase().includes(term)));
            const sections = [];
            if (servers.size)
                sections.push({
                    type: "field", title: "Find a server, nickname or role", value: filter,
                    onInput(text) { filter = text; page = 0; draw(); }
                });
            if (!shown.length)
                sections.push({
                    type: "text", text: servers.size ? "No matches." : "Discord returned no mutual servers."
                });
            const last = Math.max(0, Math.ceil(shown.length / pageSize) - 1);
            page = Math.min(page, last);
            if (last) {
                const buttons = [];
                if (page)
                    buttons.push({ label: "Previous", onPress() { --page; draw(); } });
                if (page < last)
                    buttons.push({ label: "Next", onPress() { ++page; draw(); } });
                sections.push({ type: "buttons", title: `Page ${page + 1} of ${last + 1}`, buttons });
            }
            for (const s of shown.slice(page * pageSize, (page + 1) * pageSize)) {
                const joined = s.joined ? "Joined " + s.joined + " UTC" : "Join date unavailable";
                const summary = [s.nick, joined].filter(Boolean).join("  ·  ");
                sections.push({
                    type: "text", title: s.name || "Server " + s.id,
                    text: [summary, roleNames(s), s.status].filter(Boolean).join("\n")
                });
                if (!busy)
                    sections.push({ type: "buttons", buttons: [{
                                label: s.joined && s.assigned ? "Refresh member" : "Load member details",
                                onPress() { void refresh(s); }
                            }] });
            }
            panel.update({ title: `${username} · ${servers.size} mutual server${servers.size === 1 ? "" : "s"}`, sections });
        }
        async function refresh(s) {
            if (busy || active !== panel)
                return;
            busy = true;
            s.status = "Loading…";
            draw();
            try {
                const res = await phoenix.discord.get(`/guilds/${s.id}/members/${user}`);
                if (active !== panel)
                    return;
                if (!res.ok) {
                    s.status = problem(res.status);
                    return;
                }
                const member = res.json();
                if (!member || (member.user && member.user.id !== user) || !Array.isArray(member.roles)) {
                    s.status = "Member details unavailable.";
                    return;
                }
                s.assigned = member.roles.filter(valid);
                if (member.nick !== undefined)
                    s.nick = label(member.nick);
                s.joined = date(member.joined_at);
                s.status = "Updated from Discord";
                if (!s.name || s.assigned.some(id => !s.roles.has(id))) {
                    const guild = await phoenix.discord.get(`/guilds/${s.id}`);
                    if (active !== panel)
                        return;
                    if (!guild.ok) {
                        s.status = problem(guild.status);
                        return;
                    }
                    const info = guild.json();
                    if (info.id === s.id) {
                        s.name = label(info.name) || s.name;
                        if (Array.isArray(info.roles))
                            s.roles = roleMap(info.roles);
                    }
                }
            }
            catch {
                s.status = problem(0);
            }
            finally {
                busy = false;
                draw();
            }
        }
        function unavailable(text) {
            if (active === panel)
                panel.update({ sections: [
                        { type: "notice", title: "Mutual servers unavailable", text }
                    ] });
        }
        try {
            const response = await phoenix.discord.get(`/users/${user}/profile?with_mutual_guilds=true&with_mutual_friends=false`);
            if (active !== panel)
                return;
            if (!response.ok)
                return unavailable(problem(response.status));
            const profile = response.json();
            if ((profile.user && profile.user.id !== user) || !Array.isArray(profile.mutual_guilds)) {
                return unavailable("Discord did not return a mutual server list.");
            }
            username = label(profile.user?.username) || user;
            for (const g of profile.mutual_guilds) {
                if (valid(g?.id))
                    servers.set(key(g.id), { id: g.id, name: "", nick: label(g.nick), roles: new Map() });
            }
        }
        catch {
            return unavailable(problem(0));
        }
        if (servers.size && valid(account)) {
            try {
                const rows = await phoenix.stores.sql(lookup, key(user), JSON.stringify([...servers.keys()]), account);
                if (active !== panel)
                    return;
                for (const row of rows) {
                    const s = servers.get(row.server);
                    if (!s)
                        continue;
                    s.name = label(row.name);
                    s.joined = date(row.joined);
                    s.roles = roleMap(JSON.parse(row.roles));
                    if (row.assigned)
                        s.assigned = JSON.parse(row.assigned).filter(valid);
                    if (s.assigned || s.joined)
                        s.status = "From local cache";
                }
            }
            catch { /* A missing cache leaves each shared server loadable by ID. */ }
        }
        draw();
    }
    phoenix.onAccountSwitch(dismiss);
    phoenix.onUnload(dismiss);
    const action = "Mutual servers & roles";
    if (phoenix.ui.addMenuAction) {
        try {
            phoenix.ui.addMenuAction({
                target: "user", label: action,
                visible: ctx => valid(ctx.id) && ctx.currentUserId !== ctx.id,
                onPress(ctx) { if (ctx.currentUserId !== ctx.id)
                    void open(ctx.id, ctx.currentUserId); }
            });
            return;
        }
        catch { /* Some desktop builds hook only a subset of the context menus. */ }
    }
    phoenix.ui.addMessageAction({
        label: action,
        visible(ctx) {
            const id = ctx.message?.author?.id;
            return valid(id) && id !== ctx.currentUserId;
        },
        onPress(ctx) {
            const id = ctx.message?.author?.id;
            if (valid(id) && id !== ctx.currentUserId)
                void open(id, ctx.currentUserId);
        }
    });
})();
