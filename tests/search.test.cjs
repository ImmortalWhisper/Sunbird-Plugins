const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { getQuickJS } = require("quickjs-emscripten");

const source = readFileSync(process.env.PLUGIN_FILE || "dist/BetterSearch.js", "utf8");
const fixture = `
    const hooks = [], copies = [], notices = [], choices = [], dialogs = [];
    let settings, button;
    const phoenix = {
        settings: { define: spec => { settings = spec; } },
        discord: { onRequest: (filter, handler) => hooks.push({ filter, handler }) },
        ui: {
            addHeaderButton: spec => { button = spec; },
            choose: async spec => { dialogs.push(spec); return choices.shift() ?? -1; },
            copy: text => copies.push(text),
            toast: text => notices.push(text)
        }
    };
    function invoke(method, path, body) {
        const route = path.split("?")[0];
        for (const {filter, handler} of hooks) {
            if (method !== filter.method || !route.endsWith(filter.pathSuffix)) continue;
            return handler({method, path, body, json: () => {
                try { return JSON.parse(body); } catch { return null; }
            }});
        }
    }
`;

let context;
function evaluate(code) {
    const value = context.unwrapResult(context.evalCode(code));
    try { return context.dump(value); }
    finally { value.dispose(); }
}

before(async () => {
    const QuickJS = await getQuickJS();
    context = QuickJS.newContext();
    evaluate(fixture);
    evaluate("Function('phoenix'," + JSON.stringify(source) + ")(phoenix)");
});
after(() => context?.dispose());

function invoke(...args) {
    return evaluate("invoke(..." + JSON.stringify(args) + ")");
}
const guild = "/guilds/7/messages/search";
const channel = "/channels/8/messages/search";
const get = s => invoke("GET", guild + "?content=" + encodeURIComponent(s));
const params = r => new URLSearchParams(r.path.split("?")[1]);
const post = (path, body) => invoke("POST", path + "/tabs", JSON.stringify(body));
const a = "123456789012345678";
const b = "18446744073709551615";

test("loads as stock x64 JavaScript with only the outbound hook grant", () => {
    assert.match(source, /^\/\/ @platform windows-x86_64$/m);
    assert.match(source, /^\/\/ @permissions discord-write$/m);
    assert.deepEqual(evaluate("hooks.map(h => h.filter)"), [
        { method: "GET", pathSuffix: "/messages/search" },
        { method: "POST", pathSuffix: "/messages/search/tabs" }
    ]);
    assert.equal(evaluate("typeof URLSearchParams"), "undefined");
});

test("translates ten extra filters, keeping IDs and provider case intact", () => {
    const q = get(`red fox repliedToUserId: ${a} repliedToMessageId:${b} mentionsRoleId:${a} ` +
        `includeNsfw:false mentionEveryone:TRUE EMBEDTYPE:GIF embedProvider:Tenor ` +
        `commandName:search commandId:${b} slop:0`);
    assert.deepEqual(Object.fromEntries(params(q)), {
        content: "red fox", replied_to_user_id: a, replied_to_message_id: b, mentions_role_id: a,
        include_nsfw: "false", mention_everyone: "true", embed_type: "gif", embed_provider: "Tenor",
        command_id: b, command_name: "search", slop: "0"
    });
});

test("merges repeated arrays, preserves unrelated query bytes and updates scalars once", () => {
    const r = invoke("GET", channel + "?author_id=2&x=A%2fb+x&offset=25&include_nsfw=false" +
        "&embed_type=image&content=embedType%3Avideo+embedType:image+includeNsfw:true");
    assert.ok(r.path.startsWith(channel + "?author_id=2&x=A%2fb+x&offset=25&"));
    const p = params(r);
    assert.deepEqual(p.getAll("embed_type"), ["image", "video"]);
    assert.deepEqual(p.getAll("include_nsfw"), ["true"]);
    assert.equal(p.has("content"), false);
});

test("keeps phrases literal and encodes filenames without adding parameters", () => {
    const p = params(get('"a  phrase" "slop:9" attachmentFilename:"C++ & A#9.pdf" ' +
        'attachmentExtension:pdf linkHostname:example.org 🐦'));
    assert.equal(p.get("content"), '"a  phrase" "slop:9" 🐦');
    assert.equal(p.get("attachment_filename"), "C++ & A#9.pdf");
    assert.equal(p.get("attachment_extension"), "pdf");
    assert.equal(p.get("link_hostname"), "example.org");
    assert.equal(p.size, 4);
});

