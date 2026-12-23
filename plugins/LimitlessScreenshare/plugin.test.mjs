import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(process.env.PLUGIN_FILE || "limitless-screenshare.js", "utf8");
const initial = { width: 1280, height: 720, fps: 24 };
const savedKey = "appliedProfile";

function boot({ storage = new Map(), live = {}, platform = "windows" } = {}) {
  const messages = [];
  const writes = [];
  const editor = {};
  let schema, unload;
  const api = live === null ? undefined : {
    setProfile(value) { writes.push(structuredClone(value)); },
    status: () => null,
    stats: async () => null,
    ...live
  };
  const phoenix = {
    platform,
    goLive: api,
    ui: { toast: value => messages.push(value) },
    storage,
    settings: {
      define(spec) {
        schema = spec;
        for (const [key, item] of Object.entries(spec)) {
          if (item.type !== "button") editor[key] = item.default;
        }
        return editor;
      }
    },
    onUnload(fn) { unload = fn; }
  };
  runInNewContext(source, { phoenix }, { timeout: 1000 });
  return {
    api, messages, writes, storage, editor, unload, schema,
    press: key => schema[key].onPress()
  };
}

test("only the go-live grant, initially off, Windows x64", () => {
  assert.deepEqual(source.match(/^\/\/ @permissions .*$/gm), ["// @permissions go-live"]);
  assert.match(source, /^\/\/ @enabled false$/m);
  assert.match(source, /^\/\/ @platform windows-x86_64$/m);
});

