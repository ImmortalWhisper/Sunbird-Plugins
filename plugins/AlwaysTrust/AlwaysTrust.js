// @description Open plain HTTPS links from a message menu and remember exact sites you approve for 30 days.
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions http
"use strict";

(() => {
    const { ui, storage } = phoenix;
    const duration = 30 * 24 * 60 * 60 * 1000;
    let busy = false;
    let active = true;
    phoenix.onUnload(() => { active = false; });

    // A whole, visible HTTPS address only. Keep downloads, masked links,
    // query strings and unusual URL syntax on Discord's normal path.
    /** @param {unknown} text */
    function parse(text) {
        if (typeof text !== "string" || text.length > 512) return;
        const url = text.trim();
        const match = /^https:\/\/([a-zA-Z0-9.-]+)((?:\/[a-zA-Z0-9_~-]+)*\/?(?:#[a-zA-Z0-9_-]+)?)$/.exec(url);
        if (!match) return;
        const host = match[1].toLowerCase();
        const labels = host.split(".");
        const suffix = labels[labels.length - 1];
        if (host.length > 253 || labels.length < 2 || !/^[a-z]{2,63}$/.test(suffix)) return;
        if (["local", "localhost", "internal", "lan", "onion", "home", "arpa"].includes(suffix)) return;
        if (labels.some(label => label.startsWith("xn--") ||
            !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return;
        return { host, url: "https://" + host + match[2] };
    }

    function account() {
        const id = phoenix.here?.().userId;
        return id && /^[0-9]+$/.test(id) ? "sites-v1-" + id : null;
    }

    /** @param {string} key */
    function sites(key) {
        const now = Date.now();
        const saved = storage.get(key);
        if (!Array.isArray(saved)) return [];
        const valid = saved.filter(row => row && typeof row.host === "string" &&
            parse("https://" + row.host)?.host === row.host &&
            Number.isSafeInteger(row.until) && row.until > now && row.until <= now + duration);
        if (valid.length !== saved.length) storage.set(key, valid);
        return valid;
    }

    /** @param {() => Promise<void>} action */
    async function run(action) {
        if (!active || busy) return;
        busy = true;
        try {
            await action();
        } catch {
            if (active) ui.toast("AlwaysTrust could not complete that action.");
        } finally {
            busy = false;
        }
    }

    /** @param {Phoenix.MessageContext} context */
    async function open(context) {
        const link = parse(context.message?.content);
        if (!link || !ui.openUrl) return;
        const key = account();
        const canRemember = key && key === "sites-v1-" + context.currentUserId;
        const saved = canRemember ? sites(key) : [];
        const known = saved.some(row => row.host === link.host);
        let remember = false;
        if (!known) {
            const options = ["Open once", "Cancel"];
            if (canRemember && saved.length < 64) options.push("Remember for 30 days and open");
            const choice = await ui.choose({
                title: "Open " + link.host + "?",
                message: link.url + "\n\nA site can redirect or send a download. Only remember sites you trust.",
                options
            });
            remember = choice === 2 && options.length === 3;
            if (!active || (!remember && choice !== 0) || key !== account()) return;
        }
        ui.openUrl(link.url);
        if (remember && key) {
            storage.set(key, [...saved, { host: link.host, until: Date.now() + duration }]);
            ui.toast("Remembered " + link.host + " for 30 days.");
        }
    }

    async function manage() {
        const key = account();
        const saved = key ? sites(key) : [];
        if (!key || !saved.length) {
            ui.toast("No remembered sites for this account.");
            return;
        }
        const index = await ui.choose({
            title: "Choose a site to forget",
            options: saved.map(row => row.host)
        });
        if (!active || !saved[index] || key !== account()) return;
        const host = saved[index].host;
        const choice = await ui.choose({
            title: "Forget " + host + "?",
            message: "AlwaysTrust will ask before opening this site again.",
            options: ["Forget", "Cancel"]
        });
        if (active && choice === 0 && key === account()) {
            storage.set(key, sites(key).filter(row => row.host !== host));
            ui.toast("Forgot " + host + ".");
        }
    }

    phoenix.settings.define({
        manage: {
            type: "button", title: "Review remembered sites",
            description: "Remove a site for the current account. Each approval lasts 30 days.",
            onPress: () => run(manage)
        },
        clear: {
            type: "button", title: "Forget all sites for this account",
            onPress: () => run(async () => {
                const key = account();
                if (!key) return;
                const choice = await ui.choose({
                    title: "Forget all sites?",
                    message: "AlwaysTrust will ask again for every site on this account.",
                    options: ["Forget all", "Cancel"]
                });
                if (active && choice === 0 && key === account()) {
                    storage.delete(key);
                    ui.toast("Forgot all sites for this account.");
                }
            })
        }
    });
    ui.addMessageAction({
        label: "Open HTTPS link with AlwaysTrust",
        visible: context => !!parse(context.message?.content),
        onPress: context => run(() => open(context))
    });
})();
