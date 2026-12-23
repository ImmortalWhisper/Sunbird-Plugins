import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("./show-hidden-channels.js", import.meta.url), "utf8");
const guild = "1234567890123456789", me = "2222222222222222222", lock = 1 << 17;
const tick = () => new Promise(resolve => setImmediate(resolve));
const pad = x => x.padStart(20, "0");

function host(t, delay = false) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("CREATE TABLE channels(k TEXT PRIMARY KEY, v BLOB); CREATE TABLE meta(k TEXT PRIMARY KEY, v BLOB)");
  db.prepare("INSERT INTO meta VALUES('me', ?)").run(Buffer.from(JSON.stringify({id: me})));
  function add(id, type, flags = lock, extra = {}) {
    const row = { id, type, flags, guild_id: guild, name: "REDACTED", position: Number(id), ...extra };
    db.prepare("INSERT INTO channels VALUES(?, ?)").run(pad(row.guild_id) + ":" + pad(id), Buffer.from(JSON.stringify(row)));
  }
  add("50", 0, 0);
  const h = { add, db, here: { channelId: "50", userId: me, guildId: null }, pending: [], events: [] };
  const phoenix = {
    settings: { define(options) {
      h.settings = Object.fromEntries(Object.entries(options).map(([key, s]) => [key, s.default]));
      return h.settings;
    } },
    stores: { async sql(query, ...args) {
      const rows = db.prepare(query).all(...args);
      assert.doesNotMatch(JSON.stringify(rows), /REDACTED/);
      if (delay) await new Promise(r => h.pending.push(r));
      return rows;
    } },
    here: () => h.here,
    sleep: () => new Promise(r => h.wake = r),
    onAccountSwitch: fn => h.switch = fn,
    onUnload: fn => h.unload = fn,
    ui: {
      toast: message => h.events.push(message),
      addMenuAction(spec) { assert.equal(spec.target, "guild"); h.open = (id = guild) => spec.onPress({id, currentUserId: me}); },
      addUserPanel(spec) {
        h.preview = spec;
        return Object.assign(() => h.preview = null, { update: data => h.preview = data });
      },
      showFloatingPanel(spec) {
        h.panel = spec;
        return { close() { h.panel = null; } };
      }
    }
  };
  runInNewContext(source, { phoenix });
  return h;
}

test("group by visible and hidden parents, keep numeric IDs optional, filter threads and unrelated guilds", async t => {
  const h = host(t);
  h.add("7", 4, 0, { name: "Workshop" });
  h.add("8", 4);
  h.add("12", 2, lock | 8, {parent_id: "7"});
  h.add("17", 15, lock, {parent_id: "8"});
  h.add("19", 11);
  h.add("21", 13, lock, {guild_id: "2"});
  h.add("22", 5, lock, {parent_id: "70"});
  h.add("1000000000000000001", 0);
  h.db.prepare("INSERT INTO channels VALUES(?, ?)").run(pad(guild) + ":bad", Buffer.from("{"));
  h.open();
  await tick();
  assert.deepEqual(h.events, []);
  const text = () => JSON.stringify(h.panel);
  assert.match(text(), /4 channels.*1 hidden category/);
  assert.match(text(), /Uncategorized.*Text.*Workshop.*Voice.*Hidden category 1.*Forum.*Unknown category.*Announcement/);
  assert.doesNotMatch(text(), /REDACTED|1000000000000000001|Stage/);
  h.panel.sections[1].buttons[1].onPress();
  await tick();
  assert.match(text(), /1000000000000000001/);
  assert.match(text(), /Hidden category 1   ·   8/);
  assert.doesNotMatch(text(), /REDACTED/);
});

test("sidebar resolves the selected channel when here() has no guild, pages and clears on navigation", async t => {
  const h = host(t);
  for (const id of ["1", "2", "3", "4"]) h.add(id, 16);
  await tick();
  assert.match(h.preview.title, /1\/2/);
  h.preview.buttons[2].onPress();
  assert.match(h.preview.subtitle, /04   Media/);
  h.preview.buttons[1].onPress();
  await tick();
  assert.match(JSON.stringify(h.panel), /4 channels/);
  h.here.channelId = "99";
  h.wake();
  await tick();
  assert.equal(h.preview, null);
  h.switch();
  assert.equal(h.panel, null);
});

test("empty results, separate errors and invalid menu IDs", async t => {
  const h = host(t);
  h.open("*");
  await tick();
  assert.equal(h.panel, undefined);
  h.open();
  await tick();
  assert.match(JSON.stringify(h.panel), /No locked entries/);
  h.db.exec("DROP TABLE channels");
  h.open();
  await tick();
  assert.equal(h.panel, null);
  assert.equal(h.events.length, 1);
});

test("an account switch or unload invalidates outstanding reads", async t => {
  const h = host(t, true);
  h.add("10", 2);
  h.open();
  h.switch();
  h.pending.splice(0).forEach(r => r());
  await tick();
  assert.equal(h.panel, undefined);
  assert.equal(h.preview, undefined);
  h.open();
  h.unload();
  h.pending.splice(0).forEach(r => r());
  await tick();
  assert.equal(h.panel, undefined);
});

test("foreign active cache does not contribute results", async t => {
  const h = host(t);
  h.add("10", 2);
  h.db.exec("UPDATE meta SET v='{\"id\":\"1\"}'");
  h.open();
  await tick();
  assert.match(JSON.stringify(h.panel), /No locked entries/);
});
