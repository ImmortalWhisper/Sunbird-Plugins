import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const script = new vm.Script(
  readFileSync(new URL("./DuplicateCategory.js", import.meta.url), "utf8"),
);
const actor = "123456789012345678";
const gid = "888888888888888888";
const cid = "900000000000000001";
const role = "777777777777777777";
const big = "1152921504606846976";
const rule = (id, type, allow, deny) => ({ id, type, allow, deny });
const rules = [
  rule(actor, 1, big, "0"),
  rule(gid, 0, "0", "1024"),
  rule(role, 0, "1024", "0"),
];
const reply = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => structuredClone(body),
});

function harness() {
  const hooks = {};
  const actions = {};
  const state = {
    actor,
    reads: [],
    writes: [],
    toasts: [],
    choice: 1,
    pages: 0,
    guild: {
      id: gid,
      name: "Studio",
      owner_id: "42",
      roles: [
        { id: gid, permissions: "1024" },
        { id: role, permissions: "16" },
      ],
    },
    member: { user: { id: actor }, roles: [role] },
    category: {
      id: cid,
      type: 4,
      name: "Team",
      guild_id: gid,
      permission_overwrites: structuredClone(rules),
      extra: "ignore",
    },
    child: { id: "55", type: 0, parent_id: cid, guild_id: gid },
    async launch(target = "channel", key = target === "guild" ? gid : cid) {
      await actions[target].onPress({
        id: key,
        currentUserId: actor,
        target,
        [target + "Id"]: key,
      });
    },
    section(type) {
      return this.page.sections.find((section) => section.type === type);
    },
    press(which = 1) {
      this.section("buttons").buttons[which].onPress();
    },
    async review() {
      this.press();
      await new Promise((resolve) => setImmediate(resolve));
    },
    switch() {
      hooks.switch();
    },
    unload() {
      hooks.unload();
    },
  };
  const phoenix = {
    here: () => ({ userId: state.actor, guildId: null }),
    onAccountSwitch: (fn) => (hooks.switch = fn),
    onUnload: (fn) => (hooks.unload = fn),
    discord: {
      async get(path) {
        state.reads.push(path);
        if (state.failRead) return reply({}, state.failRead);
        if (path === "/guilds/" + gid) return reply(state.guild);
        if (path === "/guilds/" + gid + "/members/" + actor)
          return reply(state.member);
        if (path === "/guilds/" + gid + "/channels")
          return reply([state.child, state.category, ...(state.more || [])]);
        if (path === "/channels/" + cid) return reply(state.category);
        if (path === "/channels/55") return reply(state.child);
        if (path === "/channels/88") return reply(state.more[0]);
        throw Error("Unexpected request");
      },
      async post(path, payload) {
        state.writes.push({ path, payload: structuredClone(payload) });
        if (state.send) return state.send();
        return reply(
          {
            ...payload,
            id: "99",
            guild_id: gid,
            permission_overwrites: payload.permission_overwrites
              .slice()
              .reverse(),
          },
          201,
        );
      },
    },
    ui: {
      addMenuAction(action) {
        actions[action.target] = action;
      },
      toast(text) {
        state.toasts.push(text);
      },
      openPage(page) {
        state.page = page;
        state.pages++;
        return { close: () => (state.closed = true) };
      },
      async choose(options) {
        state.confirmation = options;
        state.atConfirmation?.();
        return state.choice;
      },
    },
  };
  script.runInNewContext({ phoenix });
  return state;
}

test("no automatic reads or writes, review and confirmation precede the only POST", async () => {
  const s = harness();
  assert.deepEqual(s.reads, []);
  await s.launch();
  assert.equal(s.writes.length, 0);
  s.section("field").onInput("  New Team  ");
  s.atConfirmation = () => {
    s.writeCountBeforeConfirm = s.writes.length;
  };
  await s.review();
  assert.equal(s.writeCountBeforeConfirm, 0);
  assert.match(s.confirmation.message, /New Team/);
  assert.match(s.confirmation.message, /2 role\(s\) and 1 member/);
  assert.deepEqual(s.writes, [
    {
      path: "/guilds/" + gid + "/channels",
      payload: {
        type: 4,
        name: "New Team",
        permission_overwrites: [rules[0], rules[2], rules[1]],
      },
    },
  ]);
  assert.match(s.toasts.at(-1), /matching permissions/);
});

