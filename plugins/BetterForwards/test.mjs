import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { DatabaseSync } from "node:sqlite";

const code = readFileSync(new URL("./BetterForwards.js", import.meta.url), "utf8");
const user = "111111111111111111", guild = "222222222222222222", from = "333333333333333333";
const to = "444444444444444444", id = "555555555555555555", file = "666666666666666666";
const pad = id => id.padStart(20, "0");

function fixture(t) {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    db.exec("CREATE TABLE channels (k TEXT PRIMARY KEY, v BLOB); CREATE TABLE users (k TEXT PRIMARY KEY, v BLOB);");
    const app = {
        actions: [], posts: [], reads: [], toasts: [], copied: [], stays: 0, status: 200,
        view: { channelId: from, userId: user },
        message: {
            type: 0, id, channel_id: from, flags: 0, author: { id: user }, content: "Example",
            attachments: [{ id: file, filename: "map.pdf" }, { id: user, filename: "notes.txt" }],
            embeds: [{ title: "First" }, { title: "Second" }, { title: "Last" }],
        },
        sections: [],
        putChannel(value) {
            db.prepare("INSERT OR REPLACE INTO channels VALUES (?, ?)")
                .run(pad(guild) + ":" + pad(value.id), Buffer.from(JSON.stringify(value)));
        },
        open() { return app.actions[0].onPress(app.ctx); },
        button(label) {
            const found = app.sections.flatMap(section => section.buttons || []).find(b => b.label === label);
            assert.ok(found, "missing button " + label);
            return found.onPress;
        },
        press(label) { return app.button(label)(); },
        toggle(title) {
            const section = app.sections.find(row => row.title === title);
            assert.ok(section, "missing switch " + title);
            section.onToggle(!section.value);
        },
    };
    app.ctx = { channelId: from, currentUserId: user, messageId: id, message: app.message };
    for (const channel of [from, to])
        app.putChannel({ id: channel, type: 0, guild_id: guild, name: channel === from ? "source" : "garden", nsfw: false });
    runInNewContext(code, { phoenix: {
        settings: { define(schema) {
            app.schema = schema;
            return app.settings = Object.fromEntries(Object.entries(schema).map(([k, spec]) => [k, spec.default]));
        } },
        here: () => app.view,
        onAccountSwitch: cb => { app.switchAccount = cb; },
        onUnload: cb => { app.unload = cb; },
        stores: { sql: async (q, ...args) => db.prepare(q).all(...args) },
        discord: {
            async get(path) {
                app.reads.push(path);
                await app.onRead?.();
                return { ok: !app.denied, json: () => [app.message] };
            },
            async post(path, body) {
                app.posts.push({ path, body: JSON.parse(JSON.stringify(body)) });
                if (app.fail) throw Error("offline");
                return { status: app.status, ok: app.status === 200 };
            },
        },
        ui: {
            toast: text => app.toasts.push(text),
            copy: text => app.copied.push(text),
            stayAfterForward() { app.stays++; return () => app.stays--; },
            addMessageAction: spec => app.actions.push(spec),
            showFloatingPanel(spec) {
                app.sections = spec.sections;
                app.close = spec.onClose;
                return {
                    update(next) { app.sections = next.sections; return true; },
                    close() { app.sections = []; return true; },
                };
            },
        },
    } });
    return app;
}

test("a full same-channel forward requires confirmation and submits only a reference", async t => {
    const a = fixture(t);
    assert.equal(a.actions[0].visible(a.ctx), true);
    await a.open();
    await a.press("Review destination");
    assert.match(a.sections[0].title, /same channel/);
    assert.equal(a.posts.length, 0);
    await a.press("Forward once");
    assert.deepEqual(a.posts, [{ path: "/channels/" + from + "/messages", body: {
        message_reference: { type: 1, channel_id: from, message_id: id, fail_if_not_exists: true },
        allowed_mentions: { parse: [] },
    } }]);
    assert.deepEqual(a.reads, Array(2).fill("/channels/" + from + "/messages?around=" + id + "&limit=1"));
    assert.equal(a.sections.length, 0);
});

test("review a new channel with silent delivery and sorted media choices", async t => {
    const a = fixture(t);
    await a.open();
    a.toggle("Choose files and embeds only");
    a.toggle("File · map.pdf");
    a.toggle("Embed 3 · Last");
    a.toggle("Embed 1 · First");
    a.toggle("Send silently");
    a.view.channelId = to;
    await a.press("Review destination");
    assert.match(a.sections[0].text, /garden/);
    assert.match(a.sections[0].text, new RegExp(to));
    assert.doesNotMatch(a.sections[1].text, /Example|notes|Second/);
    const send = a.button("Forward once");
    await Promise.all([send(), send()]);
    assert.equal(a.posts.length, 1);
    const [post] = a.posts;
    assert.equal(post.path, "/channels/" + to + "/messages");
    assert.equal(post.body.flags, 4096);
    assert.deepEqual(post.body.message_reference.forward_only, { attachment_ids: [file], embed_indices: [0, 2] });
});

