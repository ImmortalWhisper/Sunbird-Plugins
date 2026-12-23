const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const source = fs.readFileSync(__dirname + "/better-youtube-embeds.js", "utf8");
const id = "12ab34_CD-x";
const watch = "https://www.youtube.com/watch?v=" + id;
const player = "https://www.youtube.com/embed/" + id;
function setup(mode = "standard") {
    const out = { opened: [], hooks: {}, pick: 0 };
    vm.runInNewContext(source, { phoenix: {
        gateway: { messageCreate: "new", messageUpdate: "edit" },
        settings: { define: () => ({mode}) },
        hook: (sig, hook) => { out.hooks[sig] = hook.before; },
        discord: { onResponse(filter, fn) { out.filter = filter; out.res = fn; } },
        ui: {
            openUrl: url => out.opened.push(url),
            addMessageAction: action => out.action = action,
            choose: async ({options}) => { out.choices = options; return out.pick; }
        }
    }});
    return out;
}
function message(url = watch, original = player) {
    return { content: "untouched", embeds: [{ type: "video", url, title: "Keep title",
        thumbnail: { url: "keep.jpg" }, video: {url: original, width: 640} }] };
}
function page(rows) {
    const body = JSON.stringify(rows);
    return { path: "/channels/321/messages", body, json: () => JSON.parse(body), status: 200 };
}
test("normalizes official providers and timestamps in both gateway hooks", () => {
    const state = setup();
    for (const url of ["https://youtu.be/"+id,"https://www.youtube.com/shorts/"+id,
                        "https://m.youtube.com/live/"+id, "https://music.youtube.com/watch?v="+id]) {
        const row = message(url + (url.includes("?") ? "&" : "?") + "t=1h2m3s&list=abc&end=4040", url);
        state.hooks.new(row);
        assert.equal(row.embeds[0].video.url, player+"?start=3723&end=4040&list=abc");
        state.hooks.edit(row);
        assert.equal(row.embeds[0].video.url, player+"?start=3723&end=4040&list=abc");
        assert.equal(row.embeds[0].video.width, 640);
        assert.equal(row.content, "untouched");
    }
});
test("time from the shared URL and existing player options survive", () => {
    const row = message(watch, player+"?controls=1&si=abc&cc_load_policy=1");
    row.content = "https://youtu.be/"+id+"#t=70s";
    const state = setup("private");
    state.hooks.new(row);
    assert.equal(row.embeds[0].video.url, "https://www.youtube-nocookie.com/embed/"+id+"?controls=1&cc_load_policy=1&start=70");
    state.action.onPress({message: row});
    assert.deepEqual(state.opened, [watch+"&t=70s"]);
});
test("poster mode keeps title and image and removes the player", () => {
    const state = setup("poster");
    const row = message();
    state.hooks.edit(row);
    assert.deepEqual(row.embeds, [{ type:"link", title:"Keep title", url:watch, thumbnail:{url:"keep.jpg"} }]);
    assert.deepEqual(state.opened, []);
    assert.equal(state.action.visible({ message:row }), true);
});
test("history rewrites are GET-only, scoped, and idempotent", () => {
    const state = setup();
    assert.equal(state.filter.method, "GET");
    assert.equal(state.filter.pathPrefix, "/channels/");
    assert.equal(state.filter.pathSuffix, "/messages");
    const input = page([message(watch+"&start=22"), message(watch+"&t=44")]);
    const fixed = state.res(input);
    assert.equal(fixed.body[0].embeds[0].video.url, player+"?start=22");
    assert.equal(fixed.body[1].embeds[0].video.url, player+"?start=44");
    assert.equal(state.res(page(fixed.body)), undefined);
    assert.equal(state.res({...input,status:401}), undefined);
    assert.equal(state.res({...input,path:"/users/321/messages"}), undefined);
    assert.equal(state.res({...input,body:input.body.replace('{"content"', '{"id":1234567890123456789,"content"')}), undefined);
});
test("no rewrites for other hosts, mismatched IDs, proxied players or suppressed messages", () => {
    const state = setup("private");
    for (const row of [message(watch+"X"), message(watch, player.slice(0,-1)+"a"),
        message(watch,"https://example.com/embed/"+id), message("https://youtube.com.evil/watch?v="+id),
        message(watch+"&v=92345678901"), { ...message(), flags:4 }, {embeds:[]}, {}]) {
        const before = JSON.stringify(row);
        state.hooks.edit(row);
        assert.equal(JSON.stringify(row), before);
    }
    const row = message();
    row.embeds[0].video.proxy_url = "unchanged";
    assert.equal(state.res(page([row])), undefined);
    assert.equal(state.action.visible({ message:{ ...message(), flags:4 }}),false);
});
test("browser fallback works on missing unfurls, filters deceptive hosts and supports cancel", async () => {
    const state = setup();
    for (const host of ["www.youtube.com.evil","youtu.be@fake.test","youtube.com:8080","evil.com"])
        assert.equal(state.action.visible({message:{content:"https://"+host+"/watch?v="+id}}),false);
    const ctx = {message:{content:watch+" https://youtu.be/0123456789A?t=1m22s"}};
    state.pick = -1;
    state.action.onPress(ctx);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(state.opened, []);
    state.pick = 1;
    state.action.onPress(ctx);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(state.opened, ["https://www.youtube.com/watch?v=0123456789A&t=82s"]);
});
