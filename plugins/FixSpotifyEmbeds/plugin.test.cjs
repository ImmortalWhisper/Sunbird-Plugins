const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const vm = require("node:vm");
const plugin = readFileSync(__dirname + "/build/fix-spotify-embeds.js", "utf8");
const hash = createHash("sha256").update(readFileSync(__dirname + "/build/SpotifyPlayer.dll")).digest("hex");
const track = "track/0123456789abcdef012345";
const song = "https://open.spotify.com/" + track;
function setup(native = true) {
    const out = { toasts: [], calls: [] };
    vm.runInNewContext(plugin, { phoenix: {
        ui: {
            toast: text => out.toasts.push(text),
            choose: async () => 1,
            addMessageAction: action => out.action = action
        },
        native: native && {
            load: async (url, sha) => {
                out.load = { url, sha };
                return 22;
            },
            call: (...args) => { out.calls.push(args); return "ok"; }
        },
        onUnload: fn => out.unload = fn
    }});
    return out;
}
const ctx = (...urls) => ({ message: { embeds: urls.map(url => ({ url })) } });
const tick = () => new Promise(resolve => setImmediate(resolve));

test("native download is lazy and pinned to the built DLL", async () => {
    const out = setup();
    const item = ctx(song+"?si=ignored");
    assert.equal(out.action.visible(item), true);
    assert.equal(out.load, undefined);
    out.action.onPress(item);
    await tick();
    assert.equal(out.load.sha, hash);
    assert.match(out.load.url, /^https:\/\/github\.com\/ImmortalWhisper\/Sunbird-Plugins\/releases\/download\/windows-2026\.12\.22\/SpotifyPlayer\.dll$/);
    assert.deepEqual(out.calls, [[22, "open_player", track]]);
});

test("suppression and exact Spotify resource validation", () => {
    const { action } = setup();
    for (const u of [undefined, song+"x", song+"/more", song.replace(".com", ".com.evil"),
        song.replace(".com", ".com@evil"), song.replace("https", "http"), song.replace("track", "..")])
        assert.equal(action.visible(ctx(u)), false);
    assert.equal(action.visible({}), false);
    assert.equal(action.visible({ message: { flags: 4, embeds: [{url:song}] } }), false);
    assert.equal(action.visible({ message: { embeds: [{ video: {url: song} }] } }), true);
});

test("multiple embeds, locale and deduplication", async () => {
    const out = setup();
    const album = track.replace("track", "album");
    out.action.onPress(ctx(song, song, "https://open.spotify.com/intl-fr/embed/"+album));
    await tick();
    assert.deepEqual(out.calls, [[22,"open_player",album]]);
});

test("refused permission and teardown while pending", async () => {
    const off = setup(false);
    off.action.onPress(ctx(song));
    assert.equal(off.toasts.length, 1);
    const out = setup();
    out.action.onPress(ctx(song));
    out.unload();
    await tick();
    assert.deepEqual(out.calls, []);
});
