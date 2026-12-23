import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import vm from "node:vm";

const code = readFileSync(new URL("./ghosted.js", import.meta.url), "utf8");
const tick = () => new Promise(resolve => setImmediate(resolve));
const key = id => id.padStart(20, "0");
const me = "1200000000000000001";
const other = "1200000000000000002";
const snowflake = age => (BigInt(Date.now() - age - 1420070400000) << 22n).toString();

function host(seed) {
  const db = new DatabaseSync(":memory:");
  for (const table of ["meta", "channels", "messages", "read_states"])
    db.exec("CREATE TABLE " + table + " (k TEXT PRIMARY KEY, v BLOB)");
  function put(table, k, value) {
    db.prepare("INSERT OR REPLACE INTO " + table + " VALUES (?, ?)").run(k, Buffer.from(JSON.stringify(value)));
  }
  put("meta", "me", { id: me });
  const cid = "1400000000000000001";
  function message(id, author, extra = {}) {
    put("messages", key(cid) + ":" + key(id), { id, type: 0, author: { id: author }, ...extra });
  }
  function channel(last, extra = {}) {
    put("channels", key("0") + ":" + key(cid), {
      id: cid, last_message_id: last, type: 1, recipient_ids: [other], ...extra
    });
  }
  const h = { me, timers: [], channel, message, latest(id) { put("read_states", key(cid), { last_message_id: id }); } };
  seed(h);
  const phoenix = {
    gateway: { ready: {}, messageCreate: {}, messageDelete: {} },
    here: () => ({ userId: h.me }),
    on(sig, fn) { h[Object.keys(this.gateway).find(k => this.gateway[k] === sig)] = fn; },
    onAccountSwitch(fn) { h.switch = fn; }, onUnload(fn) { h.stop = fn; },
    settings: { define(schema) {
      h.settings = Object.fromEntries(Object.entries(schema).map(([k, v]) => [k, v.default]));
      h.refresh = schema.refresh.onPress;
      return h.settings;
    } },
    ui: { addMemberDecoration({ render }) { h.badge = () => render({ userId: other }); return { update() {} }; },
      toast(text) { h.toast = text; } },
    stores: { async sql(query, ...args) { return db.prepare(query).all(...args); } },
    sleep(ms) { return new Promise(resolve => h.timers.push({ ms, resolve })); }
  };
  vm.runInNewContext(code, { phoenix });
  return h;
}

test("one-to-one incoming messages respect age, exclusions and direction", async () => {
  const id = snowflake(3700000);
  const h = host(h => { h.channel(id); h.message(id, other); });
  await tick();
  assert.match(h.badge().icons[0].svg, /<svg/);
  assert.equal(h.badge().color, 0xffb69cff);
  h.settings.hours = 2;
  assert.equal(h.badge(), null);
  h.settings.hours = 1;
  h.settings.ignored = "111, " + other;
  assert.equal(h.badge(), null);
  h.settings.ignored = "";
  h.settings.direction = "outgoing";
  assert.equal(h.badge(), null);
  h.settings.direction = "both";
  assert.ok(h.badge());
});

test("newest read state wins, including when the newest message is missing", async () => {
  const id = snowflake(20000), next = snowflake(1000);
  const h = host(h => {
    h.channel(id, { recipient_ids: [], recipients: [{ id: me }, { id: other }] });
    h.message(id, other);
    h.latest(next);
  });
  await tick();
  assert.equal(h.badge(), null);
  h.message(next, me, { type: 19 });
  h.messageCreate({ channel_id: "1" });
  h.messageCreate({ channel_id: "1" });
  assert.equal(h.timers.filter(t => t.ms === 750).length, 1);
  h.timers.find(t => t.ms === 750).resolve();
  await tick();
  assert.equal(h.badge(), null);
  h.settings.direction = "outgoing";
  assert.equal(h.badge().color, 0xffffc665);
  h.messageDelete({ channel_id: "1" });
  h.latest(snowflake(0));
  h.refresh();
  await tick();
  assert.equal(h.badge(), null);
});

test("other channels, bots and system messages stay unmarked", async () => {
  for (const [channel, msg] of [[{ type: 3 }, {}], [{ type: 0 }, {}], [{}, { type: 3 }], [{}, { author: { id: other, bot: true } }]]) {
    const id = snowflake(30000);
    const h = host(h => { h.channel(id, channel); h.message(id, other, msg); });
    await tick();
    assert.equal(h.badge(), null);
  }
});

test("account changes clear rendered state and reject an in-flight query", async () => {
  const id = snowflake(30000);
  const h = host(h => { h.channel(id); h.message(id, other); });
  await tick();
  assert.ok(h.badge());
  h.refresh();
  h.me = "123";
  h.switch(h.me);
  assert.equal(h.badge(), null);
  await tick();
  assert.equal(h.badge(), null);
  h.refresh();
  await tick();
  assert.match(h.toast, /0 cached/);
  h.stop();
  for (const timer of h.timers.splice(0)) timer.resolve();
  await tick();
  assert.equal(h.timers.length, 0);
});