test("server selector includes manageable categories only and handles an empty overwrite list", async () => {
  const s = harness();
  s.more = [
    { ...s.category, id: "88", name: "Public", permission_overwrites: [] },
    {
      ...s.category,
      id: "89",
      name: "Hidden",
      permission_overwrites: [rule(actor, 1, "0", "1024")],
    },
  ];
  await s.launch("guild");
  assert.equal(s.section("select").options.length, 2);
  s.section("select").onChange("88");
  await s.review();
  assert.deepEqual(s.writes[0].payload, {
    type: 4,
    name: "Public (copy)",
    permission_overwrites: [],
  });
});

test("child resolves to its parent, owner can duplicate without needing a member lookup", async () => {
  const s = harness();
  s.guild.owner_id = actor;
  await s.launch("channel", "55");
  await s.review();
  assert.equal(s.writes[0].payload.name, "Team (copy)");
  assert(!s.reads.some((p) => p.includes("/members/")));
});

test("admin, emoji truncation, and repeat clicks", async () => {
  const s = harness();
  s.guild.roles[1].permissions = "8";
  s.category.name = "🐤".repeat(100);
  await Promise.all([s.launch(), s.launch()]);
  s.press();
  s.press();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(s.pages, 1);
  assert.equal(s.writes.length, 1);
  assert.equal(s.writes[0].payload.name, "🐤".repeat(93) + " (copy)");
});

for (const [name, change] of Object.entries({
  "missing Manage Channels": (s) => (s.guild.roles[1].permissions = "0"),
  "user override denies access": (s) =>
    (s.category.permission_overwrites[0].deny = "1024"),
  "missing role metadata": (s) => s.guild.roles.pop(),
  "role overwrite removes Manage Channels": (s) =>
    (s.category.permission_overwrites[2].deny = "16"),
  "member still pending": (s) => (s.member.pending = true),
  "member timeout": (s) =>
    (s.member.communication_disabled_until = "3000-01-01T00:00:00Z"),
  "missing rules": (s) => delete s.category.permission_overwrites,
  "lossy permission number": (s) =>
    (s.category.permission_overwrites[0].allow = Number(big)),
  "invalid overwrite type": (s) =>
    (s.category.permission_overwrites[1].type = 2),
  "invalid overwrite ID": (s) =>
    (s.category.permission_overwrites[1].id = "../"),
  "duplicate overwrite": (s) =>
    s.category.permission_overwrites.push(s.category.permission_overwrites[0]),
  "cross-server source": (s) => (s.child.guild_id = "77"),
  "forbidden GET": (s) => (s.failRead = 403),
  "rate-limited GET": (s) => (s.failRead = 429),
  "account mismatch": (s) => (s.actor = "43"),
}))
  test(name + " stops before the form", async () => {
    const s = harness();
    change(s);
    await s.launch("channel", "55");
    assert(!s.page);
    assert.equal(s.writes.length, 0);
    assert(s.toasts.length);
  });

for (const [name, change] of Object.entries({
  Cancel: (s) => (s.choice = 0),
  "dialog dismissal": (s) => (s.choice = -1),
  "form cancellation": (s) => s.press(0),
  "invalid new name": (s) => s.section("field").onInput("x".repeat(101)),
  "account switch": (s) => (s.atConfirmation = () => s.switch()),
  unload: (s) => (s.atConfirmation = () => s.unload()),
  "source rename": (s) =>
    (s.atConfirmation = () => (s.category.name = "Changed")),
  "changed rules": (s) =>
    (s.atConfirmation = () => (s.category.permission_overwrites = [])),
  "permission loss": (s) =>
    (s.atConfirmation = () => (s.guild.roles[1].permissions = "0")),
}))
  test(name + " prevents creation", async () => {
    const s = harness();
    await s.launch();
    change(s);
    await s.review();
    assert.equal(s.writes.length, 0);
  });

for (const [name, send, notice] of [
  ["server denies", () => reply({}, 403), /denied/],
  ["rate limit", () => reply({}, 429), /Rate limited/],
  [
    "transport failure",
    () => {
      throw Error("internal");
    },
    /Check the server/,
  ],
  ["server error", () => reply({}, 503), /Check the server/],
  [
    "mismatched rules",
    () =>
      reply({ id: "99", type: 4, guild_id: gid, permission_overwrites: [] }),
    /could not be verified/,
  ],
])
  test(name + " never retries or claims verified success", async () => {
    const s = harness();
    s.send = send;
    await s.launch();
    await s.review();
    assert.equal(s.writes.length, 1);
    assert.match(s.toasts.at(-1), notice);
  });
