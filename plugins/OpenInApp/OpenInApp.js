// @description Open supported HTTPS links from a message menu in their Windows apps after reviewing the destination.
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions native
// @warning Requires a native Windows library to hand off supported links. Approve only if you trust this plugin.
"use strict";

(() => {
    const { ui } = phoenix;
    if (!phoenix.native) {
        phoenix.settings.define({
            unavailable: {
                type: "notice", variant: "danger", title: "Native access required",
                description: "OpenInApp is inactive until you allow its native helper in Sunbird."
            }
        });
        return;
    }
    const native = phoenix.native;
    const download = "https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/OpenInApp.dll";
    const digest = "9d500a06d96c451cb855a8906ea652cee42c857b2cf748d335baabfba4dc8e99";
    const services = [
        { name: "Spotify", hosts: ["open.spotify.com"] },
        { name: "Steam", hosts: ["store.steampowered.com", "steamcommunity.com"] },
        { name: "Epic Games Launcher", hosts: ["store.epicgames.com"] },
        { name: "TIDAL", hosts: ["listen.tidal.com", "tidal.com"] },
        { name: "iTunes", hosts: ["music.apple.com", "geo.music.apple.com"] },
        { name: "VRCX", hosts: ["vrchat.com"] },
        { name: "Telegram", hosts: ["t.me"] }
    ];
    /** @type {Record<string, {type:"switch", title:string, default:true}>} */
    const schema = {};
    for (const service of services) {
        schema[service.hosts[0].replace(/\./g, "_")] = { type: "switch", title: service.name, default: true };
    }
    const settings = phoenix.settings.define(schema);
    /** @param {typeof services[number]} service */
    const enabled = service => settings[service.hosts[0].replace(/\./g, "_")];

    /** @param {Phoenix.MessageContext} context */
    function pages(context) {
        const text = context.message?.content;
        if (typeof text !== "string" || text.length > 10000) return [];
        const unique = new Set();
        const results = [];
        for (const token of text.split(/\s+/)) {
            // Only visible, whitespace-separated URLs. Strip tracking parameters locally.
            const match = /^https:\/\/([a-z0-9.]+)(\/[A-Za-z0-9._/-]+)(?:[?#][A-Za-z0-9%&=._~+-]*)?$/.exec(token);
            if (!match) continue;
            const service = services.find(item => item.hosts.includes(match[1]) && enabled(item));
            const url = "https://" + match[1] + match[2];
            if (!service || url.length > 512 || unique.has(url)) continue;
            unique.add(url);
            results.push({ url, service });
            if (results.length === 12) break;
        }
        return results;
    }

    /** @type {number | undefined} */
    let library;
    let active = true;
    let busy = false;
    phoenix.onUnload(() => { active = false; });

    /** @param {Phoenix.MessageContext} context */
    async function open(context) {
        if (busy || !active) return;
        const candidates = pages(context);
        if (!candidates.length) return;
        busy = true;
        try {
            library ??= await native.load(download, digest);
            if (!active) return;
            const id = library;
            const available = candidates.map(page => ({
                ...page, target: native.call(id, "preview", page.url)
            })).filter(item => item.target && enabled(item.service));
            if (!available.length) {
                ui.toast("OpenInApp does not support this page.");
                return;
            }
            const index = available.length === 1 ? 0 : await ui.choose({
                title: "Choose a link",
                options: available.map(item => item.url)
            });
            const selected = available[index];
            if (!selected || !active) return;
            const { service, url, target } = selected;
            const choice = await ui.choose({
                title: "Open in " + service.name + "?",
                message: url + "\n\nWindows will send this address to the registered app.\n" + target,
                options: ["Open app", "Cancel"]
            });
            if (!active || choice !== 0 || !enabled(service)) return;
            if (native.call(id, "launch", url) !== "queued") {
                ui.toast("Could not start an app handoff. Try again later.");
                return;
            }
            for (let i = 0; i < 60; i++) {
                await phoenix.sleep(200);
                if (!active) return;
                const result = native.call(id, "status", "");
                if (result === "sent") return;
                if (result !== "busy") {
                    ui.toast("Windows could not open this link. Check your " + service.name + " installation.");
                    return;
                }
            }
            ui.toast("Windows has not confirmed the handoff yet.");
        } catch {
            if (active) ui.toast("OpenInApp could not use its helper. Check native access and the release download.");
        } finally {
            busy = false;
        }
    }

    ui.addMessageAction({
        label: "Open in app…",
        visible: context => pages(context).length > 0,
        onPress: open
    });
})();
