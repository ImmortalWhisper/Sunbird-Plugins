// @description View mutual servers, join dates and ranked roles in a native Discord dialog.
// @version 2.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions discord-read gateway

(() => {
  type Role = { id: string; name: string; position: number; color?: number };
  type Member = { user?: { id: string }; nick?: string | null; joined_at?: string; roles?: string[] };
  type Server = {
    id: string;
    name: string;
    nick: string;
    roles: Map<string, Role>;
    assigned?: string[];
    joined?: string;
    status?: string;
  };
  type Cached = {
    server: string;
    name: string;
    joined: string | number | null;
    assigned: string | null;
    roles: string;
  };
  type Profile = {
    user?: { id: string; username: string };
    mutual_guilds?: { id: string; nick?: string }[];
  };

  const valid = (id: unknown): id is string => typeof id === "string" && /^[1-9]\d{0,19}$/.test(id);
  const key = (id: string) => id.padStart(20, "0");
  const label = (s: unknown) => typeof s === "string" ? s.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, " ").trim() : "";
  function date(input?: string | number | null) {
    if (!input) return undefined;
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
          'name', r.value ->> '$.name', 'position', r.value ->> '$.position',
          'color', coalesce(nullif(r.value ->> '$.colors.primary_color',0), r.value ->> '$.color')))
        FROM json_each(CAST(g.v AS TEXT), '$.roles') r) AS roles
    FROM guilds g LEFT JOIN members m ON m.k = g.k || ':' || ?
    WHERE g.k IN (SELECT value FROM json_each(?))
      AND (SELECT CAST(json_extract(CAST(v AS TEXT), '$.id') AS TEXT) FROM meta WHERE k='me') = ?`;

  function roleMap(roles: Role[]) {
    const result = new Map<string, Role>();
    for (const role of roles) {
      if (valid(role?.id) && label(role.name)) result.set(role.id, role);
    }
    return result;
  }

  function roleNames(server: Server) {
    if (!server.assigned) return "Roles unavailable";
    const assigned = [...new Set(server.assigned)].filter(id => id !== server.id);
    if (!assigned.length) return "No additional roles";
    const rank = (id: string) => server.roles.get(id)?.position ?? -1;
    assigned.sort((a, b) => rank(b) - rank(a) || a.length - b.length || (a < b ? -1 : 1));
    return assigned.map(id => {
      const role = server.roles.get(id);
      return role ? "@" + label(role.name) : "Role " + id;
    }).join("  ·  ");
  }

  function problem(status: number) {
    if (status === 429) return "Rate limited. Try again later.";
    if (status === 403 || status === 404) return "Discord did not share these details.";
    return "Could not load details. Try again later.";
  }

  // Desktop builds before the profile card API can still open a native page.
  type Target = { userId: string; guildId: string };
  type Card = Target & { joined: string; role: string; color?: number };
  type Line = { text: string; style?: "label" | "heading" | "muted"; dot?: number };
  type Panes = { type: "panes"; items: {label:string; selected:boolean; onPress():void}[]; lines: Line[] };
  type Page = { title: string; sections: (Phoenix.PageSection | Panes)[] };
  type Handle = { close():void; replaceSections?(page:Page):boolean };
  const ui = phoenix.ui as unknown as {
    setProfileCardLayout?(options: {inlineDates?:boolean}): boolean;
    setMutualServerCardLayout?(options: {mutualServers?:boolean}): boolean;
    mutualServerCardTargets?(): Target[];
    setMutualServerCards?(details: Card[]):boolean;
    openPage(page:Page):Handle;
  };
  function assignedRoles(s: Server) {
    const rank = (id: string) => s.roles.get(id)?.position ?? -1;
    return [...new Set(s.assigned || [])].filter(id => id !== s.id)
      .sort((a,b) => rank(b) - rank(a) || a.length - b.length || a.localeCompare(b))
      .map(id => s.roles.get(id) || {id, name: "Unknown role", position: -1, color: undefined});
  }
  function loadRow(s: Server, row: Cached) {
    s.name = label(row.name);
    s.joined = date(row.joined);
    s.roles = roleMap(JSON.parse(row.roles));
    if (row.assigned) s.assigned = JSON.parse(row.assigned).filter(valid);
  }
  function roleColor(role: Role) {
    return role.color && Number.isInteger(role.color) && role.color > 0 && role.color <= 0xffffff
      ? role.color : undefined;
  }
  function shortDate(day: string) {
    const [year,month,d] = day.split("-");
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    return months[Number(month)-1] + " " + Number(d) + ", " + year;
  }
  let stopped = false, generation = 0, last = "", expires = 0;
  const native = typeof ui.setProfileCardLayout === "function";
  const inline = !!(ui.mutualServerCardTargets && ui.setMutualServerCards &&
    ui.setMutualServerCardLayout?.({mutualServers: true}));

  async function syncCards() {
    const ticket = generation;
    const me = phoenix.here?.().userId;
    const targets = ui.mutualServerCardTargets?.() || [];
    const groups = new Map<string, Set<string>>();
    if (valid(me)) for (const {userId, guildId} of targets) {
      if (!valid(userId) || !valid(guildId) || userId === me) continue;
      const guilds = groups.get(userId) || new Set<string>();
      guilds.add(key(guildId));
      groups.set(userId, guilds);
    }
    const signature = JSON.stringify([me, targets]);
    if (last === signature && Date.now() < expires) return;
    const current = () => !stopped && generation === ticket && phoenix.here?.().userId === me;
    const cards: Card[] = [];
    for (const [userId, guilds] of groups) {
      if (!current() || !valid(me)) return;
      const rows = await phoenix.stores.sql<Cached>(lookup, key(userId), JSON.stringify([...guilds]), me);
      if (!current()) return;
      for (const row of rows) {
        if (!guilds.has(row.server)) continue;
        const guildId = row.server.replace(/^0+/, "");
        const s: Server = {id:guildId, name:"", nick:"", roles:new Map()};
        loadRow(s, row);
        const roles = assignedRoles(s);
        if (!s.joined && !roles.length) continue;
        const top = roles[0];
        const chars = top ? Array.from(label(top.name)) : [];
        const role = (chars.length > 17 ? chars.slice(0,16).join("") + "…" : chars.join("")) +
          (roles.length > 1 ? "  +" + (roles.length - 1) : "");
        cards.push({userId, guildId, joined:s.joined ? "Joined " + shortDate(s.joined) : "",
          role, ...(top && roleColor(top) ? { color: roleColor(top) } : {})});
      }
    }
    if (!current()) return;
    ui.setMutualServerCards?.(cards);
    last = signature;
    expires = Date.now() + 15000;
  }
  if (inline) void (async () => {
    while (!stopped) {
      try { await syncCards(); }
      catch { if (!stopped) { last = ""; ui.setMutualServerCards?.([]); } }
      if (!stopped) await phoenix.sleep(750);
    }
  })();

  let active: {handle?:Handle} | undefined;
  function dismiss() {
    const old = active;
    active = undefined;
    old?.handle?.close();
  }
  function clear() {
    ++generation;
    last = "";
    dismiss();
    if (inline) ui.setMutualServerCards?.([]);
  }

  async function open(user: string, account: string | null) {
    if (!valid(user) || user === account) return;
    dismiss();
    const panel: {handle?:Handle} = {};
    active = panel;
    const servers = new Map<string, Server>();
    let selected = "", filter = "", username = "", busy = false;
    function display(view: Page) {
      if (active !== panel) return;
      if (panel.handle?.replaceSections) {
        if (!panel.handle.replaceSections(view)) active = undefined;
      } else {
        panel.handle = ui.openPage(view);
      }
    }
    if (native) display({title:"Mutual Servers",sections:[{type:"text", text:"Loading servers…"}]});
    function draw() {
      if (active !== panel) return;
      const term = filter.trim().toLowerCase();
      const entries = [...servers.values()];
      const shown = entries.filter(s => !term ||
        [s.name,s.id,s.nick,roleNames(s)].some(value => value.toLowerCase().includes(term)));
      const sections: Page["sections"] = [];
      const title = (username ? username + "  ·  " : "") + servers.size +
        (servers.size === 1 ? " mutual server" : " mutual servers");
      if (native && entries.length > 1) sections.push({
        type:"field", title:"Search servers, nicknames and roles", value:filter,
        onInput(value: string) { filter = value; draw(); }
      });
      const s = shown.find(g => g.id === selected) || shown[0];
      if (!s) {
        sections.push({type:"text", text: entries.length ? "No matches." : "Discord returned no mutual servers."});
        display({title,sections});
        return;
      }
      selected = s.id;
      const name = (g: Server) => g.name || "Server " + g.id;
      const roles = assignedRoles(s);
      const joined = s.joined ? shortDate(s.joined) : "Join date unavailable";
      const lines: Line[] = [{text:name(s),style:"heading"}];
      if (s.nick) lines.push({text:s.nick,style:"muted"});
      lines.push({text:"Member Since",style:"label"}, {text:joined}, {text:"Roles",style:"label"});
      for (const role of roles) lines.push({text:label(role.name),dot:roleColor(role) || 0x99aab5});
      if (!roles.length) lines.push({text:roleNames(s),style:"muted"});
      if (s.status) lines.push({text:s.status,style:"muted"});
      if (native) {
        sections.push({type:"panes",items:shown.map(g => ({
          label:name(g),selected:g === s,onPress() { selected = g.id; draw(); }
        })),lines});
      } else {
        if (entries.length > 1) sections.push({type:"select", title:"Server", value:selected,
          options:entries.map(g=>({label:name(g),value:g.id})),
          onChange(id: string) { selected = id; draw(); }});
        sections.push({type:"notice",title:name(s),text:[s.nick, "Member Since", joined].filter(Boolean).join("\n")},
          {type:"text",title:"Roles",text:roleNames(s)});
        if (s.status) sections.push({type:"text",text:s.status});
      }
      if (!busy) sections.push({type:"buttons",align:"right",buttons:[{
        label:s.joined && s.assigned ? "Refresh member" : "Load member details",
        onPress() { void refresh(s); }
      }]});
      display({title,sections});
    }


    async function refresh(s: Server) {
      if (busy || active !== panel) return;
      busy = true;
      s.status = "Loading…";
      draw();
      try {
        const res = await phoenix.discord.get(`/guilds/${s.id}/members/${user}`);
        if (active !== panel) return;
        if (!res.ok) { s.status = problem(res.status); return; }
        const member = res.json<Member>();
        if (!member || (member.user && member.user.id !== user) || !Array.isArray(member.roles)) {
          s.status = "Member details unavailable.";
          return;
        }
        s.assigned = member.roles.filter(valid);
        if (member.nick !== undefined) s.nick = label(member.nick);
        s.joined = date(member.joined_at);
        s.status = "Updated from Discord";
        if (!s.name || s.assigned.some(id => !s.roles.has(id))) {
          const guild = await phoenix.discord.get(`/guilds/${s.id}`);
          if (active !== panel) return;
          if (!guild.ok) { s.status = problem(guild.status); return; }
          const info = guild.json<{ id: string; name: string; roles?: Role[] }>();
          if (info.id === s.id) {
            s.name = label(info.name) || s.name;
            if (Array.isArray(info.roles)) s.roles = roleMap(info.roles);
          }
        }
      } catch { s.status = problem(0); }
      finally { busy = false; draw(); }
    }

    function unavailable(text: string) {
      if (active === panel) display({ title: "Mutual Servers", sections: [
        { type: "notice", title: "Mutual servers unavailable", text }
      ] });
    }
    try {
      const response = await phoenix.discord.get(`/users/${user}/profile?with_mutual_guilds=true&with_mutual_friends=false`);
      if (active !== panel) return;
      if (!response.ok) return unavailable(problem(response.status));
      const profile = response.json<Profile>();
      if ((profile.user && profile.user.id !== user) || !Array.isArray(profile.mutual_guilds)) {
        return unavailable("Discord did not return a mutual server list.");
      }
      username = label(profile.user?.username) || user;
      for (const g of profile.mutual_guilds) {
        if (valid(g?.id)) servers.set(key(g.id), { id: g.id, name: "", nick: label(g.nick), roles: new Map() });
      }
    } catch { return unavailable(problem(0)); }

    if (servers.size && valid(account)) {
      try {
        const rows = await phoenix.stores.sql<Cached>(lookup, key(user), JSON.stringify([...servers.keys()]), account);
        if (active !== panel) return;
        for (const row of rows) {
          const s = servers.get(row.server);
          if (!s) continue;
          loadRow(s, row);
        }
      } catch { /* A missing cache leaves each shared server loadable by ID. */ }
    }
    draw();
  }

  phoenix.onAccountSwitch(() => {
    clear();
    if (inline) ui.setMutualServerCardLayout?.({mutualServers:true});
  });
  phoenix.onUnload(() => {
    stopped = true;
    clear();
    if (inline) ui.setMutualServerCardLayout?.({});
  });
  const action = "Mutual servers & roles";
  if (phoenix.ui.addMenuAction) {
    try {
      phoenix.ui.addMenuAction({
        target: "user", label: action,
        visible: ctx => valid(ctx.id) && ctx.currentUserId !== ctx.id,
        onPress(ctx) { if (ctx.currentUserId !== ctx.id) void open(ctx.id, ctx.currentUserId); }
      });
      return;
    } catch { /* Some desktop builds hook only a subset of the context menus. */ }
  }
  phoenix.ui.addMessageAction({
    label: action,
    visible(ctx) {
      const id = ctx.message?.author?.id;
      return valid(id) && id !== ctx.currentUserId;
    },
    onPress(ctx) {
      const id = ctx.message?.author?.id;
      if (valid(id) && id !== ctx.currentUserId) void open(id, ctx.currentUserId);
    }
  });
})();