test("empty media selection cannot fall back to sending the whole message", async t => {
    const a = fixture(t);
    await a.open();
    a.toggle("Choose files and embeds only");
    await a.press("Review destination");
    assert.match(a.toasts.at(-1), /Select at least one/);
    assert.equal(a.posts.length, 0);
});

test("Back preserves choices and Cancel invalidates a previous confirmation", async t => {
    const a = fixture(t);
    a.settings.silent = true;
    await a.open();
    await a.press("Review destination");
    const old = a.button("Forward once");
    a.press("Back");
    assert.ok(a.sections.find(row => row.title === "Send silently").value);
    a.press("Cancel");
    await old();
    assert.equal(a.posts.length, 0);
});

test("navigation after review forces a new review", async t => {
    const a = fixture(t);
    await a.open();
    await a.press("Review destination");
    a.view.channelId = to;
    await a.press("Forward once");
    assert.match(a.toasts.at(-1), /channel changed/);
    assert.equal(a.posts.length, 0);
    assert.ok(a.button("Review destination"));
});

test("closing or switching account during the final read prevents submission", async t => {
    const a = fixture(t);
    for (const interrupt of [() => a.close(), () => a.switchAccount()]) {
        await a.open();
        await a.press("Review destination");
        a.onRead = interrupt;
        await a.press("Forward once");
        a.onRead = undefined;
    }
    assert.equal(a.posts.length, 0);
});

test("a changed source, missing source or lost access aborts", async t => {
    const a = fixture(t);
    for (const mutate of [() => a.message.embeds.reverse(), () => a.denied = true, () => a.message.id = user]) {
        a.denied = false;
        await a.open();
        await a.press("Review destination");
        mutate();
        await a.press("Forward once");
        assert.match(a.toasts.at(-1), /changed or unavailable/);
    }
    assert.equal(a.posts.length, 0);
});

test("HTTP errors and transport failures never retry or repost text", async t => {
    const a = fixture(t);
    for (const status of [403, 429, 0]) {
        await a.open();
        await a.press("Review destination");
        a.status = status;
        a.fail = !status;
        await a.press("Forward once");
        assert.match(a.toasts.at(-1), /Check the destination/);
    }
    assert.equal(a.posts.length, 3);
    assert.ok(a.posts.every(({ body }) => !("content" in body)));
});

test("age-restricted and unavailable channels fail closed", async t => {
    const a = fixture(t);
    a.putChannel({ id: to, nsfw: true, type: 0 });
    await a.open();
    for (const dest of [to, id]) {
        a.view.channelId = dest;
        await a.press("Review destination");
        assert.match(a.toasts.at(-1), /destination is unavailable/);
    }
    a.view.channelId = from;
    a.putChannel({ id: from, nsfw: true, type: 0 });
    await a.open();
    assert.equal(a.reads.length, 1);
    assert.equal(a.posts.length, 0);
});

test("skips unsupported messages and copies a validated original link for forwards", t => {
    const a = fixture(t);
    for (const extra of [{ poll: {} }, { flags: 64 }, { components: [{}] }, { type: 6 }, { flags: 16384 }])
        assert.equal(a.actions[0].visible({ ...a.ctx, message: { ...a.message, ...extra } }), false);
    const action = a.actions[1];
    assert.equal(action.visible(a.ctx), false);
    a.message.message_reference = { type: 1, guild_id: guild, channel_id: from, message_id: id };
    assert.equal(action.visible(a.ctx), true);
    action.onPress(a.ctx);
    a.message.message_reference.guild_id = "../";
    action.onPress(a.ctx);
    assert.deepEqual(a.copied, ["https://discord.com/channels/" + guild + "/" + from + "/" + id]);
});

test("releases the optional stay-after-forward hook on toggle and unload", t => {
    const a = fixture(t);
    a.schema.stay.onChange(true);
    assert.equal(a.stays, 1);
    a.schema.stay.onChange(false);
    assert.equal(a.stays, 0);
    a.schema.stay.onChange(true);
    a.unload();
    assert.equal(a.stays, 0);
});

test("DM review labels the target with its ID and a failed recheck cancels", async t => {
    const a = fixture(t);
    a.putChannel({ id: to, type: 1, recipient_ids: [user] });
    await a.open();
    a.view.channelId = to;
    await a.press("Review destination");
    assert.match(a.sections[0].text, new RegExp("^DM\\nID " + to));
    a.putChannel({ id: to, type: 1, nsfw: true });
    await a.press("Forward once");
    assert.equal(a.posts.length, 0);
    assert.match(a.toasts.at(-1), /Nothing was forwarded/);
});

test("changing channels during final source recheck prevents a write", async t => {
    const a = fixture(t);
    await a.open();
    await a.press("Review destination");
    a.onRead = () => { a.view.channelId = to; };
    await a.press("Forward once");
    assert.equal(a.posts.length, 0);
    assert.ok(a.button("Review destination"));
});
