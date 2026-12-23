import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("JumpToTop.js", import.meta.url), "utf8");
const channel = "1111111111111111111";
const guild = "2222222222222222222";
const first = { id: "3333333333333333333", channel_id: channel };
const history = `/channels/${channel}/messages?after=1&limit=1`;
const link = `discord://-/channels/${guild}/${channel}/${first.id}`;
const reply = (body, status = 200) => ({ json: () => body, status, ok: status === 200 });

function setup(...answers) {
  const app = {
    paths: [], notices: [], opened: [],
    here: { userId: "45", channelId: channel, guildId: null },
  };
  const phoenix = {
    here: () => app.here,
    onAccountSwitch(fn) { app.switch = fn; },
    onUnload(fn) { app.unload = fn; },
    discord: {
      async get(path) {
        app.paths.push(path);
        return answers.shift();
      },
    },
    ui: {
      toast(text) { app.notices.push(text); },
      openUrl(url) { app.opened.push(url); },
      addHeaderButton(options) { app.header = options.onPress; },
      addMessageAction(options) { app.menu = options.onPress; },
    },
  };
  runInNewContext(source, { phoenix });
  return app;
}

test("desktop null header and guild lookup use exact string IDs", async () => {
  const app = setup(reply([first]), reply({ id: channel, guild_id: guild, type: 11 }));
  await app.header({ channelId: null });
  assert.deepEqual(app.paths, [history, "/channels/" + channel]);
  assert.deepEqual(app.opened, [link]);
  assert.deepEqual(app.notices, []);
});

test("known guild needs just one read and duplicate clicks coalesce", async () => {
  const app = setup(reply([first]));
  app.here.guildId = guild;
  await Promise.all([app.header(), app.header()]);
  assert.deepEqual(app.paths, [history]);
  assert.deepEqual(app.opened, [link]);
});

test("message menu handles both DM channel types", async () => {
  for (const type of [1, 3]) {
    const app = setup(reply([first]), reply({ id: channel, type }));
    await app.menu({ message: first });
    assert.deepEqual(app.opened, [link.replace(guild, "@me")]);
  }
});

test("invalid or different active channel prevents any request", async () => {
  const app = setup();
  await app.menu({ channelId: "1234" });
  for (const id of ["1/2", "0", null, "18446744073709551616", 15]) {
    app.here.channelId = id;
    await app.header();
  }
  assert.deepEqual(app.paths, []);
  assert.equal(app.notices.length, 6);
});

test("empty, malformed, mismatched or inaccessible history never navigates", async () => {
  for (const response of [
    reply([]), reply(null), reply([{ ...first, id: "x" }]),
    reply([{ ...first, channel_id: "5" }]), reply(null, 403), reply(null, 429),
    { ok: true, json() { throw new Error("invalid"); } },
  ]) {
    const app = setup(response);
    await app.header();
    assert.deepEqual(app.opened, []);
    assert.equal(app.notices.length, 1);
  }
});

test("invalid channel metadata cannot become a DM link", async () => {
  for (const info of [{ id: channel }, { id: "500", type: 3 }, { id: channel, guild_id: "2/3" }]) {
    const app = setup(reply([first]), reply(info));
    await app.header();
    assert.deepEqual(app.opened, []);
    assert.equal(app.notices.length, 1);
  }
});

test("channel changes, unloads and account switches discard pending reads", async () => {
  for (const change of [a => a.here.channelId = "99", a => a.unload(), a => a.switch()]) {
    const app = setup(reply([first]));
    const request = app.header();
    change(app);
    await request;
    assert.deepEqual(app.opened, []);
    assert.deepEqual(app.paths, [history]);
    assert.deepEqual(app.notices, []);
  }
});

test("a failed lookup releases the busy state", async () => {
  const app = setup(reply(null, 404), reply([{ ...first, guild_id: guild }]));
  await app.header();
  await app.header();
  assert.deepEqual(app.opened, [link]);
  assert.equal(app.notices.length, 1);
});
