import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { runInNewContext } from "node:vm";

const bundle = readFileSync(new URL("./show-hidden-things.js", import.meta.url), "utf8");
const guild = "1270000000000000001", account = "1981111111111111111";
const pad = id => id.padStart(20, "0");
const tick = () => new Promise(resolve => setImmediate(resolve));

function setup(t, properties = {}) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const table of ["meta", "guilds", "channels"]) {
    db.exec("CREATE TABLE " + table + "(k TEXT PRIMARY KEY, v BLOB NOT NULL) WITHOUT ROWID");
  }
  const put = (table, key, row) => db.prepare("INSERT INTO " + table + " VALUES(?,?)")
    .run(key, Buffer.from(JSON.stringify(row)));
  put("meta", "me", {id:account});
  put("guilds", pad(guild), {properties});
  const h = { db, menus: {}, messages: [], sqlResults: [], user: account,
    add(id, type, fields) {
      put("channels", pad(guild) + ":" + pad(id), {id, type, guild_id:guild, flags:0, ...fields});
    },
    async open(target, id) {
      h.menus[target].onPress({id, currentUserId:h.user});
      await tick();
      return JSON.stringify(h.panel || "");
    }
  };
  runInNewContext(bundle, { phoenix: {
    settings: { define(schema) {
      h.options = Object.fromEntries(Object.entries(schema).map(([k,s]) => [k,s.default]));
      return h.options;
    } },
    ui: {
      addMenuAction(action) { h.menus[action.target] = action; },
      toast(message) { h.messages.push(message); },
      showFloatingPanel(spec) { h.panel = spec; return { close() { h.panel = undefined; } }; }
    },
    here: () => ({userId: h.user}),
    onUnload: handler => h.unload = handler,
    onAccountSwitch: handler => h.switch = handler,
    stores: { async sql(query, ...args) {
      const rows = db.prepare(query).all(...args);
      h.sqlResults.push(rows);
      if (h.pause) await new Promise(resolve => h.resume = resolve);
      return rows;
    } }
  } });
  return h;
}

test("guild settings, limits and visible-only channel statistics", async t => {
  const h = setup(t, {name:"Workshop", verification_level:4, explicit_content_filter:1,
    afk_timeout:300, preferred_locale:"nl", default_message_notifications:0, max_members:25000,
    mfa_level:0, features:["COMMUNITY","AUTO_MODERATION","COMMUNITY"], system_channel_flags:5});
  h.add("1",0);
  h.add("2",0);
  h.add("3",0,{flags:131072});
  h.add("4",11);
  h.add("5",15);
  h.add("6",13,{guild_id:"999"});
  assert.match(await h.open("channel","6"), /No details available/);
  const result = await h.open("guild", guild);
  assert.deepEqual(h.messages, []);
  assert.match(result, /Workshop.*nl.*All messages.*5 min.*Very high.*Optional.*Members without roles.*25000/);
  assert.match(result, /Member joins.*Setup tips.*Text +2.*Forum +1/);
  assert.doesNotMatch(result, /Stage|Server boosts|1270000000000000001/);
  assert.match(result, /auto moderation.*community/);
  assert.equal(result.match(/community/g).length, 1);
  h.options.features = false;
  assert.doesNotMatch(await h.open("guild", guild), /community/);
});

test("forum settings, zeros, numeric toggle and explicit refresh", async t => {
  const h = setup(t);
  const id = "1324567890123456789";
  h.add(id, 15, {name:"Design", flags:16, position:0, nsfw:false,
    rate_limit_per_user:0, default_thread_rate_limit_per_user:60,
    default_auto_archive_duration:1440, default_forum_layout:2, default_sort_order:0,
    available_tags:[{name:"Should stay private"},{name:"Other"}], topic:"Should stay private"});
  const result = await h.open("channel", id);
  assert.match(result, /Design.*Forum.*Age restricted +No.*Off.*1 min.*1 d/);
  assert.match(result, /Available tags +2.*Tag required +Yes.*Gallery.*Recent activity/);
  assert.doesNotMatch(result, /1324567890123456789/);
  assert.doesNotMatch(JSON.stringify(h.sqlResults), /Should stay private/);
  h.panel.sections.at(-1).buttons[1].onPress();
  await tick();
  assert.match(JSON.stringify(h.panel), /1324567890123456789.*Sort position +0.*Flags +16/);
  h.db.exec("DELETE FROM channels");
  h.panel.sections.at(-1).buttons[0].onPress();
  await tick();
  assert.match(JSON.stringify(h.panel), /No details available/);
});

test("voice options omit unrelated settings", async t => {
  const h = setup(t);
  h.add("42",2,{bitrate:96000, user_limit:0, rtc_region:"us-east", video_quality_mode:2});
  const result = await h.open("channel","42");
  assert.match(result,/Voice.*96 kbps.*Unlimited.*us-east.*Full/);
  assert.doesNotMatch(result,/Post options|Posting defaults|Numeric details/);
});

test("obfuscated channels, missing flags, threads, DMs and a mismatched account are excluded", async t => {
  const h = setup(t);
  for (const [id,type,flags] of [["1",0,131088],["2",1,0],["3",12,0],["4",2,null]]) {
    h.add(id,type,{flags, name:"EXCLUDED"});
    assert.match(await h.open("channel",id),/No details available/);
  }
  h.user = "9";
  h.add("5",2,{name:"EXCLUDED"});
  assert.match(await h.open("channel","5"),/No details available/);
  assert.doesNotMatch(JSON.stringify(h.sqlResults),/EXCLUDED/);
});

test("switches, unload and overlapping requests discard late results", async t => {
  const h = setup(t);
  h.add("6",0,{name:"Old"});
  h.add("7",2,{name:"New"});
  h.pause = true;
  await h.open("channel","6");
  h.pause = false;
  await h.open("channel","7");
  h.resume();
  await tick();
  assert.match(JSON.stringify(h.panel), /New/);
  h.switch();
  assert.equal(h.panel, undefined);
  h.pause = true;
  await h.open("channel","6");
  h.unload();
  h.resume();
  await tick();
  assert.equal(h.panel, undefined);
});

test("invalid ID and absent schema fail safely", async t => {
  const h = setup(t);
  await h.open("channel","*");
  assert.equal(h.sqlResults.length,0);
  h.db.exec("DROP TABLE channels");
  await h.open("channel","9");
  assert.equal(h.messages.length,1);
  assert.doesNotMatch(h.messages[0], /SQL|SELECT|channels/);
});
