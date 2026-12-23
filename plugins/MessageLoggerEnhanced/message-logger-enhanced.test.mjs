import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import vm from "node:vm";

const code = readFileSync(new URL("./message-logger-enhanced.js", import.meta.url), "utf8");
const me = "1500000000000000001", peer = "1500000000000000002", channel = "1600000000000000003";
const tick = () => new Promise(resolve => setImmediate(resolve));
const key = id => id.padStart(20, "0");
const author = { id: peer, username: "Example" };
const ping = [{ id: me }];
const msg = (id, fields = {}) => ({
  id, channel_id: channel, author, type: 0, content: "Initial", flags: 0, mentions: [], ...fields
});

function client() {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE messages (k TEXT PRIMARY KEY, v BLOB); CREATE TABLE meta (k TEXT PRIMARY KEY, v BLOB)");
  db.prepare("INSERT INTO meta VALUES ('me', ?)").run(Buffer.from(JSON.stringify({ id: me })));
  const events = {}, timers = [];
  const h = {
    toasts: [], queries: 0, current: { userId: me, channelId: channel },
    seed(m) {
      const k = key(m.channel_id) + ":" + key(m.id);
      db.prepare("INSERT OR REPLACE INTO messages VALUES (?, ?)").run(k, Buffer.from(JSON.stringify(m)));
    },
    create(m) { events.messageCreate(m); },
    update(id, patch = {}) { events.messageUpdate({ id, channel_id: channel, ...patch }); },
    remove(id, cid = channel) {
      const event = Object.freeze({ id, channel_id: cid });
      assert.equal(events.messageDelete(event), undefined);
    },
    bulk(ids) {
      const event = Object.freeze({ ids: Object.freeze(ids), channel_id: channel });
      assert.equal(events.messageDeleteBulk(event), undefined);
    },
    async flush() {
      for (const resolve of timers.splice(0)) resolve();
      await tick();
    },
    label(messageId) { return h.accessory.render({ messageId, currentUserId: null, channelId: null })?.text; },
    setting(key, value) { h.settings[key] = value; h.schema[key].onChange?.(value); },
    press(text) {
      const button = h.sections.flatMap(s => s.buttons || []).find(b => b.label === text);
      assert.ok(button, "No button called " + text);
      button.onPress();
    },
    versions() { return Array.from(h.sections).filter(s => s.type === "code").map(s => s.text); }
  };
  const phoenix = {
    gateway: Object.fromEntries(["ready", "messageCreate", "messageUpdate", "messageDelete", "messageDeleteBulk"].map(s => [s, s])),
    on(sig, fn) { events[sig] = fn; },
    hook(sig, { before }) { events[sig] = before; },
    onAccountSwitch(fn) { h.switch = id => { h.current.userId = id; fn(id); }; },
    onUnload(fn) { h.stop = fn; },
    here: () => ({ ...h.current }),
    settings: { define(spec) {
      h.schema = spec;
      return h.settings = Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, v.default]));
    } },
    sleep(ms) { assert.equal(ms, 200); return new Promise(resolve => timers.push(resolve)); },
    stores: { async sql(query, ...args) {
      assert.match(query, /^SELECT /);
      h.queries++;
      const rows = db.prepare(query).all(...args);
      if (h.afterQuery) h.afterQuery();
      return rows;
    } },
    ui: {
      toast(text) { h.toasts.push(text); },
      addMessageAccessory(spec) { h.accessory = spec; return { update(id) { if (id) h.label(id); } }; },
      addHeaderButton(spec) { h.header = spec; },
      addMessageAction(spec) { h.action = spec; },
      showFloatingPanel(spec) {
        h.sections = spec.sections;
        return {
          close() { h.sections = undefined; spec.onClose(); },
          update({ sections }) { h.sections = sections; return true; },
          minimize() {}
        };
      }
    }
  };
  vm.runInNewContext(code, { phoenix });
  return h;
}

test("partial updates and duplicates preserve text, ghost removal and edit history", () => {
  const h = client();
  h.create(msg("1", { mentions: ping, content: "First message" }));
  h.update("1", { embeds: [] });
  h.update("1", { content: "First message" });
  assert.equal(h.label("1"), undefined);
  h.update("1", { content: "Second message" });
  assert.equal(h.label("1"), "1 edit");
  h.update("1", { content: "Third message", mentions: [] });
  h.update("1", { content: "Third message", mentions: [] });
  assert.equal(h.label("1"), "Ghost ping · 2 edits");
  assert.equal(h.toasts.length, 1);
  assert.ok(!h.toasts[0].includes("message"));
  assert.ok(h.action.visible({ messageId: "1" }));
  h.action.onPress({ messageId: "1" });
  assert.deepEqual(h.versions(), ["Third message", "Second message", "First message"]);
  h.remove("1");
  assert.equal(h.toasts.length, 1);
  assert.match(h.label("1"), /Deleted/);
  h.press("Forget");
  assert.equal(h.action.visible({ messageId: "1" }), false);
});

test("bulk delete coalesces alerts, rejects duplicate and unrelated IDs", () => {
  const h = client();
  for (const id of ["1", "2"]) h.create(msg(id, { mentions: ping }));
  h.remove("1", "other");
  assert.equal(h.toasts.length, 0);
  h.bulk(["1", "2", "2", "3"]);
  h.remove("1");
  assert.equal(h.toasts.length, 1);
  assert.match(h.toasts[0], /2 ghost pings/i);
  assert.equal(h.label("1"), "Ghost ping · Deleted");
  assert.equal(h.label("3"), undefined);
  h.schema.ghosts.onPress();
  h.press("View versions");
  assert.deepEqual(h.versions(), ["Initial"]);
});

