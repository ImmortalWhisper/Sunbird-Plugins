import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const source = readFileSync(new URL("./FriendsSince.js", import.meta.url), "utf8");
function run(mode) {
  const calls = [], warnings = [];
  const ui = {toast: msg => warnings.push(msg)};
  if (mode !== "old") ui.setProfileCardLayout = options => {
    calls.push({...options});
    return mode === "ready";
  };
  let unload;
  runInNewContext(source, {phoenix: {ui, onUnload(fn) {unload = fn;}}});
  return {calls, warnings, unload};
}
test("uses Discord's friendship field and releases its layout on disable", () => {
  const app = run("ready");
  assert.deepEqual(app.calls, [{inlineDates: true}]);
  assert.equal(app.warnings.length, 0);
  app.unload();
  assert.deepEqual(app.calls.at(-1), {});
});
for (const mode of ["old", "unavailable"]) test(mode + " leaves dates unchanged", () => {
  const app = run(mode);
  assert.equal(app.warnings.length, 1);
  assert.equal(app.unload, undefined);
});
test("no duplicate sidebar labels, relationship cache, theme replacement or custom date parsing", () => {
  assert.doesNotMatch(source, /addMemberDecoration|addMenuAction|\.stores|\.gateway|setCss|new Date|@permissions/);
});
