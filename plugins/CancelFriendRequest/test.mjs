import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("./CancelFriendRequest.js", import.meta.url), "utf8");
const me = "111111111111111111";
const id = "222222222222222222";
const other = "333333333333333333";
const request = {id, type: 4, user: {id, username: "fixture"}};
const ctx = {target: "user", id, userId: id, currentUserId: me};
const path = "/users/@me/relationships";
const tick = () => new Promise(resolve => setImmediate(resolve));

async function launch(t, cache = [request]) {
   const db = new DatabaseSync(":memory:");
   t.after(() => db.close());
   db.exec("CREATE TABLE meta(k TEXT, v BLOB); CREATE TABLE relationships(v BLOB)");
   db.prepare("INSERT INTO meta VALUES ('me', ?)").run(Buffer.from(JSON.stringify({id: me})));
   for (const row of cache) {
      db.prepare("INSERT INTO relationships VALUES (?)").run(Buffer.from(JSON.stringify(row)));
   }
   const app = {
      db, userId: me, events: {}, toasts: [], dialogs: [], calls: [],
      read: () => ({status: 200, json: () => [request]}),
      choose: () => 1,
      remove: () => ({status: 204})
   };
   const phoenix = {
      here: () => ({userId: app.userId}),
      gateway: {relationshipAdd: "add", relationshipRemove: "remove", relationshipUpdate: "update"},
      on(key, callback) { app.events[key] = callback; },
      onAccountSwitch(callback) { app.switch = id => { app.userId = id; callback(id); }; },
      onUnload(callback) { app.stop = callback; },
      sleep: ms => ms === 500 ? Promise.resolve() : new Promise(() => {}),
      stores: {async sql(query, ...args) { return db.prepare(query).all(...args); }},
      discord: {
         async get(url) { app.calls.push(["GET", url]); return app.read(); },
         async delete(url) { app.calls.push(["DELETE", url]); return app.remove(); }
      },
      ui: {
         addMenuAction(spec) { app.menu = spec; },
         choose(dialog) { app.dialogs.push(dialog); return app.choose(); },
         toast(text) { app.toasts.push(text); }
      }
   };
   runInNewContext(source, {phoenix});
   await tick();
   return app;
}

test("registers one user menu row and only offers outgoing requests in the active account", async t => {
   const app = await launch(t, [
      request, {id: me, type: 4}, {id: "bad/id", type: 4},
      ...[0, 1, 2, 3, 5].map(type => ({id: other, type}))
   ]);
   assert.equal(app.menu.target, "user");
   assert.equal(app.menu.danger, true);
   assert.ok(app.menu.visible(ctx));
   for (const changes of [
      {id: me, userId: me}, {id: other, userId: other}, {id: "bad/id", userId: "bad/id"},
      {userId: other}, {target: "channel"}, {currentUserId: other}, {currentUserId: null}
   ]) {
      const invalid = {...ctx, ...changes};
      assert.equal(app.menu.visible(invalid), false);
      await app.menu.onPress(invalid);
   }
   assert.deepEqual(app.calls, []);
});

test("verifies twice and sends one delete to the confirmed target after a deliberate choice", async t => {
   const app = await launch(t);
   await app.menu.onPress(ctx);
   assert.deepEqual(app.calls, [["GET", path], ["GET", path], ["DELETE", path + "/" + id]]);
   assert.match(app.dialogs[0].message, /@fixture/);
   assert.match(app.dialogs[0].message, new RegExp(id));
   assert.equal(app.dialogs[0].options[0], "Keep request");
   assert.equal(app.dialogs[0].options[1].danger, true);
   assert.equal(app.menu.visible(ctx), false);
   assert.equal(app.toasts.at(-1), "Friend request canceled.");
});

test("dismissal and Keep leave the request alone", async t => {
   for (const choice of [-1, 0, undefined, 2]) {
      const app = await launch(t);
      app.choose = () => choice;
      await app.menu.onPress(ctx);
      assert.deepEqual(app.calls, [["GET", path]]);
      assert.equal(app.menu.visible(ctx), true);
   }
});

test("never confirms a stale, ambiguous or mismatched relationship", async t => {
   for (const response of [
      [], {}, [null], [request, request], [{...request, id: other}],
      [{...request, user: {id: other, username: "fixture"}}],
      [{...request, user: {id, username: "bad\nname"}}],
      ...[0, 1, 2, 3, "4", 5].map(type => [{...request, type}])
   ]) {
      const app = await launch(t);
      app.read = () => ({status: 200, json: () => response});
      await app.menu.onPress(ctx);
      assert.equal(app.dialogs.length, 0);
      assert.deepEqual(app.calls, [["GET", path]]);
   }
});

test("a changed friendship or a replacement request while confirming aborts the delete", async t => {
   for (const changed of [[], [{...request, type: 1}], [{...request, since: "later"}]]) {
      const app = await launch(t);
      app.choose = () => {
         app.read = () => ({status: 200, json: () => changed});
         return 1;
      };
      await app.menu.onPress(ctx);
      assert.deepEqual(app.calls, [["GET", path], ["GET", path]]);
      assert.equal(app.menu.visible(ctx), false);
   }
});

test("discard pending confirmation on account switch, unload or gateway changes", async t => {
   for (const interrupt of [
      app => app.switch(other), app => app.stop(), app => app.events.remove(),
      app => { app.userId = other; }, app => { app.switch(other); app.switch(me); }
   ]) {
      const app = await launch(t);
      app.choose = () => { interrupt(app); return 1; };
      await app.menu.onPress(ctx);
      assert.deepEqual(app.calls, [["GET", path]]);
   }
});

test("the account must still match after the final network read", async t => {
   const app = await launch(t);
   app.choose = () => {
      app.read = () => { app.switch(other); return {status: 200, json: () => [request]}; };
      return 1;
   };
   await app.menu.onPress(ctx);
   assert.deepEqual(app.calls, [["GET", path], ["GET", path]]);
});

test("serializes actions and never retries ambiguous writes", async t => {
   const app = await launch(t);
   app.remove = () => { throw new Error("offline"); };
   await Promise.all([app.menu.onPress(ctx), app.menu.onPress(ctx)]);
   assert.equal(app.dialogs.length, 1);
   assert.equal(app.calls.filter(([method]) => method === "DELETE").length, 1);
   assert.match(app.toasts.at(-1), /unconfirmed/);
});

test("HTTP failures never announce success", async t => {
   const app = await launch(t);
   app.read = () => ({status: 429});
   await app.menu.onPress(ctx);
   assert.deepEqual(app.calls, [["GET", path]]);
   assert.match(app.toasts.at(-1), /Could not check/);
   const second = await launch(t);
   second.remove = () => ({status: 403});
   await second.menu.onPress(ctx);
   assert.match(second.toasts.at(-1), /unconfirmed/);
});

test("gateway events refresh from the cache, ignoring the event's supplied account data", async t => {
   const app = await launch(t, []);
   assert.equal(app.menu.visible(ctx), false);
   app.db.prepare("INSERT INTO relationships VALUES (?)").run(Buffer.from(JSON.stringify(request)));
   app.events.add({id: other});
   await tick();
   assert.equal(app.menu.visible(ctx), true);
   app.db.exec("DROP TABLE relationships");
   app.events.update();
   await tick();
   assert.equal(app.menu.visible(ctx), false);
   assert.deepEqual(app.calls, []);
});
