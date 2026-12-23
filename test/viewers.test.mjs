import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../src/whos-watching.js", import.meta.url), "utf8");
const key = "guild:1:2:3";
const payload = ids => ({stream_key:key, viewer_ids:ids, paused:false});
const settle = () => new Promise(resolve => setImmediate(resolve));

function boot(query, missing) {
  const events = {};
  const state = {me:"3", panel:null};
  const gateway = {streamCreate:1, streamUpdate:2, streamDelete:3, ready:4};
  if (missing) delete gateway[missing];
  vm.runInNewContext(source, {phoenix:{
    gateway, here: () => ({userId:state.me}),
    stores:{sql: query},
    on: (id, handler) => events[id] = handler,
    onAccountSwitch: f => state.switch = f,
    onUnload: f => state.unload = f,
    commands: {register: c => state.command = c.execute},
    ui:{
      addAccountButton(b) {
        state.toggle = b.onPress;
        return {update: patch => state.tooltip = patch.label};
      },
      showFloatingPanel(init) {
        const panel = state.panel = {dismiss:init.onClose};
        return {
          update: ({sections}) => panel.body = sections[0].text,
          setHeader: header => panel.count = header?.[0].text,
          close: () => state.panel = null
        };
      }
    }
  }});
  return Object.assign(state, {create:events[1], update:events[2], end:events[3], ready:events[4]});
}

test("reads only the reported users by exact snowflake from a local SQLite cache", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users(k TEXT, v BLOB)");
  const id = "9089876543210011223";
  db.prepare("INSERT INTO users VALUES(?,?)").run(id.padStart(20,"0"),
    Buffer.from(JSON.stringify({username:"alice",global_name:"A\nlice"})));
  let calls = 0;
  const s = boot(async (query,...args) => {
    calls++;
    assert.deepEqual(args, [id.padStart(20, "0"), "4".padStart(20, "0")]);
    return db.prepare(query).all(...args);
  });
  s.create(payload([id,"4",id,"3"]));
  assert.equal(calls, 0);
  assert.match(s.tooltip,/2 viewers/);
  s.toggle();
  await settle();
  assert.equal(calls,1);
  assert.equal(s.panel.body,"A lice  @alice\nUser 4");
  s.update({stream_key:key,paused:true});
  assert.equal(s.panel.count,"2 viewers");
  s.update(payload([]));
  assert.match(s.panel.body,/Nobody/);
  s.end({stream_key:key});
  assert.match(s.panel.body,/Start sharing/);
  db.close();
});

test("ignores other owners, invalid keys, unrelated deletes and unknown viewer lists", () => {
  const s = boot();
  s.command();
  for (const stream_key of ["test:3","guild:1:2:9","call:2:9","call:x:3","guild:1:3"]) {
    s.create({stream_key, viewer_ids:["4"]});
    assert.match(s.panel.body,/Start sharing/);
  }
  s.update({stream_key:"call:2:3", viewer_ids:[4]});
  assert.match(s.panel.body,/has not reported/);
  s.end({stream_key:key});
  assert.match(s.panel.body,/has not reported/);
  s.ready({user:{id:"3"}});
  assert.match(s.panel.body,/Start sharing/);
});

test("outdated reads cannot repopulate the list or follow an account change", async () => {
  let finish;
  const s = boot(() => new Promise(resolve => {finish = resolve;}));
  s.toggle();
  s.create(payload(["4"]));
  s.update(payload([]));
  finish([{k:"4", username:"old"}]);
  await settle();
  assert.match(s.panel.body,/Nobody/);
  s.create(payload(["4"]));
  s.me = "5";
  s.switch("5");
  assert.equal(s.panel,null);
  s.toggle();
  finish([{k:"4", username:"old"}]);
  await settle();
  assert.match(s.panel.body,/Start sharing/);
  s.unload();
  assert.equal(s.panel,null);
});

test("unavailable cache keeps IDs visible and a dismissed panel can be reopened", async () => {
  const s = boot(async () => {throw Error("offline");});
  s.update({stream_key:"call:2:3", viewer_ids:["5"]});
  s.toggle();
  await settle();
  assert.equal(s.panel.body,"User 5");
  assert.equal(s.panel.count,"1 viewer");
  s.panel.dismiss();
  s.toggle();
  assert.equal(s.panel.body,"User 5");
  s.toggle();
  assert.equal(s.panel,null);
});

test("requires all three stream event handles", () => {
  assert.throws(() => boot(null, "streamDelete"), /cannot report/);
});
