import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import test from "node:test";
import vm from "node:vm";

const js = readFileSync("picture-in-picture.js", "utf8");
const url = "https://cdn.discordapp.com/attachments/1/2/clip.mp4?ex=1&hm=2";
const clip = { filename: "clip.mp4", url, content_type: "video/mp4" };
const ctx = (...attachments) => ({ message: { attachments } });

function setup({ choices = [], load = async () => 4, reject = false } = {}) {
  const state = { calls: [], loads: [], menus: [], alerts: [] };
  const phoenix = {
    ui: {
      addMessageAction: action => state.action = action,
      choose: async options => { state.menus.push(options); return choices.shift(); },
      toast: text => state.alerts.push(text),
    },
    native: reject ? undefined : {
      load: (...args) => { state.loads.push(args); return load(); },
      call: (...args) => { state.calls.push(args); return "ok"; },
    },
    onAccountSwitch: fn => state.switchAccount = fn,
    onUnload: fn => state.unload = fn,
  };
  vm.runInNewContext(js, { phoenix });
  return state;
}

test("only accepts supported Discord attachment links", () => {
  const { visible } = setup().action;
  assert(!visible({}));
  assert(!visible(ctx()));
  assert(visible(ctx(clip)));
  assert(visible(ctx({ ...clip, url: "", proxy_url: url.replace("cdn.discordapp.com", "media.discordapp.net") })));
  assert(!visible(ctx({ ...clip, content_type: "image/jpeg" })));
  for (const bad of ["file:///a.mp4", "https://cdn.discordapp.com.fake/attachments/a.mp4",
    "http://cdn.discordapp.com/attachments/a.mp4", url.replace("mp4", "html"),
    url.replace("clip", "../clip"), url + "#xyz", url + "\u0000", url + "x".repeat(4096)]) {
    assert(!visible(ctx({ ...clip, url: bad })));
  }
});

test("native library pin matches the build and the whole selected URL is preserved", async () => {
  const s = setup();
  await s.action.onPress(ctx(clip));
  await s.action.onPress(ctx(clip));
  assert.deepEqual(s.loads, [[
    "https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/pip.dll",
    createHash("sha256").update(readFileSync("dist/pip.dll")).digest("hex"),
  ]]);
  assert.deepEqual(s.calls, [[4, "play_video", url], [4, "play_video", url]]);
  s.switchAccount();
  await Promise.resolve();
  assert.deepEqual(s.calls.at(-1), [4, "close_video"]);
});

test("selection, cancellation and spoiler confirmation", async () => {
  const second = { ...clip, filename: "SPOILER_example.mp4", url: url.replace("clip", "other") };
  const s = setup({ choices: [-1, 1, 1, 1, 0] });
  for (let i = 0; i < 3; ++i) await s.action.onPress(ctx(clip, clip, second));
  assert.equal(s.menus[0].options.length, 2);
  assert(!s.menus[0].options[1].includes("example"));
  assert.deepEqual(s.calls, [[4, "play_video", second.url]]);
});

test("failed load can retry and no link appears in errors", async () => {
  let count = 0;
  const s = setup({ load: async () => { if (++count === 1) throw Error(url); return 0; } });
  await s.action.onPress(ctx(clip));
  assert.equal(s.alerts.length, 1);
  assert(!s.alerts[0].includes(url));
  await s.action.onPress(ctx(clip));
  assert.deepEqual(s.calls, [[0, "play_video", url]]);
  const refused = setup({ reject: true });
  await refused.action.onPress(ctx(clip));
  assert.equal(refused.alerts.length, 1);
});

test("a late native load cannot play after unloading or switching accounts", async () => {
  for (const cancel of ["unload", "switchAccount"]) {
    const ready = Promise.withResolvers();
    const s = setup({ load: () => ready.promise });
    const attempt = s.action.onPress(ctx(clip));
    s[cancel]();
    ready.resolve(0);
    await attempt;
    assert(!s.calls.some(call => call[1] === "play_video"));
  }
});
