import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("./FriendsSince.js", import.meta.url), "utf8");
const me = "111111111111111111";
const friend = "222222222222222222";
const other = "333333333333333333";
const since = "2020-02-29T23:45:56.123456+00:00";
const tick = () => new Promise(resolve => setImmediate(resolve));

function launch(t, rows, {deferFirst = false, menuAvailable = true} = {}) {
   const db = new DatabaseSync(":memory:");
   t.after(() => db.close());
   db.exec("CREATE TABLE meta(k TEXT, v BLOB); CREATE TABLE relationships(v BLOB)");
   db.prepare("INSERT INTO meta VALUES ('me', ?)").run(Buffer.from(JSON.stringify({id: me})));
   for (const row of rows) {
      db.prepare("INSERT INTO relationships VALUES (?)").run(
         Buffer.from(typeof row === "string" ? row : JSON.stringify(row))
      );
   }
   let userId = me;
   const app = {db, events: {}, updates: 0, dialogs: [], toasts: [], settings: {showDates: true}};
   const phoenix = {
      here: () => ({userId}),
      gateway: {relationshipRemove: "remove", relationshipAdd: "add"},
      on(key, callback) { app.events[key] = callback; },
      onAccountSwitch(callback) { app.switch = id => { userId = id; callback(id); }; },
      onUnload(callback) { app.stop = callback; },
      sleep: ms => ms === 500 ? Promise.resolve() : new Promise(() => {}),
      settings: {define(schema) { app.schema = schema; return app.settings; }},
      stores: {
         async sql(query, ...args) {
            const result = db.prepare(query).all(...args);
            if (deferFirst) {
               deferFirst = false;
               await new Promise(resolve => { app.resume = resolve; });
            }
            return result;
         }
      },
      ui: {
         addMemberDecoration(spec) { app.name = id => spec.render({userId: id}); return {update() { ++app.updates; }}; },
         addMenuAction(spec) {
            if (!menuAvailable) throw new Error("No menu");
            app.menu = spec;
         },
         choose(dialog) { app.dialogs.push(dialog); },
         toast(text) { app.toasts.push(text); }
      }
   };
   runInNewContext(source, {phoenix});
   return app;
}

test("draws UTC dates from friend rows and opens the explanation only for this account", async t => {
   const app = launch(t, [
      {id: friend, type: 1, since},
      {id: other, type: 1, since: "2020-03-01T00:15:00+01:00"}
   ]);
   await tick();
   for (const id of [friend, other]) assert.equal(app.name(id), "Friends since 2020-02-29");
   assert.equal(app.menu.visible({id: friend, currentUserId: me}), true);
   assert.equal(app.menu.visible({id: friend, currentUserId: other}), false);
   await app.menu.onPress({id: friend, currentUserId: me});
   assert.match(app.dialogs[0].title, /2020-02-29/);
   app.settings.showDates = false;
   app.schema.showDates.onChange(false);
   assert.equal(app.name(friend), null);
   assert.equal(app.menu.visible({id: friend, currentUserId: me}), true);
});

test("ignores missing dates, non-friends, self, corrupt and impossible timestamps", async t => {
   const rows = ["bad json", {id: me, type: 1, since}, {id: friend, type: 1},
      ...[0, 2, 3, 4, 5].map(type => ({id: other, type, since})),
      ...["", null, 1, "2022-02-29T12:00:00Z", "2099-01-01T00:00:00Z", "2020-02-01"].map(
         value => ({id: other, type: 1, since: value})
      )];
   const app = launch(t, rows);
   await tick();
   for (const id of [me, friend, other]) {
      assert.equal(app.name(id), null);
      assert.equal(app.menu.visible({id, currentUserId: me}), false);
   }
});

test("clears removed dates and handles builds without user menus", async t => {
   const app = launch(t, [{id: friend, type: 1, since}], {menuAvailable: false});
   await tick();
   assert.ok(app.name(friend));
   app.db.exec("DELETE FROM relationships");
   app.events.remove();
   await tick();
   assert.equal(app.name(friend), null);
   assert.equal(app.updates, 2);
});

test("discards a late query when another account comes to the front", async t => {
   const app = launch(t, [{id: friend, type: 1, since}], {deferFirst: true});
   app.switch(other);
   await tick();
   app.resume();
   await tick();
   assert.equal(app.name(friend), null);
   assert.equal(app.menu.visible({id: friend, currentUserId: other}), false);
});

test("rechecks the date on press and fails closed when the cache disappears", async t => {
   const app = launch(t, [{id: friend, type: 1, since}]);
   await tick();
   app.db.exec("DROP TABLE relationships");
   await app.menu.onPress({id: friend, currentUserId: me});
   assert.equal(app.dialogs.length, 0);
   assert.equal(app.name(friend), null);
   assert.equal(app.toasts.length, 1);
});
