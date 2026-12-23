import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { runInNewContext } from "node:vm";

const file = process.argv[2] || "dist/BetterMutualServers.js";
const source = readFileSync(file, "utf8");
const tick = () => new Promise(resolve => setImmediate(resolve));
const me = "1023456789012345678";
const user = "1023456789012345679";
const id = "1123456789012345678";
const other = "1123456789012345679";
const key = id => id.padStart(20, "0");
const reply = (body, status = 200) => ({ ok: status === 200, status, json: () => body });

function start(t, responses = [], hasUserMenu = true) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const table of ["meta", "guilds", "members", "users", "relationships"]) {
    db.exec("CREATE TABLE " + table + " (k TEXT PRIMARY KEY, v BLOB NOT NULL) WITHOUT ROWID");
  }
  const put = (table, k, v) => db.prepare("INSERT OR REPLACE INTO " + table + " VALUES (?, ?)").run(k, Buffer.from(JSON.stringify(v)));
  put("meta", "me", { id: me });
  const calls = [], panels = [];
  let menu, switchUser, unload, queries = 0;
  const phoenix = {
    onUnload(fn) { unload = fn; },
    onAccountSwitch(fn) { switchUser = fn; },
    stores: { async sql(sql, ...args) { queries++; return db.prepare(sql).all(...args); } },
    discord: { async get(url) { calls.push(url); return responses.shift(); } },
    ui: {
      addMenuAction(options) {
        if (!hasUserMenu) throw new Error("Unavailable");
        menu = options;
      },
      addMessageAction(options) { menu = options; },
      showFloatingPanel(options) {
        const panel = {
          ...options,
          update(view) { Object.assign(this, view); return true; },
          close() { this.closed = true; }
        };
        panels.push(panel);
        return panel;
      },
    }
  };
  runInNewContext(source, { phoenix });
  const current = () => panels.at(-1);
  return {
    menu, panels, current, put, calls, switchUser, unload, queries: () => queries,
    open(target = user, account = me) { menu.onPress({ id: target, currentUserId: account }); },
    text: () => JSON.stringify(current()),
    click(label) {
      const button = current().sections.flatMap(section => section.buttons || []).find(btn => btn.label === label);
      assert.ok(button, "Missing action " + label);
      button.onPress();
    },
    search(term) { current().sections.find(section => section.type === "field").onInput(term); }
  };
}

const profile = (...ids) => reply({ user: { id: user, username: "Test" }, mutual_guilds: ids.map(id => ({ id })) });
const role = "1223456789012345678";

test("restricts cache reads to listed guilds and selected member, orders roles and separates servers", async t => {
  const app = start(t, [profile(id, other)]);
  assert.equal(app.menu.target, "user");
  assert.equal(app.menu.visible({ id: me, currentUserId: me }), false);
  assert.equal(app.calls.length, 0);
  app.put("guilds", key(id), { properties: { name: "Orchid" }, roles: [
    { id: role, name: "Admin", position: 5 }, { id: "5", name: "Helper", position: 2 }
  ] });
  app.put("members", key(id) + ":" + key(user), { joined_at_ms: 1609459200000, roles: ["5", role, id] });
  app.put("members", key(id) + ":" + key(me), { joined_at_ms: 1577836800000, roles: [] });
  app.put("guilds", key(other), { properties: { name: "Lilac" }, roles: { [role]: { name: "Coach" } } });
  app.put("members", key(other) + ":" + key(user), { joined_at: "2025-09-20T17:00:00Z", roles: [role] });
  app.put("guilds", key("99"), { properties: { name: "Unrelated" } });
  app.open();
  await tick();
  assert.deepEqual(app.calls, [`/users/${user}/profile?with_mutual_guilds=true&with_mutual_friends=false`]);
  assert.match(app.text(), /Orchid.*2021-01-01.*@Admin.*@Helper.*Lilac.*2025-09-20.*@Coach/);
  assert.doesNotMatch(app.text(), /Unrelated|2020-01-01/);
  app.search("coach");
  assert.match(app.text(), /Lilac/);
  assert.doesNotMatch(app.text(), /Orchid/);
});

test("uncached server resolves on demand with microsecond timestamps and role IDs", async t => {
  const app = start(t, [profile(id), reply({ user: { id: user }, nick: "River", roles: [role],
    joined_at: "2023-10-13T00:12:01.345678+01:00" }),
    reply({ id, name: "North", roles: [{ id: role, name: "Member" }] })]);
  app.open();
  await tick();
  assert.equal(app.calls.length, 1);
  assert.match(app.text(), /Join date unavailable/);
  app.click("Load member details");
  await tick();
  assert.deepEqual(app.calls.slice(1), [`/guilds/${id}/members/${user}`, `/guilds/${id}`]);
  assert.match(app.text(), /North.*River.*2023-10-12 UTC.*@Member/);
});

test("rejects bad targets, invalid guilds and mismatched cache accounts", async t => {
  const app = start(t, [profile(id, "../bad", id), reply({}, 429)]);
  app.open("a/b");
  assert.equal(app.calls.length, 0);
  app.put("meta", "me", { id: "999" });
  app.put("guilds", key(id), { properties: { name: "Wrong" } });
  app.open();
  await tick();
  assert.doesNotMatch(app.text(), /Wrong|bad/);
  assert.match(app.text(), /1 mutual server/);
  app.click("Load member details");
  await tick();
  assert.match(app.text(), /Rate limited/);
  assert.equal(app.calls.length, 2);
});

test("paginates and searches without extra requests", async t => {
  const app = start(t, [profile("1","2","3","4","5","6")]);
  app.open();
  await tick();
  app.click("Next");
  assert.match(app.text(), /Page 2 of 2.*Server 6/);
  app.search("3");
  assert.match(app.text(), /Server 3/);
  assert.equal(app.calls.length, 1);
});

test("distinguishes empty results from inaccessible profiles", async t => {
  const app = start(t, [profile(), reply({}, 403), reply({ user: { id: me }, mutual_guilds: [{ id }] })]);
  app.open(); await tick();
  assert.match(app.text(), /no mutual servers/);
  app.open(); await tick();
  assert.match(app.text(), /did not share/);
  app.open(); await tick();
  assert.match(app.text(), /unavailable/);
  assert.equal(app.queries(), 0);
});

test("account change and unload invalidate outstanding requests", async t => {
  const app = start(t, [profile(id), profile(id)]);
  app.open();
  app.switchUser();
  await tick();
  assert.equal(app.current().closed, true);
  assert.equal(app.queries(), 0);
  app.open();
  await tick();
  app.unload();
  assert.equal(app.current().closed, true);
});

test("message menu fallback needs a cached author", async t => {
  const app = start(t, [profile(id)], false);
  assert.equal(app.menu.visible({}), false);
  const context = { message: { author: { id: user } }, currentUserId: me };
  assert.equal(app.menu.visible(context), true);
  app.menu.onPress(context);
  await tick();
  assert.match(app.text(), /1 mutual server/);
});

test("discarding a panel suppresses stale member replies and further lookups", async t => {
  const app = start(t, [profile(id), reply({ roles: [role] }), profile(other)]);
  app.open(); await tick();
  app.click("Load member details");
  app.open(); await tick();
  assert.equal(app.panels[0].closed, true);
  assert.match(app.text(), new RegExp(other));
  assert.equal(app.calls.length, 3);
});