test("bots, excluded authors, self, silent pings and literal markup do not trigger alerts", () => {
  const h = client();
  h.create(msg("1", { author: { ...author, bot: true }, mentions: ping }));
  h.create(msg("2", { author: { ...author, id: me }, mentions: ping }));
  h.create(msg("3", { flags: 4096, mentions: ping }));
  h.update("3", { mentions: ping, content: "Still silent" });
  h.create(msg("4", { content: "<@" + me + ">" }));
  h.create(msg("5", { flags: 64, mentions: ping }));
  h.bulk(["1", "2", "3", "4", "5"]);
  assert.equal(h.label("1"), undefined);
  assert.equal(h.label("2"), "Deleted");
  assert.equal(h.label("3"), "Deleted · 1 edit");
  assert.equal(h.label("4"), "Deleted");
  assert.equal(h.label("5"), undefined);
  h.setting("exclude", "123, " + peer);
  h.create(msg("6", { mentions: ping }));
  h.remove("6");
  assert.equal(h.label("6"), undefined);
  assert.deepEqual(h.toasts, []);
});

test("accessory IDs fetch exact cache keys in a batch and preserve 64-bit IDs", async () => {
  const h = client();
  const ids = ["1700000000000000001", "1700000000000000002"];
  for (const id of ids) {
    h.seed(msg(id, { type: 19, mentions: ping, content: id }));
    h.label(id);
    h.label(id);
  }
  await h.flush();
  assert.equal(h.queries, 1);
  h.update(ids[0], { content: "Updated", mentions: [] });
  h.remove(ids[1]);
  assert.equal(h.toasts.length, 2);
  h.action.onPress({ messageId: ids[0] });
  assert.deepEqual(h.versions(), ["Updated", ids[0]]);
});

test("background mentions require a matching account and cached message", async () => {
  const h = client(), otherChannel = "777";
  const m = msg("1", { channel_id: otherChannel, mentions: ping });
  h.seed(m);
  h.create(m);
  h.create({ ...m, id: "2" });
  await h.flush();
  h.remove("1", otherChannel);
  h.remove("2", otherChannel);
  assert.equal(h.label("1"), "Ghost ping · Deleted");
  assert.equal(h.label("2"), undefined);
  h.switch("999");
  const hidden = msg("3", { channel_id: otherChannel, mentions: [{ id: "999" }] });
  h.seed(hidden);
  h.create(hidden);
  await h.flush();
  h.remove("3", otherChannel);
  assert.equal(h.label("3"), undefined);
  assert.equal(h.toasts.length, 1);
});

test("account switch closes the panel and invalidates in-flight reads", async () => {
  const h = client();
  h.create(msg("1"));
  h.update("1", { content: "Updated" });
  h.header.onPress();
  assert.ok(h.sections);
  h.seed(msg("2", { mentions: ping }));
  h.label("2");
  h.afterQuery = () => h.switch("321");
  await h.flush();
  h.remove("2");
  assert.equal(h.sections, undefined);
  assert.equal(h.label("1"), undefined);
  assert.equal(h.label("2"), undefined);
  assert.deepEqual(h.toasts, []);
});

test("history keeps the first observed value and eight newest edits", () => {
  const h = client();
  h.create(msg("1"));
  for (let i = 1; i <= 12; i++) h.update("1", { content: String(i) });
  h.action.onPress({ messageId: "1" });
  assert.deepEqual(h.versions(), ["12", "11", "10", "9", "8", "7", "6", "5", "Initial"]);
  assert.match(h.sections.find(s => s.type === "code").title, /Edit 12/);
  h.setting("labels", false);
  assert.equal(h.label("1"), undefined);
  h.setting("capture", false);
  h.create(msg("2", { mentions: ping }));
  h.remove("2");
  assert.equal(h.action.visible({ messageId: "2" }), false);
  assert.deepEqual(h.toasts, []);
});

test("bounded tracking, panel filters, pagination and clear", () => {
  const h = client();
  for (let i = 1; i <= 601; i++) h.create(msg(String(i)));
  h.remove("1");
  assert.equal(h.label("1"), undefined);
  for (let i = 2; i <= 122; i++) h.update(String(i), { content: "Changed" });
  assert.equal(h.label("2"), undefined);
  assert.equal(h.label("3"), "1 edit");
  h.header.onPress();
  h.press("Older");
  assert.ok(h.sections.some(s => s.title === "Page 2 of 20"));
  h.press("Newer");
  h.sections[0].onChange("deleted");
  assert.match(h.sections.at(-1).text, /No matching/);
  h.remove("3");
  h.press("View versions");
  assert.deepEqual(h.versions(), ["Changed", "Initial"]);
  h.schema.clear.onPress();
  assert.equal(h.sections, undefined);
  assert.equal(h.action.visible({ messageId: "3" }), false);
  h.stop();
});

test("search includes earlier text and delayed edits cannot undo newer changes", () => {
  const h = client();
  h.create(msg("1", { content: "Archive me" }));
  h.create(msg("2", { content: "Another message" }));
  h.update("1", { content: "Latest", edited_timestamp: "2026-12-01T01:00:00Z" });
  h.update("1", { content: "Late duplicate", edited_timestamp: "2026-11-30T01:00:00Z" });
  h.remove("2");
  h.schema.history.onPress();
  h.sections.find(s => s.type === "field").onInput("ARCHIVE");
  assert.equal(h.sections.filter(s => s.type === "buttons").length, 1);
  h.press("View versions");
  assert.deepEqual(h.versions(), ["Latest", "Archive me"]);
});
