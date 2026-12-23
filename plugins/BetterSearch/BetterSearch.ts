// @description Add reply, mention, embed, file, link and phrase filters to message search.
// @author ImmortalWhisper
// @version 1.0.0
// @platform windows-x86_64
// @permissions discord-write
// SPDX-License-Identifier: GPL-3.0-or-later

(() => {
    "use strict";

    type Fields = Record<string, unknown>;
    type Filter = {
        key: string;
        many?: boolean;
        read: (value: string) => string | boolean | number | undefined;
    };

    const id = (s: string) =>
        /^[1-9]\d{16,19}$/.test(s) && (s.length < 20 || s <= "18446744073709551615") ? s : undefined;
    const flag = (s: string) => /^(true|false)$/i.test(s) ? s.toLowerCase() === "true" : undefined;
    const text = (max: number) => (s: string) =>
        s.trim() && s.length <= max && !/[\u0000-\u001f]/.test(s) ? s : undefined;
    const filters = new Map<string, Filter>([
        ["repliedtomessageid", { key: "replied_to_message_id", many: true, read: id }],
        ["repliedtouserid", { key: "replied_to_user_id", many: true, read: id }],
        ["mentionsroleid", { key: "mentions_role_id", many: true, read: id }],
        ["mentioneveryone", { key: "mention_everyone", read: flag }],
        ["includensfw", { key: "include_nsfw", read: flag }],
        ["embedtype", { key: "embed_type", many: true, read: s =>
            /^(image|video|gif|sound|article)$/i.test(s) ? s.toLowerCase() : undefined }],
        ["embedprovider", { key: "embed_provider", many: true, read: text(256) }],
        ["commandname", { key: "command_name", read: text(32) }],
        ["commandid", { key: "command_id", read: id }],
        ["slop", { key: "slop", read: s => /^(\d|[1-9]\d|100)$/.test(s) ? Number(s) : undefined }],
        ["linkhostname", { key: "link_hostname", many: true, read: text(256) }],
        ["attachmentfilename", { key: "attachment_filename", many: true, read: text(1024) }],
        ["attachmentextension", { key: "attachment_extension", many: true, read: text(256) }]
    ]);

    // Keep quoted phrases intact. Accept quoted values, including filenames with spaces.
    function extract(input: string, fields: Fields): string {
        const terms = input.match(/(?:[^"\s]+|"(?:[^"\\]|\\.)*(?:"|$))+/g) || [];
        const kept: string[] = [];
        let changed = false;
        for (let n = 0; n < terms.length; n++) {
            const match = /^([a-z]+):(.*)$/i.exec(terms[n]);
            const filter = match && filters.get(match[1].toLowerCase());
            if (filter && match) {
                const raw = match[2] || terms[n + 1] || "";
                const quoted = /^"((?:[^"\\]|\\.)*)"$/.exec(raw);
                const value = quoted ? quoted[1].replace(/\\(["\\])/g, "$1") : raw;
                const parsed = raw.includes('"') && !quoted ? undefined : filter.read(value);
                if (parsed !== undefined) {
                    if (filter.many) {
                        const values = (fields[filter.key] ??= []) as string[];
                        if (!values.includes(String(parsed))) values.push(String(parsed));
                    } else {
                        fields[filter.key] = parsed;
                    }
                    changed = true;
                    if (!match[2]) n++;
                    continue;
                }
            }
            kept.push(terms[n]);
        }
        return changed ? kept.join(" ") : input;
    }

    // 'content' holds plain text. 'contents' holds individually prefixed terms like 2|word.
    // The optional space after a filter name can put its value in a separate term.
    function rewriteSearch(search: Fields): Fields | undefined {
        const patch: Fields = {};
        const { content, contents } = search;
        if (typeof content === "string") {
            const rest = extract(content, patch);
            if (rest !== content) patch.content = rest || undefined;
        }
        if (Array.isArray(contents) && contents.every(s => typeof s === "string")) {
            const parts = contents.map(s => {
                const prefix = /^\d+\|/.exec(s)?.[0] ?? "";
                return { prefix, term: s.slice(prefix.length) as string };
            });
            const left: string[] = [];
            for (let i = 0; i < parts.length; i++) {
                const { prefix, term } = parts[i];
                const name = /^([a-z]+):$/i.exec(term);
                if (name && filters.has(name[1].toLowerCase()) && parts[i + 1]) {
                    const pair = term + " " + parts[i + 1].term;
                    if (extract(pair, patch) === "") {
                        i++;
                        continue;
                    }
                }
                const rest = extract(term, patch);
                if (rest || !term) left.push(prefix + rest);
            }
            if (patch.slop !== undefined) {
                for (let i = 0; i < left.length; i++) {
                    left[i] = left[i].replace(/^\d+\|(?!")/, String(patch.slop) + "|");
                }
            }
            if (left.some((s, i) => s !== contents[i]) || left.length !== contents.length) {
                patch.contents = left.length ? left : undefined;
            }
        }
        if (!Object.keys(patch).length) return;
        // Discord rejects incomplete application-command pairs. Avoid changing the query.
        if (Boolean(patch.command_id ?? search.command_id) !==
            Boolean(patch.command_name ?? search.command_name)) return;
        for (const [key, values] of Object.entries(patch)) {
            if (!Array.isArray(values) || key === "contents") continue;
            const existing = search[key] ?? [];
            if (!Array.isArray(existing)) return;
            const merged = [...new Set([...existing, ...values])];
            if (merged.length > 100) return;
            patch[key] = merged;
        }
        return patch;
    }

    const decode = (s: string) => decodeURIComponent(s.replace(/\+/g, " "));
    const listKeys = new Set([...filters.values()].filter(f => f.many).map(f => f.key));
    listKeys.add("contents");

    function query(path: string): Phoenix.RequestHookResult {
        const q = path.indexOf("?");
        if (q < 0 || !/^\/(guilds|channels)\/\d+\/messages\/search$/.test(path.slice(0, q))) return;
        const input: Fields = Object.create(null);
        const entries = path.slice(q + 1).split("&").map(raw => {
            const cut = raw.indexOf("=");
            const key = decode(cut === -1 ? raw : raw.slice(0, cut));
            const value = cut === -1 ? "" : decode(raw.slice(cut + 1));
            if (listKeys.has(key)) ((input[key] ??= []) as string[]).push(value);
            else input[key] = value;
            return { raw, key };
        });
        const patch = rewriteSearch(input);
        if (!patch) return;
        const out = entries.filter(({ key }) =>
            !Object.prototype.hasOwnProperty.call(patch, key)).map(e => e.raw);
        for (const [key, value] of Object.entries(patch)) {
            if (value === undefined) continue;
            for (const v of Array.isArray(value) ? value : [value]) {
                out.push(key + "=" + encodeURIComponent(String(v)));
            }
        }
        const result = path.slice(0, q + 1) + out.join("&");
        // Sunbird limits a rewritten URL to 2,048 bytes. Skip oversized searches.
        if (encodeURIComponent(result).replace(/%../g, ".").length <= 2048) return { path: result };
        phoenix.ui.toast("BetterSearch skipped a long search. Shorten the query and try again.");
    }

    function record(value: unknown): value is Fields {
        return !!value && typeof value === "object" && !Array.isArray(value);
    }

    // IDs normally arrive as strings. Do not reserialize unknown numeric IDs after rounding.
    function unsafeNumber(value: unknown): boolean {
        if (typeof value === "number") return !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER;
        return !!value && typeof value === "object" && Object.values(value).some(unsafeNumber);
    }

    function tabs(req: Phoenix.InterceptedRequest): Phoenix.RequestHookResult {
        if (!/^\/(?:(?:guilds|channels)\/\d+|users\/@me)\/messages\/search\/tabs$/.test(req.path.split("?")[0])) return;
        const body = req.json();
        if (!record(body) || !record(body.tabs)) return;
        let changed = false;
        for (const tab of Object.values(body.tabs)) {
            if (!record(tab)) continue;
            const patch = rewriteSearch(tab);
            if (!patch) continue;
            // This flag belongs to the whole tab request. The server checks eligibility.
            if (patch.include_nsfw !== undefined) {
                body.include_nsfw = patch.include_nsfw;
                delete patch.include_nsfw;
            }
            Object.assign(tab, patch);
            changed = true;
        }
        if (changed && !unsafeNumber(body)) return { body: JSON.stringify(body) };
    }

    phoenix.discord.onRequest({ method: "GET", pathSuffix: "/messages/search" }, req => {
        try { return query(req.path); }
        catch { return; } // Leave malformed percent escapes alone.
    });
    phoenix.discord.onRequest({ method: "POST", pathSuffix: "/messages/search/tabs" }, tabs);

    const groups = [
        { label: "Replies and mentions", items: [
            "repliedToMessageId:", "repliedToUserId:", "mentionsRoleId:",
            "mentionEveryone:true", "mentionEveryone:false"
        ] },
        { label: "Embed type and provider", items: [
            "embedType:image", "embedType:video", "embedType:gif", "embedType:sound",
            "embedType:article", "embedProvider:Tenor"
        ] },
        { label: "Files and links", items: [
            "attachmentFilename:", "attachmentExtension:pdf", "linkHostname:github.com"
        ] },
        { label: "Commands, word spacing and channel settings", items: [
            "commandId:ID commandName:NAME", "slop:0", "slop:5", "includeNsfw:false", "includeNsfw:true"
        ] }
    ];
    async function picker() {
        const choice = await phoenix.ui.choose({
            title: "BetterSearch", options: groups.map(g => g.label)
        });
        const group = groups[choice];
        if (!group) return;
        const selected = await phoenix.ui.choose({ title: "Copy a search filter", options: group.items });
        const filter = group.items[selected];
        if (!filter) return;
        phoenix.ui.copy(filter);
        phoenix.ui.toast("Filter copied. Paste it into message search and fill in any missing values.");
    }
    const open = () => picker().catch(() => phoenix.ui.toast("Could not open the search filters."));
    phoenix.settings.define({
        guide: { type: "notice", title: "Type filters in message search",
            description: 'Try embedType:video, slop:0 or attachmentFilename:"release notes.pdf". Quote a whole filter to search for its literal text.' },
        copy: { type: "button", title: "Copy a search filter", onPress: open }
    });
    phoenix.ui.addHeaderButton({ label: "BetterSearch filters", icon: "res://ic_mana_filter", onPress: open });
})();
