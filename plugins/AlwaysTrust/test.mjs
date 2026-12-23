import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const plugin = new Function("phoenix", readFileSync(process.argv[2] || "AlwaysTrust.js", "utf8"));

function setup(storage = new Map()) {
    const app = {
        id: "100", storage, prompts: [], choices: [], opened: [],
        press: (url, id = app.id) => app.action.onPress({ message: { content: url }, currentUserId: id }),
        visible: url => app.action.visible({ message: { content: url } })
    };
    plugin({
        storage, here: () => ({ userId: app.id }),
        ui: {
            addMessageAction: action => { app.action = action; },
            openUrl: url => app.opened.push(url),
            choose: opts => { app.prompts.push(opts); return app.choices.shift() ?? -1; },
            toast() {}
        },
        settings: { define: schema => { app.schema = schema; } },
        onUnload: fn => { app.unload = fn; }
    });
    return app;
}

const url = "https://docs.example.com/help#intro";
test("allow a single unmasked HTTPS page, exclude ambiguous links and files", async () => {
    const app = setup();
    assert.ok(app.visible(url));
    assert.ok(app.visible("  https://a.example.org/hello-world/  "));
    for (const raw of [
        null, undefined, {}, "http://example.com", "https://example.com:443/",
        "https://a.localhost", "https://127.0.0.1", "https://a.0x01", "https://localhost",
        "https://example.com./", "https://-a.com", "https://a..com", "https://xn--name.com",
        "[safe](" + url + ")", url + " " + url, "https://user@foo.com", "https://foo.com\\@bar.com",
        "https://foo.com/file.exe", "https://foo.com/%2e", "https://foo.com/?next=bar",
        "https://foo.com//evil", "https://foo.com/abc\u202e", "https://example.com/../foo",
        "https://example.com/" + "a".repeat(520)
    ]) {
        assert.equal(app.visible(raw), false, String(raw));
        await app.press(raw);
    }
    assert.deepEqual(app.prompts, []);
    assert.deepEqual(app.opened, []);
});

test("cancel, dismissal and one-time open never add a site", async () => {
    const app = setup();
    app.choices.push(1, -1, 0);
    for (let i = 0; i < 3; i++) await app.press(url);
    assert.deepEqual(app.opened, [url]);
    assert.equal(app.storage.size, 0);
    assert.ok(app.prompts[0].message.includes(url));
});

test("approval survives restart for that exact host only and expires", async () => {
    const app = setup();
    app.choices.push(2);
    await app.press(url);
    assert.ok(!JSON.stringify([...app.storage]).includes("/help"));
    const next = setup(app.storage);
    await next.press("https://DOCS.example.com/elsewhere");
    assert.equal(next.prompts.length, 0);
    assert.deepEqual(next.opened, ["https://docs.example.com/elsewhere"]);
    for (const host of ["a.docs.example.com", "example.com", "docs.example.com.evil.org"]) {
        await next.press("https://" + host);
    }
    next.id = "200";
    await next.press(url);
    assert.equal(next.prompts.length, 4);
    next.id = "100";
    next.storage.get("sites-v1-100")[0].until = Date.now() - 1;
    await next.press(url);
    assert.equal(next.prompts.length, 5);
});

test("can revoke one or all saved sites", async () => {
    const app = setup();
    app.choices.push(2, 2, 0, 0, -1, 0);
    await app.press(url);
    await app.press("https://example.org");
    await app.schema.manage.onPress();
    await app.press(url);
    assert.equal(app.storage.get("sites-v1-100").length, 1);
    await app.schema.clear.onPress();
    assert.equal(app.storage.size, 0);
    assert.equal(app.opened.length, 2);
});

test("no approval across unknown accounts, switch or unload", async () => {
    const app = setup();
    app.choices.push(2, 2, 2);
    await app.press(url, null);
    assert.equal(app.prompts[0].options.length, 2);
    const first = app.press(url);
    app.id = "200";
    await first;
    const second = app.press(url);
    app.unload();
    await second;
    assert.equal(app.storage.size, 0);
    assert.deepEqual(app.opened, []);
});

test("malformed stored approvals do not match", async () => {
    const app = setup();
    app.storage.set("sites-v1-100", [null, { host: "*.example.com" }, { host: "docs.example.com", until: Infinity }]);
    await app.press(url);
    assert.equal(app.prompts.length, 1);
    assert.deepEqual(app.opened, []);
});
