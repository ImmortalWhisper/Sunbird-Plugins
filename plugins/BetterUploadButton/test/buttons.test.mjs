import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../BetterUploadButton.js", import.meta.url), "utf8");
function setup({missing = false, fail = false} = {}) {
  const buttons = new Map();
  const timers = [];
  const notices = [];
  const calls = [];
  let unload;
  const api = {
    ui: {
      toast(message) { notices.push(message); },
      addComposerPickerButton: missing ? undefined : (opts) => {
        if (fail && opts.picker === "emoji") throw new Error("unavailable");
        assert.match(opts.icon, /^<svg/);
        assert.ok(!buttons.has(opts.picker));
        buttons.set(opts.picker, opts);
        function remove() { buttons.delete(opts.picker); }
        remove.update = patch => Object.assign(opts, patch);
        return remove;
      },
    },
    sleep(ms) {
      assert.equal(ms, 10000);
      return new Promise(resolve => timers.push(resolve));
    },
    onUnload(fn) { unload = fn; },
  };
  runInNewContext(source, {phoenix: api});
  return {buttons, notices, timers, unload, calls,
    click(name, button) {
      const target = buttons.get(name);
      assert.ok(target);
      if (button === "left") calls.push(name);
      target.onPress({},button);
    },
  };
}

test("stock build displays the missing dependency and registers nothing", () => {
  const s = setup({missing:true});
  assert.equal(s.buttons.size, 0);
  assert.match(s.notices[0], /composer picker API/);
});
test("only the upload action starts present and left click does not expand it", () => {
  const s = setup();
  s.click("upload","left");
  assert.deepEqual([...s.buttons.keys()], ["upload"]);
  assert.deepEqual(s.calls, ["upload"]);
});
test("right click toggles the menu and restores the tint", () => {
  const s = setup();
  s.click("upload","right");
  assert.deepEqual([...s.buttons.keys()], ["upload","gif","emoji"]);
  assert.equal(s.buttons.get("upload").tint, 0xff99aaff);
  s.click("upload","right");
  assert.equal(s.buttons.size, 1);
  assert.equal(s.buttons.get("upload").tint, null);
  assert.deepEqual(s.calls, []);
});
test("choosing any picker collapses the expanded row", () => {
  const s = setup();
  for (const name of ["gif","emoji","upload"]) {
    s.click("upload","right");
    s.click(name,"left");
    assert.equal(s.buttons.size, 1);
  }
  assert.deepEqual(s.calls, ["gif","emoji","upload"]);
});
test("old timeouts cannot close a new menu", async () => {
  const s = setup();
  for (let i=0; i<3; i++) s.click("upload","right");
  s.timers.shift()();
  await Promise.resolve();
  assert.equal(s.buttons.size, 3);
  s.timers.shift()();
  await Promise.resolve();
  assert.equal(s.buttons.size, 1);
});
test("unload and failed registration clean up their buttons", () => {
  const s = setup();
  s.click("upload","right");
  s.unload();
  assert.equal(s.buttons.size, 0);
  const broken = setup({fail:true});
  broken.click("upload","right");
  assert.deepEqual([...broken.buttons.keys()], ["upload"]);
  assert.equal(broken.notices.length, 1);
});
