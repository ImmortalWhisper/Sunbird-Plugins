import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setImmediate as flush } from "node:timers/promises";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../new-plugins-manager.js", import.meta.url), "utf8");
const pre = "https://assets.sunbird.tools/prerelease/plugins/index.json";
const stable = "https://assets.sunbird.tools/plugins/index.json";
const registry = "https://plugins.sunbird.tools/index.json";
const entry = (name, platform) => ({ name, platform, description: name + " description" });

// Drive the distributed script only through its public Phoenix callbacks.
function run(storage = new Map()) {
  const catalog = {
    [pre]: [entry("first")],
    [stable]: [entry("stable-first")],
    [registry]: { schema: 1, plugins: [entry("second", ["desktop"])] }
  };
  const calls = [], timers = [], notices = [], sheets = [], toasts = [], warnings = [];
  let schema, unload;
  const prefs = {};
  vm.runInNewContext(source, {
    phoenix: {
      fetch: async (url, opts) => {
        calls.push([url, structuredClone(opts)]);
        const body = await catalog[url];
        if (body === undefined) return { ok: false, status: 503 };
        return { ok: true, text: () => typeof body === "string" ? body : JSON.stringify(body) };
      },
      settings: { define(definition) {
        schema = definition;
        for (const [key, spec] of Object.entries(schema)) prefs[key] = spec.default;
        return prefs;
      } },
      storage: {
        get: key => structuredClone(storage.get(key)),
        set: (key, value) => storage.set(key, structuredClone(value))
      },
      onUnload(fn) { unload = fn; },
      sleep: ms => new Promise(resolve => timers.push({ ms, resolve })),
      log: { warn: message => warnings.push(message) },
      ui: {
        notify(options) { notices.push(options); return () => {}; },
        toast(message) { toasts.push(message); },
        async showSheet(options) { sheets.push(options); return 0; }
      }
    }
  }, { timeout: 2000 });
  return {
    calls, catalog, notices, sheets, prefs, storage, toasts, warnings, unload,
    state: () => storage.get("catalog-v1-" + prefs.channel),
    check: () => { schema.check.onPress(); return flush(); },
    recent: () => schema.recent.onPress(),
    tick: ms => {
      const timer = timers.shift();
      assert.equal(timer?.ms, ms);
      timer.resolve();
      return flush();
    }
  };
}

test("a quiet baseline survives restart and records both official sources", async () => {
  const app = run();
  assert.equal(app.calls.length, 0);
  await app.tick(15000);
  assert.deepEqual(app.calls, [[pre, { redirectHosts: [] }], [registry, { redirectHosts: [] }]]);
  assert.deepEqual(app.state().seen, ["first", "second"]);
  assert.equal(app.notices.length + app.toasts.length, 0);
  app.unload();
  const restarted = run(app.storage);
  restarted.catalog[pre].push(entry("new-one", "windows"));
  restarted.catalog[registry].plugins.push(entry("new-two"));
  await restarted.tick(15000);
  assert.equal(restarted.notices.length, 1);
  assert.equal(restarted.notices[0].body, "new-one, new-two");
  restarted.notices[0].onPress();
  assert.match(restarted.sheets[0].text, /new-two description/);
  await restarted.tick(3600000);
  assert.equal(restarted.notices.length, 1);
});

test("versions, duplicate releases, reordering, removals and returns are quiet", async () => {
  const app = run();
  await app.check();
  app.catalog[registry].plugins.push({ ...entry("second"), version: "2.0.0" });
  app.catalog[registry].plugins.reverse();
  app.catalog[pre] = [entry("second")];
  await app.check();
  app.catalog[registry].plugins.push(entry("first"));
  await app.check();
  assert.equal(app.notices.length, 0);
  assert.equal(app.toasts.at(-1), "No new plugins.");
});