test("missing and incompatible hosts stop before registering controls", () => {
  assert.throws(() => boot({ live: null }), /PR #329/);
  assert.throws(() => boot({ platform: "linux" }), /Windows x64/);
  assert.throws(() => boot({ live: { setProfile: undefined } }), /PR #329/);
});

test("inactive at startup and no attempt to clear another plugin on reset or unload", () => {
  const app = boot();
  app.press("check");
  assert.match(app.messages.at(-1), /Discord defaults.*\n.*none/);
  app.press("reset");
  app.unload();
  assert.deepEqual(app.writes, []);
});

test("custom profile requires Apply and only committed values survive reload", () => {
  const app = boot();
  Object.assign(app.editor, { width: 800, height: 600, fps: 22 });
  assert.deepEqual(app.writes, []);
  app.press("apply");
  app.editor.fps = 17;
  const profile = { width: 800, height: 600, fps: 22 };
  assert.deepEqual(app.writes, [profile]);
  app.unload();
  assert.deepEqual(app.writes, [profile, null]);
  const restored = boot({ storage: app.storage });
  assert.deepEqual(restored.writes, [profile]);
  restored.press("reset");
  restored.unload();
  assert.deepEqual(restored.writes, [profile, null]);
  assert.equal(restored.storage.has(savedKey), false);
  assert.deepEqual(boot({ storage: restored.storage }).writes, []);
});

test("all presets send their advertised values even when the custom draft is invalid", () => {
  const app = boot();
  app.editor.width = 5000;
  for (const mode of ["slides", "motion", "compact"]) {
    app.editor.mode = mode;
    app.press("apply");
  }
  assert.deepEqual(app.writes, [
    { width: 1280, height: 720, fps: 10 },
    { width: 960, height: 540, fps: 30 },
    { width: 640, height: 360, fps: 15 }
  ]);
});

test("upper and lower bounds are inclusive", () => {
  const app = boot();
  const min = { width: 160, height: 90, fps: 1 };
  const max = { width: 1280, height: 720, fps: 30 };
  for (const profile of [min, max]) {
    Object.assign(app.editor, profile);
    app.press("apply");
  }
  assert.deepEqual(app.writes, [min, max]);
});

test("invalid input cannot overwrite a working request, including invalid restored profiles", () => {
  const app = boot();
  app.press("apply");
  for (const [key, values] of [
    ["width", [158, 159, 801, 1281, 1282, 800.5, "640", null, {}]],
    ["height", [89, 88, 701, 721, 722, Infinity, "400", undefined, []]],
    ["fps", [0, -1, 30.5, 31, 60, NaN, Infinity, false, 22.5, "24"]]
  ]) {
    for (const value of values) {
      const invalid = { ...initial, [key]: value };
      Object.assign(app.editor, invalid);
      app.press("apply");
      assert.match(app.messages.at(-1), /unchanged/);
      const restored = boot({ storage: new Map([[savedKey, invalid]]) });
      assert.deepEqual(restored.writes, []);
      assert.match(restored.messages.at(-1), /inactive/);
    }
  }
  app.editor.mode = "unknown";
  app.press("apply");
  assert.deepEqual(app.writes, [initial]);
  assert.deepEqual(structuredClone(app.storage.get(savedKey)), initial);
});

test("no unrelated fields from storage reach the encoder", () => {
  const profile = { ...initial, denyCodecs: ["AV1"], maxBitrate: 234, experimentalFps: true };
  const app = boot({ storage: new Map([[savedKey, profile]]) });
  assert.deepEqual(app.writes, [initial]);
});

test("runtime refusal leaves the previous applied profile intact", () => {
  const app = boot();
  app.press("apply");
  app.api.setProfile = () => { throw new Error("unavailable"); };
  app.editor.fps = 15;
  app.press("apply");
  assert.match(app.messages.at(-1), /unchanged.*unavailable/);
  app.press("reset");
  assert.match(app.messages.at(-1), /Could not release/);
  assert.deepEqual(structuredClone(app.storage.get(savedKey)), initial);
  app.press("check");
  assert.match(app.messages.at(-1), /24 FPS/);
});

test("unavailable storage reports session-only operation accurately", () => {
  const fail = () => { throw new Error("read only"); };
  const app = boot({ storage: { get: fail, set: fail, delete: fail } });
  assert.match(app.messages.at(-1), /inactive/);
  app.press("apply");
  assert.match(app.messages.at(-1), /this session/);
  app.press("reset");
  assert.match(app.messages.at(-1), /may return/);
  assert.deepEqual(app.writes, [initial, null]);
});

test("encoder request is distinct from the applied profile", () => {
  const app = boot({ live: { status: () => ({ sent: { width: 640, height: 360, fps: 15 } }) } });
  app.press("apply");
  app.press("check");
  assert.match(app.messages.at(-1), /1280 × 720 at 24 FPS\n.*640 × 360 at 15 FPS/);
  app.api.status = undefined;
  app.press("check");
  assert.match(app.messages.at(-1), /unavailable/);
});

test("live reports handle idle, omitted details, zero, unavailable data and recovery", async () => {
  const app = boot();
  await app.press("stats");
  assert.match(app.messages.at(-1), /No active share/);
  app.api.stats = async () => { throw new Error("unavailable"); };
  await app.press("stats");
  assert.match(app.messages.at(-1), /unavailable/);
  for (const [report, expected] of [
    [{ idle: true }, /Waiting for a viewer/],
    [{ idle: false }, /Resolution unavailable.*Frame rate unavailable/],
    [{ resolution: "1280x720", fps: 0 }, /1280x720.*0\.0 FPS/],
    [{ resolution: "800x600", fps: 23.98 }, /800x600.*24\.0 FPS/]
  ]) {
    app.api.stats = async () => report;
    await app.press("stats");
    assert.match(app.messages.at(-1), expected);
  }
});

test("one live query at a time and no toast after unload", async () => {
  let calls = 0;
  const query = Promise.withResolvers();
  const app = boot({ live: { stats: () => { calls++; return query.promise; } } });
  const pending = app.press("stats");
  await app.press("stats");
  app.unload();
  query.resolve({ resolution: "800x600", fps: 20 });
  await pending;
  assert.equal(calls, 1);
  assert.deepEqual(app.messages, []);
});
