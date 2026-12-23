import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { DatabaseSync } from "node:sqlite";

const source = readFileSync(new URL("./MessageLinkEmbeds.js", import.meta.url), "utf8");
const server = "111111111111111111", channel = "222222222222222222", other = "333333333333333333";
const host = "444444444444444444", target = "555555555555555555", author = "666666666666666666";
const url = "https://discord.com/channels/" + server + "/" + other + "/" + target;
const pad = id => id.padStart(20, "0");
const pair = (a, b) => pad(a) + ":" + pad(b);

function fixture(t) {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    for (const table of ["messages", "channels", "relationships"])
        db.exec("CREATE TABLE " + table + " (k TEXT PRIMARY KEY, v BLOB)");
    function put(table, key, value) {
        db.prepare("INSERT OR REPLACE INTO " + table + " VALUES (?,?)").run(key, Buffer.from(JSON.stringify(value)));
    }
    const row = (content, extra = {}) => put("messages", pair(channel, host),
        { id: host, channel_id: channel, content, author: { id: host }, ...extra });
    row(url);
    for (const id of [channel, other]) put("channels", pair(server, id),
        { id, name: "garden", guild_id: server, type: 0, nsfw: false });
    const app = {
        handlers: {}, calls: [], updates: 0, put, row,
        view: { userId: server, channelId: channel },
        status: 200,
        messages: [{ id: target, channel_id: other, author: { id: author, username: "Fern" },
            content: "Lilies bloom", attachments: [{}], embeds: [{}, {}] }],
    };
    runInNewContext(source, { phoenix: {
        here: () => app.view,
        sleep: async () => {},
        onAccountSwitch: callback => { app.switched = callback; },
        gateway: new Proxy({}, { get: (_, event) => event }),
        on: (event, callback) => { app.handlers[event] = callback; },
        settings: { define(settings) {
            app.schema = settings;
            return app.options = Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, v.default]));
        } },
        stores: { sql: async (query, ...args) => db.prepare(query).all(...args) },
        discord: { async get(path) {
            app.calls.push(path);
            await app.beforeResponse?.();
            return { ok: app.status === 200, status: app.status, json: () => app.messages };
        } },
        ui: { addMessageAccessory(spec) {
            app.draw = () => spec.render({ messageId: host, channelId: null, currentUserId: null });
            return Object.assign(() => {}, { update: () => app.updates++ });
        } },
    } });
    return app;
}

test("reads desktop cache by ID, coalesces identical renders and requests the exact link", async t => {
    const a = fixture(t);
    a.row(url + "?x=1 " + url);
    const expected = "↳ Fern in #garden  ·  Lilies bloom  ·  1 file  ·  2 embeds";
    assert.deepEqual(await Promise.all([a.draw(), a.draw()]), [expected, expected]);
    assert.deepEqual(a.calls, ["/channels/" + other + "/messages?around=" + target + "&limit=1"]);
});

test("ignores code, spoilers, suppressed links, deceptive hosts, self-links and unsupported paths", async t => {
    const a = fixture(t);
    for (const input of ["\x60" + url + "\x60", "||" + url + "||", "<" + url + ">",
        url.replace("discord.com", "discord.com.evil"), url + "/extra", url.replace(target, host)]) {
        a.row(input);
        assert.equal(await a.draw(), undefined);
    }
    a.row(url, { flags: 4 });
    assert.equal(await a.draw(), undefined);
    assert.equal(a.calls.length, 0);
});

test("rejects inaccessible, missing, wrong-channel, ephemeral and neighboring messages", async t => {
    const a = fixture(t);
    const original = a.messages[0];
    for (const [status, data] of [[403, [original]], [404, []], [200, []], [200, [{ ...original, id: host }]],
        [200, [{ ...original, channel_id: channel }]], [200, [{ ...original, flags: 64 }]]]) {
        a.status = status;
        a.messages = data;
        a.schema.clear.onPress();
        assert.equal(await a.draw(), undefined);
    }
    assert.equal(a.calls.length, 6);
});

test("server, channel and excluded-ID restrictions apply before a read", async t => {
    const a = fixture(t);
    a.options.scope = "channel";
    assert.equal(await a.draw(), undefined);
    a.options.scope = "server";
    a.row(url.replace(server, other));
    assert.equal(await a.draw(), undefined);
    a.row(url);
    a.options.excluded = server + ", " + other;
    assert.equal(await a.draw(), undefined);
    a.options.excluded = "";
    a.put("channels", pair(server, other), { id: other, guild_id: server, type: 0, nsfw: true });
    assert.equal(await a.draw(), undefined);
    assert.equal(a.calls.length, 0);
});

test("hides spoilers, sanitizes directional controls and honors cached blocks", async t => {
    const a = fixture(t);
    a.messages[0].content = "||secret||";
    a.messages[0].author.username = "F\u202Eern";
    assert.match(await a.draw(), /F ern.*\[spoiler\]/);
    a.put("relationships", pad(author), { id: author, type: 2 });
    a.handlers.relationshipAdd();
    assert.equal(await a.draw(), undefined);
});

test("account changes discard in-flight results", async t => {
    const a = fixture(t);
    a.beforeResponse = () => {
        a.view = { ...a.view, userId: author };
        a.switched();
    };
    assert.equal(await a.draw(), undefined);
    assert.equal(a.updates, 1);
});

test("edit and bulk delete invalidate linked previews, unrelated deletes do not", async t => {
    const a = fixture(t);
    assert.match(await a.draw(), /Lilies/);
    a.handlers.messageDelete({ id: author });
    assert.equal(a.updates, 0);
    a.messages[0].content = "Updated";
    a.handlers.messageUpdate(a.messages[0]);
    assert.match(await a.draw(), /Updated/);
    a.handlers.messageDeleteBulk({ ids: [target] });
    a.status = 404;
    assert.equal(await a.draw(), undefined);
    assert.equal(a.updates, 2);
});

test("rate limit pauses further reads even after manually refreshing", async t => {
    const a = fixture(t);
    a.status = 429;
    a.messages = { retry_after: 90 };
    assert.equal(await a.draw(), undefined);
    a.schema.clear.onPress();
    assert.equal(await a.draw(), undefined);
    assert.equal(a.calls.length, 1);
});

test("newly received links refresh in the open channel only", async t => {
    const a = fixture(t);
    a.handlers.messageCreate({ channel_id: channel, content: url, id: host });
    a.handlers.messageCreate({ channel_id: other, content: url, id: target });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(a.updates, 1);
});

test("direct messages preview only inside the same DM", async t => {
    const a = fixture(t);
    a.options.scope = "all";
    a.row(url.replace(server, "@me"));
    assert.equal(await a.draw(), undefined);
    assert.equal(a.calls.length, 0);
    a.put("channels", pair(server, channel), { id: channel, type: 1, nsfw: false });
    a.messages[0].channel_id = channel;
    a.row(url.replace(server, "@me").replace(other, channel));
    assert.match(await a.draw(), /Lilies/);
});
