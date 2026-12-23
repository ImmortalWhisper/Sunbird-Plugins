import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const plugin = new Function("phoenix", readFileSync(process.argv[2] || "OpenInApp.js", "utf8"));
const page = "https://open.spotify.com/album/example";
const other = "https://t.me/example";

function setup(allowed = true) {
    const app = {
        choices: [], prompts: [], launches: [], notices: [], settings: {}, loads: 0, result: "sent",
        press: content => app.action.onPress({ message: { content } }),
        visible: content => app.action.visible({ message: { content } })
    };
    plugin({
        settings: {
            define(schema) {
                app.schema = schema;
                for (const [key, value] of Object.entries(schema)) app.settings[key] = value.default;
                return app.settings;
            }
        },
        native: allowed ? {
            load(url, hash) {
                assert.ok(url.endsWith("/Sunbird-Plugins/releases/download/windows-2026.12.22/OpenInApp.dll"));
                assert.match(hash, /^[0-9a-f]{64}$/);
                app.loads++;
                return 0;
            },
            call(id, operation, url) {
                assert.equal(id, 0);
                if (operation === "preview") {
                    return url === page ? "spotify:album:example" : url === other ? "tg://resolve?domain=example" : "";
                }
                if (operation === "launch") {
                    app.launches.push(url);
                    return "queued";
                }
                if (operation === "status") return app.result;
                throw Error("Unexpected operation");
            }
        } : undefined,
        ui: {
            addMessageAction(action) { app.action = action; },
            choose(options) { app.prompts.push(options); return app.choices.shift() ?? -1; },
            toast(text) { app.notices.push(text); }
        },
        onUnload(fn) { app.unload = fn; },
        sleep() {}
    });
    return app;
}

test("native refusal leaves menu unavailable", () => {
    const app = setup(false);
    assert.equal(app.action, undefined);
    assert.equal(app.schema.unavailable.type, "notice");
});

test("menu sees only allowlisted visible URLs and respects app switches", async () => {
    const app = setup();
    assert.ok(app.visible("Listen " + page));
    for (const content of [undefined, null, "...", "[hidden](" + page + ")", "https://open.spotify.com.evil/album/example",
        "https://bad@open.spotify.com/album/example", "http://t.me/example", "https://spotify.link/test",
        "https://t.me:443/example", "tg://resolve?domain=example"]) {
        assert.equal(app.visible(content), false);
    }
    app.settings.open_spotify_com = false;
    assert.equal(app.visible(page), false);
    await app.press(page);
    assert.equal(app.loads, 0);
});

test("a handoff needs explicit consent, ignores tracking, and reuses library id zero", async () => {
    const app = setup();
    app.choices.push(1, -1, 0);
    for (let i = 0; i < 3; i++) await app.press(page + "?si=ignored");
    assert.equal(app.loads, 1);
    assert.deepEqual(app.launches, [page]);
    assert.ok(app.prompts.every(item => item.message.includes("spotify:album:example") && !item.message.includes("ignored")));
});

test("multiple links are deduplicated and individually selected before confirmation", async () => {
    const app = setup();
    app.choices.push(1, 0);
    await app.press([page, page, other].join(" "));
    assert.deepEqual(app.prompts[0].options, [page, other]);
    assert.deepEqual(app.launches, [other]);
});

test("unsupported page, failed handoff and timeout are visible", async () => {
    const app = setup();
    await app.press("https://t.me/a/b/c");
    assert.match(app.notices[0], /does not support/);
    app.choices.push(0, 0);
    app.result = "failed";
    await app.press(page);
    assert.match(app.notices[1], /could not open/);
    app.result = "busy";
    await app.press(other);
    assert.match(app.notices[2], /not confirmed/);
});

test("unload cancels an outstanding approval", async () => {
    const app = setup();
    app.choices.push(0);
    const press = app.press(page);
    await Promise.resolve();
    app.unload();
    await press;
    assert.deepEqual(app.launches, []);
});