test("does nothing for literal, incomplete and invalid filters", () => {
    for (const s of ["pizza", '"embedType:image"', "test:1", "https://site/attachmentFilename:a",
        "slop:1000", "slop:-1", "embedType:poll", "embedProvider:", 'embedProvider:"unclosed',
        "mentionEveryone:0", "repliedToUserId:007", "mentionsRoleId:18446744073709551616",
        "commandId:" + a, "commandName:help"]) {
        assert.equal(get(s), undefined, s);
    }
    assert.equal(params(get("slop:100 two words")).get("slop"), "100");
});

test("tabbed searches use typed values, move include_nsfw up and retain cursors", () => {
    for (const target of [guild, channel, "/users/@me/messages/search"]) {
        const cursor = { type: "timestamp", timestamp: b };
        const r = post(target, {
            tabs: {
                messages: { content: "mentionEveryone:false includeNsfw:true hi slop:4", cursor },
                files: { content: "attachmentExtension:png", has: ["file"] },
                pins: { pinned: true, offset: 25 }
            },
            channel_ids: [a], include_nsfw: false, track_exact_total_hits: true
        });
        assert.deepEqual(JSON.parse(r.body), {
            tabs: {
                messages: { content: "hi", mention_everyone: false, slop: 4, cursor },
                files: { has: ["file"], attachment_extension: ["png"] },
                pins: { pinned: true, offset: 25 }
            },
            channel_ids: [a], include_nsfw: true, track_exact_total_hits: true
        });
    }
});

test("handles split and repeated tokenized search fields on both transports", () => {
    const contents = ["2|slop:5", '0|"exact phrase"', "2|embedProvider:", "2|Tenor", "2|bird"];
    const q = contents.map(s => "contents=" + encodeURIComponent(s)).join("&");
    const p = params(invoke("GET", guild + "?" + q));
    assert.deepEqual(p.getAll("contents"), ['0|"exact phrase"', "5|bird"]);
    assert.equal(p.get("embed_provider"), "Tenor");
    const r = post(guild, {tabs: {media: {contents, embed_provider: ["Example"]}}});
    assert.deepEqual(JSON.parse(r.body).tabs.media, {
        contents: ['0|"exact phrase"', "5|bird"], embed_provider: ["Example", "Tenor"], slop: 5
    });
});

test("leaves other endpoints and malformed payloads alone", () => {
    const payload = {tabs: {messages: {content: "slop:0"}}};
    assert.equal(post("/some/messages/search", payload), undefined);
    assert.equal(post(guild, {tabs: {messages: {content: "normal text"}}}), undefined);
    assert.equal(invoke("POST", guild + "/tabs", "not json"), undefined);
    assert.equal(invoke("POST", guild, JSON.stringify(payload)), undefined);
    assert.equal(invoke("GET", guild + "?content=%xx+slop:5"), undefined);
    assert.equal(invoke("GET", "/files/messages/search?content=slop:2"), undefined);
    assert.equal(invoke("GET", guild + "/tabs?content=slop:2"), undefined);
    assert.equal(invoke("PATCH", channel + "?content=slop:5"), undefined);
});

test("respects the host rewrite limit without truncating text", () => {
    assert.equal(get("a".repeat(2050) + " slop:1"), undefined);
    assert.match(evaluate("notices.at(-1)"), /long search/);
});

test("skips tab bodies that cannot round-trip large numeric identifiers", () => {
    const body = '{"tabs":{"messages":{"content":"slop:5","min_id":1234567890123456789}}}';
    assert.equal(invoke("POST", guild + "/tabs", body), undefined);
});

test("caps repeated filters and preserves an unrelated active search", () => {
    const extensions = Array.from({ length: 100 }, (_, i) => "ext" + i);
    const search = { content: "attachmentExtension:pdf", attachment_extension: extensions };
    assert.equal(post(channel, {tabs: {messages: search}}), undefined);
    assert.equal(post(channel, {tabs: {messages: {contents: ["2|", "2|hello"]}}}), undefined);
});

test("header and settings pickers copy only an explicit selection", () => {
    evaluate("choices.push(0, 2); button.onPress(); void 0");
    context.runtime.executePendingJobs();
    assert.deepEqual(evaluate("copies"), ["mentionsRoleId:"]);
    evaluate("choices.push(1, -1); settings.copy.onPress(); void 0");
    context.runtime.executePendingJobs();
    assert.deepEqual(evaluate("copies"), ["mentionsRoleId:"]);
    assert.ok(evaluate("dialogs.at(-1).options.includes('embedType:gif')"));
});
