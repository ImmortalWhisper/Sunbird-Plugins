import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const plugin = readFileSync(process.env.IMAGE_FILENAME_FILE ?? new URL("./ImageFilename.js", import.meta.url), "utf8");

function load(hover = false) {
  const state = { mounted: 0, pages: [], copies: [], notices: [], cleanups: [] };
  const ui = {
    addMessageAction(action) { state.action = action; },
    openPage(page) { state.pages.push(page); },
    toast(text) { state.notices.push(text); },
    copy(text) { state.copies.push(text); },
  };
  if (hover) ui.showImageFilenames = () => {
    state.mounted++;
    return () => state.mounted--;
  };
  runInNewContext(plugin, { phoenix: { ui, onUnload(fn) { state.cleanups.push(fn); } } });
  return state;
}

test("stock menu shows full filenames and copies only on a button press", () => {
  const state = load();
  assert.equal(state.action.label, "Image filenames");
  const ctx = { message: { attachments: [
    { filename: "🌙 night.PNG", content_type: "image/png" },
    { filename: "loop.gif" },
    { filename: "clip.mp4" },
    { filename: "wrong.jpg", content_type: "text/plain" }
  ] } };
  assert.equal(state.action.visible(ctx), true);
  state.action.onPress(ctx);
  const [{ sections }] = state.pages;
  assert.equal(sections[0].text, "🌙 night.PNG\nloop.gif");
  assert.equal(state.copies.length, 0);
  sections[1].buttons[0].onPress();
  assert.deepEqual(state.copies, ["🌙 night.PNG\nloop.gif"]);
});

test("GIF and embed URLs contribute decoded basenames only", () => {
  const state = load();
  state.action.onPress({ message: { embeds: [
    { type: "gifv", url: "https://example.org/id", thumbnail: { url: "https://example.org/%E2%98%83+1.gif?x=1#f" } },
    { type: "image", url: "https://example.org/cat%20nap.avif" },
    { image: { url: "https://example.org/p%20q.jpg#x" } },
    { image: { url: "https://example.org/%XX.png" } },
    { image: { url: "https://example.org/bad%2Fname.png" } },
    { image: { url: "https://example.org/%53POILER_cat.png" } },
    { type: "image", url: "https://example.org/path?fake.png" }
  ] } });
  assert.equal(state.pages[0].sections[0].text, "☃+1.gif\ncat nap.avif\np q.jpg");
});

test("hidden, invalid and spoofed filenames do not surface", () => {
  const { action } = load();
  for (const filename of ["SPOILER_secret.gif", "a\nb.png", ".jpg", "a\u202eb.jpg", "../x.png", "a".repeat(1025) + ".png"]) {
    assert.equal(action.visible({ message: { attachments: [{ filename }] } }), false);
  }
  assert.equal(action.visible({ message: { attachments: [{ filename: "spoiler.png", is_spoiler: true }] } }), false);
  const embeds = [{ type: "image", url: "https://example.org/secret.png" }];
  assert.equal(action.visible({ message: { content: "||hidden||", embeds } }), false);
  assert.equal(action.visible({ message: { flags: 4, embeds } }), false);
});

test("missing message data is safe, including a message lost after opening the menu", () => {
  const state = load();
  assert.equal(state.action.visible({}), false);
  state.action.onPress({});
  assert.equal(state.pages.length, 0);
  assert.equal(state.notices.length, 1);
});

test("a capable runtime gets one hover registration and releases it at unload", () => {
  const state = load(true);
  assert.equal(state.mounted, 1);
  assert.equal(state.action.visible({ message: { attachments: [{ filename: "a.jpg" }] } }), true);
  state.cleanups.forEach(fn => fn());
  assert.equal(state.mounted, 0);
});
