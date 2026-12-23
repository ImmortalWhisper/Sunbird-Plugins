// @description Duplicates one category with its role and member permissions after review.
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @enabled false
// @permissions discord-read discord-write

(() => {
  "use strict";
  const { ui, discord } = phoenix;
  const ADMIN = 8n,
    MANAGE = 16n,
    VIEW = 1024n;
  const denied =
    "You need Manage Channels in this server and access to manage the source category.";
  const invalid =
    "Could not verify the category or its permissions. Nothing was created.";
  const uncertain =
    "Could not verify creation. Check the server and permissions before trying again.";
  const stale =
    "The category or permissions changed. Start again to review the new settings.";
  class Notice extends Error {}

  /** @param {unknown} value */
  function id(value) {
    if (
      typeof value !== "string" ||
      !/^[1-9]\d{0,19}$/.test(value) ||
      BigInt(value) >= 1n << 64n
    )
      throw new Notice(invalid);
    return value;
  }

  /** @param {unknown} value */
  function bits(value) {
    if (typeof value !== "string" || !/^(0|[1-9]\d{0,39})$/.test(value))
      throw new Notice(invalid);
    return BigInt(value);
  }

  /** @param {Phoenix.Channel} source */
  function copyRules(source) {
    if (!Array.isArray(source.permission_overwrites)) throw new Notice(invalid);
    const seen = new Set();
    return source.permission_overwrites
      .map(({ id: key, type, allow, deny }) => {
        if (
          (type !== 0 && type !== 1) ||
          seen.has(id(key)) ||
          (bits(allow) & bits(deny)) !== 0n
        )
          throw new Notice(invalid);
        seen.add(key);
        return { id: key, type, allow, deny };
      })
      .sort((a, b) => (a.id < b.id ? -1 : 1));
  }

  /** @typedef {{id:string,name:string,owner_id:string,roles:Phoenix.Role[]}} Guild */
  /** @param {Guild} guild @param {string} actor @param {Phoenix.GuildMember | null} member */
  function access(guild, actor, member) {
    if (guild.owner_id === actor) return () => true;
    if (
      member?.user?.id !== actor ||
      member.pending ||
      !Array.isArray(member.roles)
    )
      throw new Notice(denied);
    const roles = new Set([guild.id, ...member.roles]);
    const byId = new Map(
      guild.roles.map((role) => [role.id, role.permissions]),
    );
    let base = 0n;
    for (const role of roles) base |= bits(byId.get(role));
    if (base & ADMIN) return () => true;
    if (
      !(base & MANAGE) ||
      (member.communication_disabled_until &&
        !(Date.parse(member.communication_disabled_until) <= Date.now()))
    )
      throw new Notice(denied);

    /** @param {Phoenix.PermissionOverwrite[]} rules */
    return function canCopy(rules) {
      // Apply @everyone, combined role overwrites, then individual overwrites.
      let flags = base;
      for (const group of [
        rules.filter((r) => r.type === 0 && r.id === guild.id),
        rules.filter(
          (r) => r.type === 0 && r.id !== guild.id && roles.has(r.id),
        ),
        rules.filter((r) => r.type === 1 && r.id === actor),
      ]) {
        let allow = 0n,
          deny = 0n;
        for (const rule of group) {
          deny |= bits(rule.deny);
          allow |= bits(rule.allow);
        }
        flags = (flags & ~deny) | allow;
      }
      return (flags & (MANAGE | VIEW)) === (MANAGE | VIEW);
    };
  }

  /** @param {string} value */
  function label(value) {
    return value.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, " ");
  }

  let generation = 0,
    busy = false;
  /** @type {Phoenix.PageHandle | undefined} */
  let form;
  function reset() {
    generation++;
    form?.close();
    form = undefined;
  }
  phoenix.onAccountSwitch(reset);
  phoenix.onUnload(reset);

  /** @param {() => Promise<void>} action */
  async function run(action) {
    if (busy) return;
    busy = true;
    const token = generation;
    try {
      await action();
    } catch (error) {
      if (generation === token)
        ui.toast(error instanceof Notice ? error.message : invalid);
    } finally {
      busy = false;
    }
  }

  /** @param {Phoenix.MenuContext} context */
  function start(context) {
    if (busy) return;
    reset();
    const token = generation;
    const actor = context.currentUserId;
    function check() {
      if (token !== generation || !actor || phoenix.here?.().userId !== actor)
        throw new Notice(
          "Account changed or unavailable. Reopen the menu to continue.",
        );
      return id(actor);
    }

    /** @template T @param {string} path @returns {Promise<T>} */
    async function read(path) {
      check();
      const response = await discord.get(path);
      check();
      if (response.status === 429)
        throw new Notice("Rate limited. Wait before trying again.");
      if (!response.ok)
        throw new Notice(response.status === 403 ? denied : invalid);
      return response.json();
    }

    /** @param {string} guildId */
    async function authorize(guildId) {
      /** @type {Guild} */
      const guild = await read(`/guilds/${id(guildId)}`);
      if (guild.id !== guildId || !guild.name) throw new Notice(invalid);
      const actorId = check();
      /** @type {Phoenix.GuildMember | null} */
      const member =
        actorId === guild.owner_id
          ? null
          : await read(`/guilds/${guildId}/members/${actorId}`);
      return { guild, canCopy: access(guild, actorId, member) };
    }

    /** @param {string} key */
    async function channel(key) {
      /** @type {Phoenix.Channel} */
      const result = await read(`/channels/${id(key)}`);
      if (result.id !== key) throw new Notice(invalid);
      return result;
    }

    /** @param {Guild} guild @param {Phoenix.Channel} source @param {string} name */
    async function review(guild, source, name) {
      const rules = copyRules(source);
      const roleCount = rules.filter((entry) => entry.type === 0).length;
      check();
      const answer = await ui.choose({
        title: "Create one category?",
        message: [
          `Server · ${label(guild.name)} (${guild.id})`,
          `Source · ${label(String(source.name))} (${source.id})`,
          `New name · ${name}`,
          `Copy permissions for ${roleCount} role(s) and ${rules.length - roleCount} member(s).`,
          "The new category will be empty. Existing channels stay where they are.",
        ].join("\n"),
        options: ["Cancel", "Create category"],
      });
      if (answer !== 1) return;

      const fresh = await authorize(guild.id);
      const current = await channel(source.id);
      if (
        fresh.guild.name !== guild.name ||
        current.guild_id !== guild.id ||
        current.type !== 4 ||
        current.name !== source.name ||
        JSON.stringify(copyRules(current)) !== JSON.stringify(rules)
      )
        throw new Notice(stale);
      if (!fresh.canCopy(rules)) throw new Notice(denied);
      check();
      // Send all overwrites atomically. Never retry a possibly committed POST.
      try {
        const result = await discord.post(`/guilds/${guild.id}/channels`, {
          name,
          type: 4,
          permission_overwrites: rules,
        });
        if (token !== generation) return;
        if (!result.ok) {
          if (result.status === 403)
            return ui.toast(
              "Discord denied creation. Check your server and role permissions.",
            );
          if (result.status === 429)
            return ui.toast("Rate limited. No automatic retry.");
          if (result.status >= 500) return ui.toast(uncertain);
          return ui.toast(
            `Discord declined the category (HTTP ${result.status}).`,
          );
        }
        /** @type {Phoenix.Channel} */
        const created = result.json();
        if (
          id(created.id) === source.id ||
          created.type !== 4 ||
          created.guild_id !== guild.id ||
          JSON.stringify(copyRules(created)) !== JSON.stringify(rules)
        )
          return ui.toast(
            "Discord reported success but the permissions could not be verified. Check the category.",
          );
        ui.toast(
          `Created ${label(created.name || name)} with matching permissions.`,
        );
      } catch {
        if (token === generation) ui.toast(uncertain);
      }
    }

    return run(async () => {
      const clicked =
        context.target === "channel" ? await channel(context.id) : null;
      if (clicked && !clicked.guild_id)
        throw new Notice("Choose a category in a server.");
      const guildId = id(clicked ? clicked.guild_id : context.guildId);
      const { guild, canCopy } = await authorize(guildId);
      /** @type {Phoenix.Channel[]} */
      let categories;
      if (clicked) {
        if (clicked.type !== 4 && !clicked.parent_id)
          throw new Notice("This channel has no category.");
        categories = [
          clicked.type === 4 ? clicked : await channel(id(clicked.parent_id)),
        ];
      } else {
        categories = await read(`/guilds/${guildId}/channels`);
      }
      const sources = categories
        .filter(
          (c) =>
            c.type === 4 &&
            c.guild_id === guildId &&
            c.name &&
            id(c.id) &&
            canCopy(copyRules(c)),
        )
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      if (!sources.length)
        throw new Notice("No categories you can manage were found.");
      let selected = sources[0];
      let input = "";
      let done = false;
      check();
      form = ui.openPage({
        title: "Duplicate Category",
        sections: [
          { type: "text", title: "Server", text: label(guild.name) },
          {
            type: "select",
            title: "Source category",
            value: selected.id,
            options: sources.map((c) => ({
              label: `${label(String(c.name))} · ${c.id}`,
              value: c.id,
            })),
            onChange(key) {
              selected = sources.find((c) => c.id === key) ?? selected;
            },
          },
          {
            type: "field",
            title: "New category name",
            description: "Leave blank to append “ (copy)”.",
            onInput(value) {
              input = value;
            },
          },
          {
            type: "text",
            text: "Copies role and member permissions only. Review the details before creating.",
          },
          {
            type: "buttons",
            buttons: [
              {
                label: "Cancel",
                onPress() {
                  if (token === generation) reset();
                },
              },
              {
                label: "Review",
                primary: true,
                onPress() {
                  if (done || busy || token !== generation) return;
                  const name =
                    input.trim() ||
                    Array.from(String(selected.name)).slice(0, 93).join("") +
                      " (copy)";
                  if (Array.from(name).length > 100 || label(name) !== name)
                    return ui.toast(
                      "Use up to 100 characters, without line breaks or control characters.",
                    );
                  done = true;
                  form?.close();
                  form = undefined;
                  void run(() => review(guild, selected, name));
                },
              },
            ],
          },
        ],
      });
    });
  }

  if (!ui.addMenuAction || !phoenix.here)
    throw new Error("Update Sunbird to enable category duplication.");
  ui.addMenuAction({
    target: "guild",
    label: "Duplicate Category…",
    onPress: start,
  });
  ui.addMenuAction({
    target: "channel",
    label: "Duplicate Category…",
    onPress: start,
  });
})();