test("registry ownership overrides bundled copies and Windows x64 filters apply", async () => {
  const app = run();
  await app.check();
  app.catalog[pre].push(entry("shadowed"), entry("all"), entry("windows", "windows"),
    entry("mac", ["macos", "ios"]), entry("arm", "windows-arm64"), entry("x86", "windows-x86"));
  app.catalog[registry].plugins.push(entry("shadowed", "mobile"), entry("all", ["desktop"]),
    entry("only64", ["linux", "windows-x86_64"]), entry("only32", "windows-i686"));
  await app.check();
  assert.deepEqual(app.state().recent.map(item => item.name), ["windows", "x86", "all", "only64"]);
  assert.equal(app.notices[0].body, "windows, x86, all and 1 more");
  app.catalog[registry].plugins.push(entry("shadowed", "desktop"));
  await app.check();
  assert.equal(app.notices[1].body, "shadowed");
});

test("a failed first check or malformed update cannot replace saved state", async () => {
  const app = run();
  const valid = app.catalog[registry];
  delete app.catalog[registry];
  await app.check();
  assert.equal(app.state(), undefined);
  app.catalog[registry] = valid;
  await app.check();
  const baseline = app.state();
  app.catalog[pre].push(entry("appeared-during-failure"));
  for (const bad of ["not json", { schema: 1, plugins: [] }, { schema: 2, plugins: [entry("new")] },
    { schema: 1, plugins: [entry("../bad")] }, { schema: 1, plugins: [entry("weird", 4)] }]) {
    app.catalog[registry] = bad;
    await app.check();
    assert.deepEqual(app.state(), baseline);
    assert.equal(app.notices.length, 0);
  }
  app.catalog[registry] = valid;
  await app.check();
  assert.equal(app.notices[0].body, "appeared-during-failure");
  assert.equal(app.warnings.length, 6);
});

test("channels keep separate baselines and a stale response is discarded", async () => {
  const app = run();
  const pending = app.check();
  app.prefs.channel = "stable";
  await pending;
  assert.equal(app.storage.size, 0);
  await app.check();
  assert.deepEqual(app.state().seen, ["stable-first", "second"]);
  app.prefs.channel = "prerelease";
  await app.check();
  assert.deepEqual(app.state().seen, ["first", "second"]);
  assert.equal(app.notices.length, 0);
  assert.equal(app.storage.size, 2);
});

test("manual mode, overlapping checks and disabling the plugin", async () => {
  const app = run();
  app.prefs.automatic = false;
  await app.tick(15000);
  await app.tick(3600000);
  assert.equal(app.calls.length, 0);
  await Promise.all([app.check(), app.check()]);
  assert.equal(app.calls.length, 2);
  assert.match(app.toasts[0], /already running/);
  app.catalog[pre].push(entry("too-late"));
  const pending = app.check();
  app.unload();
  await pending;
  await app.tick(3600000);
  assert.equal(app.calls.length, 4);
  assert.equal(app.notices.length, 0);
  assert.deepEqual(app.state().seen, ["first", "second"]);
});

test("large batches produce one summary, with capped history and persistent deduplication", async () => {
  const app = run();
  app.recent();
  assert.match(app.toasts[0], /Check now/);
  await app.check();
  for (let i = 0; i < 60; i++) app.catalog[pre].push(entry("plugin-" + i));
  await app.check();
  await app.check();
  assert.equal(app.notices.length, 1);
  assert.equal(app.state().recent.length, 50);
  assert.equal(app.state().seen.length, 62);
  app.recent();
  assert.match(app.sheets[0].text, /plugin-49 description/);
});

test("official public catalog schemas", { skip: !process.env.CHECK_PUBLIC_CATALOG }, async () => {
  const app = run();
  await Promise.all([registry, stable, pre].map(async url => {
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
    assert.equal(response.ok, true);
    app.catalog[url] = await response.text();
  }));
  for (const channel of ["stable", "prerelease"]) {
    app.prefs.channel = channel;
    await app.check();
    assert.ok(app.state()?.seen.length > 0);
    console.log(channel, app.state().seen.length, "Windows catalog entries");
  }
  assert.equal(app.warnings.length, 0);
});
