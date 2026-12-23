const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const source = require("node:fs").readFileSync(__dirname + "/voice-message-transcriber.js", "utf8");

const url = "https://cdn.discordapp.com/attachments/123/456/voice-message.ogg?ex=a&is=b&hm=c&";
const context = {
  messageId: "789",
  message: {
    flags: 8192, id: "789", channel_id: "123",
    attachments: [{id: "456", size: 4096, url}],
  },
};
const response = (status, body) => ({ status, ok: status >= 200 && status < 300, text: () => body });
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture({pairing = "a".repeat(48), transport, choice = 1} = {}) {
  const state = {calls: [], timers: [], sheets: [], toasts: [], copies: []};
  const replies = [response(200, pairing.slice(24)), response(202, "b".repeat(32)),
                   response(202, ""), response(200, "  Hello, world.  ")];
  vm.runInNewContext(source, {phoenix: {
    settings: {define: () => ({pairing, language: "EN"})},
    onAccountSwitch: fn => state.switch = fn,
    onUnload: fn => state.unload = fn,
    ui: {
      addMessageAction: action => state.action = action,
      toast: text => state.toasts.push(text),
      showSheet: async sheet => { state.sheets.push(sheet); return choice; },
      copy: text => state.copies.push(text),
    },
    fetch: async (path, init) => {
      state.calls.push({path, ...init});
      return transport ? transport(path, init) : replies.shift();
    },
    sleep: async ms => {
      state.timers.push(ms);
      if (process.argv.includes("--inference") && transport)
        await new Promise(resolve => setTimeout(resolve, ms));
    },
  }});
  return state;
}

test("does nothing until a selected voice message is pressed", async () => {
  const f = fixture();
  assert.equal(f.action.visible(context), true);
  const change = patch => ({...context, message: {...context.message, ...patch}});
  assert.equal(f.action.visible(change({flags: 0})), false);
  assert.equal(f.action.visible(change({channel_id: "321"})), false);
  assert.equal(f.action.visible({}), false);
  for (const other of [url.replace(".com/", ".com.example/"), url.replace("456", "999"),
                       url.replace("ogg", "wav"), url.replace("https:", "http:"), "file:///x.ogg"]) {
    const bad = change({attachments: [{id: "456", url: other}]});
    assert.equal(f.action.visible(bad), false);
    f.action.onPress(bad);
  }
  await tick();
  assert.equal(f.calls.length, 0);
});

test("paired loopback only, bounded polling, explicit copy and duplicate suppression", async () => {
  const f = fixture({choice: 0});
  f.action.onPress(context);
  f.action.onPress(context);
  await tick();
  assert.deepEqual(f.calls.map(c => c.path), ["/ready", "/start", "/result", "/result"]
    .map(path => "http://127.0.0.1:48962" + path));
  for (const call of f.calls) {
    assert.equal(call.method, "POST");
    assert.equal(call.redirectHosts.length, 0);
  }
  assert.equal(f.calls[1].body.url, url);
  assert.equal(f.calls[1].body.language, "en");
  assert.deepEqual(f.timers, [1000, 1000]);
  assert.deepEqual(f.copies, ["Hello, world."]);
  assert.equal(f.sheets.length, 1);
});

test("missing or mismatched pairing withholds URL", async () => {
  const first = fixture({pairing: ""});
  first.action.onPress(context);
  const second = fixture({transport: () => response(200, "wrong server")});
  second.action.onPress(context);
  await tick();
  assert.equal(first.calls.length, 0);
  assert.equal(second.calls.length, 1);
  assert.equal(JSON.stringify(second.calls).includes(url), false);
});

test("closing transcript never copies; account switch discards pending result", async () => {
  const first = fixture();
  first.action.onPress(context);
  await tick();
  assert.equal(first.sheets.length, 1);
  assert.equal(first.copies.length, 0);
  const second = fixture();
  second.action.onPress(context);
  second.switch();
  await tick();
  assert.equal(second.calls.length, 1);
  assert.equal(second.sheets.length, 0);
});

if (process.argv.includes("--inference")) {
  test("local HTTP server and real CPU Whisper transcribe generated speech", async () => {
    const [pairing, port] = require("node:fs").readFileSync(0, "utf8").split(" ");
    const f = fixture({pairing, transport: async (path, init) => {
      const local = new URL(path);
      assert.equal(local.origin, "http://127.0.0.1:48962");
      local.port = port;
      const reply = await fetch(local, {
        method: init.method, redirect: "error",
        headers: {...init.headers, "Content-Type": "application/json"},
        body: JSON.stringify(init.body),
      });
      return response(reply.status, await reply.text());
    }});
    f.action.onPress(context);
    for (let t = 0; !f.sheets.length && t < 600 && f.toasts.length < 2; ++t)
      await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(f.sheets.length, 1, JSON.stringify(f.toasts));
    assert.match(f.sheets[0].text, /tomorrow morning/i);
    assert.match(f.sheets[0].text, /thank you/i);
  });
}
