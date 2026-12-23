// @description Preview readable Discord message links below the messages that contain them
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions gateway discord-read

(() => {
    const { ui, stores, discord, gateway } = phoenix;
    const options = phoenix.settings.define({
        scope: {
            type: "select", title: "Preview links to",
            options: [
                { value: "channel", label: "This channel" },
                { value: "server", label: "This server" },
                { value: "all", label: "Any readable server" },
            ],
            default: "server", onChange: refresh,
        },
        excluded: {
            type: "text", title: "Excluded IDs",
            description: "Separate user, channel or server IDs with spaces or commas.",
            default: "", onChange: refresh,
        },
        maxLength: {
            type: "slider", title: "Characters per excerpt", min: 60, max: 360,
            step: 30, default: 180, onChange: refresh,
        },
        maxLinks: {
            type: "slider", title: "Links per message", min: 1, max: 3,
            step: 1, default: 2, onChange: refresh,
        },
        clear: { type: "button", title: "Clear previews and refresh", onPress: refresh },
    });

    const valid = id => typeof id === "string" && /^[1-9][0-9]{14,19}$/.test(id);
    const pad = id => id.padStart(20, "0");
    const pair = (a, b) => pad(a) + ":" + pad(b);
    const excluded = id => options.excluded.split(/[\s,]+/).includes(id);
    const sameView = view => {
        const now = phoenix.here?.();
        return now?.userId === view.userId && now.channelId === view.channelId;
    };

    function excerpt(text, limit) {
        const chars = Array.from(String(text || "")
            .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, " ")
            .replace(/\s+/g, " ").trim());
        return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
    }

    function targets(host, guild) {
        if (!host || host.flags & (4 | 64) || typeof host.content !== "string" ||
            excluded(host.channel_id) || excluded(host.author?.id) || excluded(guild)) return [];
        // Be conservative with unmatched delimiters and suppress-embed links.
        const plain = host.content.replace(/\|\|[\s\S]*?(?:\|\||$)|\x60{3}[\s\S]*?(?:\x60{3}|$)|\x60[^\x60]*(?:\x60|$)/g, " ");
        const pattern = /(?:^|[\s(])https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/(@me|[1-9]\d{14,19})\/([1-9]\d{14,19})\/([1-9]\d{14,19})(?=$|[\s?!#),.:;])/gi;
        const found = new Map();
        for (const [, server, channel, id] of plain.matchAll(pattern)) {
            if (id === host.id || excluded(channel) || excluded(server)) continue;
            if (server !== guild && (guild === "@me" || server === "@me" || options.scope !== "all")) continue;
            if (channel !== host.channel_id && (server === "@me" || options.scope === "channel")) continue;
            found.set(id, { server, channel, id });
            if (found.size >= options.maxLinks) break;
        }
        return Array.from(found.values());
    }

    // Desktop accessories receive only messageId. Fetch the visible hosts together
    // using their primary keys, never scan history or fetch the host from Discord.
    let batch = new Map();
    async function flush(queue) {
        await phoenix.sleep(15);
        if (queue !== batch) return;
        batch = new Map();
        const view = phoenix.here?.();
        const rows = new Map();
        try {
            if (!valid(view?.channelId) || !valid(view?.userId)) return;
            const keys = Array.from(queue.keys(), id => pair(view.channelId, id));
            const result = await stores.sql(
                "SELECT CAST(v AS TEXT) AS data FROM messages WHERE k IN (" +
                keys.map(() => "?").join(",") + ")", ...keys);
            for (const { data } of result) {
                const host = JSON.parse(String(data));
                if (host.channel_id === view.channelId && host.content?.includes("/channels/"))
                    rows.set(host.id, { host, view });
            }
        } finally {
            for (const [id, pending] of queue) pending.resolve(rows.get(id));
        }
    }

    function readHost(id) {
        if (!batch.has(id)) {
            if (batch.size >= 200) return;
            const queue = batch;
            const promise = new Promise(resolve => queue.set(id, { resolve }));
            queue.get(id).promise = promise;
            if (queue.size === 1) flush(queue).catch(() => {});
        }
        return batch.get(id).promise;
    }

    async function lookupChannel(id) {
        const [row] = await stores.sql(
            "SELECT CAST(v AS TEXT) AS data FROM channels WHERE k GLOB ? LIMIT 1", "*:" + pad(id));
        if (!row) return;
        const channel = JSON.parse(String(row.data));
        if (channel.id !== id || channel.nsfw || ![0, 1, 3, 5, 10, 11, 12].includes(channel.type)) return;
        if (channel.type >= 10) {
            if (!valid(channel.parent_id)) return;
            const [parent] = await stores.sql("SELECT CAST(v AS TEXT) AS data FROM channels WHERE k = ?",
                pair(channel.guild_id, channel.parent_id));
            if (!parent || JSON.parse(String(parent.data)).nsfw) return;
        }
        return channel;
    }

    async function hidden(id) {
        if (!valid(id) || excluded(id)) return true;
        const [row] = await stores.sql(
            "SELECT CAST(v AS TEXT) AS data FROM relationships WHERE k = ?", pad(id));
        if (!row) return false;
        const relationship = JSON.parse(String(row.data));
        return relationship.type === 2 || relationship.user_ignored === true;
    }

    function describe(message, channel) {
        const author = excerpt(message.author.global_name || message.author.username, 36);
        const where = channel.name ? " in #" + excerpt(channel.name, 36) : "";
        const body = message.content?.includes("||") ? "[spoiler]" : excerpt(message.content, options.maxLength);
        const details = [];
        for (const [items, noun] of [[message.attachments, "file"], [message.embeds, "embed"], [message.sticker_items, "sticker"]]) {
            if (items?.length) details.push(items.length + " " + noun + (items.length === 1 ? "" : "s"));
        }
        if (message.message_snapshots?.length) details.push("forward");
        if (!body && !details.length) return;
        return "↳ " + author + where + "  ·  " + [body, ...details].filter(Boolean).join("  ·  ");
    }

    // Cache only the rendered text, scoped to this account and channel. The
    // client also retains a drawn accessory until update() is called.
    const recent = new Map();
    const dependencies = new Map();
    let revision = 0, nextRead = 0, pausedUntil = 0;
    async function fetchTarget(target, view, epoch) {
        const { server, channel, id } = target;
        const info = await lookupChannel(channel);
        if (!info || (info.guild_id || "@me") !== server) return;
        const now = Date.now();
        if (now < pausedUntil || nextRead - now > 5000) return;
        const start = Math.max(now, nextRead);
        nextRead = start + 400;
        if (start > now) await phoenix.sleep(start - now);
        if (epoch !== revision || Date.now() < pausedUntil || !sameView(view)) return;
        const response = await discord.get("/channels/" + channel + "/messages?around=" + id + "&limit=1");
        if (response.status === 429) {
            pausedUntil = Date.now() + 60000;
            const data = /** @type {{retry_after?: number}} */ (response.json());
            const delay = Number(data?.retry_after);
            if (Number.isFinite(delay) && delay > 60) pausedUntil = Date.now() + delay * 1000;
        }
        if (!response.ok) return;
        // The around endpoint can return a neighbor for a deleted message.
        const messages = response.json();
        const message = Array.isArray(messages) && messages.find(m => m.id === id && m.channel_id === channel);
        if (!message || message.flags & 64 || await hidden(message.author?.id)) return;
        return describe(message, info);
    }

    function preview(target, view, epoch) {
        const key = [view.userId, view.channelId, target.server, target.channel, target.id].join("/");
        const old = recent.get(key);
        if (old && old.until > Date.now()) return old.value;
        if (recent.size >= 100) recent.delete(recent.keys().next().value);
        const value = fetchTarget(target, view, epoch).catch(() => undefined);
        recent.set(key, { value, until: Date.now() + 45000 });
        return value;
    }

    const handle = ui.addMessageAccessory({
        async render({ messageId }) {
            const epoch = revision;
            try {
                if (!valid(messageId)) return;
                const item = await readHost(messageId);
                if (!item || epoch !== revision) return;
                const { host, view } = item;
                const source = await lookupChannel(host.channel_id);
                if (!source || await hidden(host.author?.id)) return;
                const links = targets(host, source.guild_id || "@me");
                if (!links.length || epoch !== revision || !sameView(view)) return;
                if (dependencies.size >= 500) dependencies.delete(dependencies.keys().next().value);
                dependencies.set(messageId, links.map(link => link.id));
                const lines = (await Promise.all(links.map(link => preview(link, view, epoch)))).filter(Boolean);
                if (lines.length && epoch === revision && sameView(view)) return lines.join("\n");
            } catch {
                // Missing rows and unavailable requests leave the original message alone.
            }
        },
    });

    function refresh() {
        revision++;
        recent.clear();
        dependencies.clear();
        for (const pending of batch.values()) pending.resolve();
        batch = new Map();
        handle.update?.();
    }

    function changed(ids) {
        for (const [host, links] of dependencies) {
            if (ids.includes(host) || links.some(id => ids.includes(id))) return refresh();
        }
    }

    phoenix.onAccountSwitch(refresh);
    if (gateway.messageCreate) phoenix.on(gateway.messageCreate, m => {
        if (!m.content?.includes("/channels/") || !valid(m.id)) return;
        // A row can be drawn before Phoenix commits a newly received message.
        const epoch = revision;
        const { channel_id, id } = m;
        phoenix.sleep(600).then(() => {
            if (epoch === revision && phoenix.here?.().channelId === channel_id)
                handle.update?.(id);
        });
    });
    if (gateway.messageDelete) phoenix.on(gateway.messageDelete, m => changed([m.id]));
    if (gateway.messageDeleteBulk) phoenix.on(gateway.messageDeleteBulk, m => changed(m.ids));
    if (gateway.messageUpdate) phoenix.on(gateway.messageUpdate, m => {
        if (m.content?.includes("/channels/")) refresh();
        else changed([m.id]);
    });
    for (const event of ["relationshipAdd", "relationshipUpdate", "relationshipRemove",
        "guildDelete", "channelDelete", "channelUpdate"]) {
        const signal = gateway[event];
        if (signal) phoenix.on(signal, refresh);
    }
})();
