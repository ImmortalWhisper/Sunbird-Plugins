// Engine smoke test. Simulates Sunbird callbacks entirely in a standalone QuickJS VM.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getQuickJS } from "quickjs-emscripten";

const file = process.argv[2] || "dist/BetterMutualServers.js";
const engine = await getQuickJS();
const vm = engine.newContext();
function run(code) {
  const result = vm.unwrapResult(vm.evalCode(code));
  try {
    return vm.dump(result);
  } finally {
    result.dispose();
  }
}
function flush() {
  vm.unwrapResult(vm.runtime.executePendingJobs());
}

try {
  run(`
    let action, panel;
    const profile = { mutual_guilds: [{ id: "888" }] };
    const member = { roles: ["77"], joined_at: "2025-02-28T09:12:55.123456+00:00" };
    const guild = { id: "888", name: "Test guild", roles: [{ id: "77", name: "Engineer" }] };
    const replies = [profile, member, guild];
    const phoenix = {
      ui: {
        addMenuAction(a) { action = a },
        openPage(view) {
          panel = { ...view, replaceSections(next) { Object.assign(panel, next); return true; } };
          return panel;
        }
      },
      stores: { async sql() { throw new Error("cache offline") } },
      discord: { async get() { return { ok: true, json: () => replies.shift() } } },
      onAccountSwitch() {}, onUnload() {}
    };
  `);
  run(readFileSync(file, "utf8"));
  run('action.onPress({ id: "123", currentUserId: "456" })');
  flush();
  assert.match(run("JSON.stringify(panel.sections)"), /Load member details/);
  run('panel.sections.find(s => s.type === "buttons").buttons[0].onPress()');
  flush();
  assert.match(run("JSON.stringify(panel.sections)"), /Test guild.*Feb 28, 2025.*@Engineer/);
  console.log("QuickJS passed the no-cache member lookup");
} finally {
  vm.dispose();
}
