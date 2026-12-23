// @description Repair YouTube player links, keep timestamps and open videos in your browser.
// @version 0.1.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions gateway discord-write http
(() => {
    const settings = phoenix.settings.define({
        mode: {
            title: "YouTube previews",
            description: "Applies to incoming embeds. Existing cached messages may need to refresh.",
            type: "select",
            default: "standard",
            options: [
                { value: "standard", label: "Normalize player links" },
                { value: "private", label: "Use YouTube privacy-enhanced embeds" },
                { value: "poster", label: "Poster only, no inline player" }
            ]
        }
    });

    /** @param {string | undefined} value */
    function seconds(value) {
        if (!value) return undefined;
        const time = /^(?:(\d{1,4})h)?(?:(\d{1,2})m)?(?:(\d{1,8})s?)?$/.exec(value);
        if (!time) return undefined;
        const result = Number(time[1] || 0) * 3600 + Number(time[2] || 0) * 60 + Number(time[3] || 0);
        return result > 0 ? result : undefined;
    }

    /** @param {string | undefined} url */
    function parse(url) {
        if (typeof url !== "string" || url.length > 4096) return;
        const match = /^https?:\/\/((?:(?:www|m|music)\.)?youtube\.com|(?:www\.)?youtube-nocookie\.com|youtu\.be)\/([^?#\s]+)(?:\?([^#\s]*))?(?:#([^\s]*))?$/i.exec(url);
        if (!match) return;
        const host = match[1].toLowerCase();
        const path = match[2].replace(/\/$/, "");
        // QuickJS has no URLSearchParams. Only the fields below are consumed.
        /** @type {Map<string,string>} */
        const params = new Map();
        for (const pair of (match[3] || "").split("&")) {
            const eq = pair.indexOf("=");
            if (eq <= 0) continue;
            const key = pair.slice(0, eq);
            if (params.has(key)) return;
            params.set(key, pair.slice(eq + 1));
        }
        const id = host === "youtu.be" ? path : path === "watch" ? params.get("v")
            : /^(?:shorts|live|embed|v)\/([A-Za-z0-9_-]{11})$/.exec(path)?.[1];
        if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return;
        const fragment = /^t=(.+)$/.exec(match[4] || "")?.[1];
        const start = seconds(params.get("t")) || seconds(params.get("start")) || seconds(fragment);
        const end = seconds(params.get("end"));
        const list = params.get("list");
        return {
            id, start, end,
            list: list && /^[a-zA-Z0-9_-]{2,100}$/.test(list) ? list : undefined,
            privateMode: host.endsWith("youtube-nocookie.com"),
            // Keep existing player configuration (e.g. captions and controls).
            extras: path.startsWith("embed/") ? [...params].filter(([key]) =>
                !["v", "si", "feature", "t", "start", "end", "list"].includes(key)
            ).map(([key, value]) => key + "=" + value) : []
        };
    }

    /** @typedef {NonNullable<ReturnType<typeof parse>>} Video */
    /** @param {Phoenix.Embed} embed @param {Video[]} originals */
    function details(embed, originals) {
        const target = parse(embed?.url);
        if (!target) return;
        const player = parse(embed.video?.url);
        if (embed.video?.url && (!player || player.id !== target.id)) return;
        const source = originals.find(video => video.id === target.id);
        return {
            id: target.id,
            start: target.start || player?.start || source?.start,
            end: target.end || player?.end || source?.end,
            list: target.list || player?.list || source?.list,
            extras: player?.extras || [],
            privateMode: target.privateMode || !!player?.privateMode
        };
    }

    /** @param {Video} item */
    function watch(item) {
        let url = "https://www.youtube.com/watch?v=" + item.id;
        if (item.start) url += "&t=" + item.start + "s";
        if (item.list) url += "&list=" + item.list;
        return url;
    }

    /** @param {Video} item @param {string} mode */
    function playerUrl(item, mode) {
        const domain = mode === "private" || item.privateMode ? "youtube-nocookie.com" : "youtube.com";
        const query = [...item.extras];
        if (item.start) query.push("start=" + item.start);
        if (item.end && item.end > (item.start || 0)) query.push("end=" + item.end);
        if (item.list) query.push("list=" + item.list);
        return "https://www." + domain + "/embed/" + item.id + (query.length ? "?" + query.join("&") : "");
    }

    /** @param {Phoenix.Message} message */
    function sharedVideos(message) {
        const text = typeof message.content === "string" ? message.content : "";
        const urls = text.match(/https?:\/\/[^\s<>()\[\]|]+/gi) || [];
        return urls.map(url => parse(url.replace(/[.,!?]+$/, ""))).filter(video => video !== undefined);
    }

    /** @param {Phoenix.Message} message */
    function improve(message) {
        if (!Array.isArray(message?.embeds) || (message.flags & 4)) return false;
        let changed = false;
        let originals;
        for (const embed of message.embeds) {
            if (!embed?.video?.url || embed.type !== "video") continue;
            const item = details(embed, originals ??= sharedVideos(message));
            if (!item) continue;
            const mode = settings.mode;
            if (mode === "poster") {
                delete embed.video;
                embed.type = "link";
                changed = true;
            } else if (!embed.video.proxy_url) {
                const url = playerUrl(item, mode);
                if (url !== embed.video.url) {
                    embed.video.url = url;
                    changed = true;
                }
            }
        }
        return changed;
    }

    for (const event of [phoenix.gateway.messageCreate, phoenix.gateway.messageUpdate]) {
        if (event) phoenix.hook(event, { before(message) { improve(message); } });
    }

    phoenix.discord.onResponse({ method: "GET", pathPrefix: "/channels/", pathSuffix: "/messages" }, res => {
        if (res.status !== 200 || !/^\/channels\/[0-9]+\/messages$/.test(res.path) ||
            !/youtube|youtu\.be/i.test(res.body)) return;
        // Never round large JSON integers while re-encoding a page.
        if (/[\[:,]\s*-?\d{16,}(?=\s*[,}\]])/.test(res.body)) return;
        const body = res.json();
        if (!Array.isArray(body)) return;
        let changed = false;
        for (const message of body) if (improve(message)) changed = true;
        if (changed) return { body };
    });

    /** @param {Phoenix.Message | undefined} message */
    function links(message) {
        if (!message || (message.flags & 4)) return [];
        const originals = sharedVideos(message);
        /** @type {Set<string>} */
        const choices = new Set();
        for (const embed of message.embeds || []) {
            const item = details(embed, originals);
            if (item) choices.add(watch(item));
        }
        // A failed unfurl may have no embed. Only offer the user a menu action.
        for (const item of originals) choices.add(watch(item));
        return [...choices];
    }

    /** @param {Phoenix.Message | undefined} message */
    async function open(message) {
        const options = links(message);
        if (!options.length || !phoenix.ui.openUrl) return;
        const index = options.length === 1 ? 0 : await phoenix.ui.choose({
            title: "Choose a video to open on YouTube",
            options
        });
        if (options[index]) phoenix.ui.openUrl(options[index]);
    }
    phoenix.ui.addMessageAction({
        label: "Watch on YouTube in browser",
        visible: ctx => !!phoenix.ui.openUrl && links(ctx.message).length > 0,
        onPress: ctx => { open(ctx.message).catch(() => phoenix.ui.toast("Could not open YouTube.")); }
    });
})();
