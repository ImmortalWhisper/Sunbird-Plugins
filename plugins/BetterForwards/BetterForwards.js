// @description Review a forward, choose specific files and embeds, or forward silently to the open channel
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions gateway discord-read discord-write

(() => {
    const { ui, stores, discord } = phoenix;
    const valid = id => typeof id === "string" && /^[1-9]\d{14,19}$/.test(id);
    const pad = id => id.padStart(20, "0");
    const label = (text, length = 60) => {
        const chars = Array.from(String(text || "").replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, " ")
            .replace(/\s+/g, " ").trim());
        return chars.length > length ? chars.slice(0, length - 1).join("") + "…" : chars.join("");
    };

    let releaseStay;
    function setStay(enabled) {
        releaseStay?.();
        releaseStay = undefined;
        if (enabled) {
            if (ui.stayAfterForward) releaseStay = ui.stayAfterForward();
            else ui.toast("Staying after a native forward is unavailable on this build.");
        }
    }

    const settings = phoenix.settings.define({
        silent: {
            type: "switch", title: "Default to silent delivery", default: false,
            description: "Set this per forward in the options panel.",
        },
        stay: {
            type: "switch", title: "Stay after a native forward", default: false,
            description: "Keep the current channel open when using Discord’s own Forward dialog.",
            onChange: setStay,
        },
    });
    setStay(settings.stay);

    function eligible(message) {
        return message && valid(message.id) && valid(message.channel_id) &&
            [0, 19].includes(message.type) && !(message.flags & (64 | 128 | 16384 | 32768)) &&
            !message.poll && !message.call && !message.activity && !message.components?.length &&
            !message.message_snapshots?.length && !message.attachments?.some(a => a.ephemeral);
    }

    async function channel(id) {
        if (!valid(id)) return;
        const [row] = await stores.sql(
            "SELECT CAST(v AS TEXT) AS data FROM channels WHERE k GLOB ? LIMIT 1", "*:" + pad(id));
        if (!row) return;
        const c = JSON.parse(String(row.data));
        if (c.id !== id || ![0, 1, 3, 5, 10, 11, 12].includes(c.type) || c.nsfw) return;
        const dm = c.type === 1 || c.type === 3;
        if (!dm && (c.nsfw !== false || !valid(c.guild_id))) return;
        if (c.type >= 10) {
            if (!valid(c.parent_id) || !valid(c.guild_id)) return;
            const [parent] = await stores.sql("SELECT CAST(v AS TEXT) AS data FROM channels WHERE k = ?",
                pad(c.guild_id) + ":" + pad(c.parent_id));
            if (!parent || JSON.parse(String(parent.data)).nsfw !== false) return;
        }
        let name = label(c.name);
        if (!name && c.type === 1 && valid(c.recipient_ids?.[0])) {
            const [user] = await stores.sql("SELECT CAST(v AS TEXT) AS data FROM users WHERE k = ?", pad(c.recipient_ids[0]));
            if (user) name = label(JSON.parse(String(user.data)).username);
        }
        const prefix = dm ? (c.type === 1 ? "DM" : "Group DM") : "Channel";
        return prefix + (name ? " · " + name : "") + "\nID " + id;
    }

    let active;
    let loading = 0;
    let posting = false;
    function dismiss() {
        loading++;
        const old = active;
        active = undefined;
        old?.panel?.close();
    }

    function current(draft, destination) {
        if (draft !== active) return false;
        const view = phoenix.here?.();
        if (view?.userId !== draft.user || Date.now() > draft.expires) {
            dismiss();
            ui.toast("This forward has expired. Start again in the source channel.");
            return false;
        }
        if (destination && view.channelId !== destination) {
            edit(draft);
            ui.toast("The channel changed. Review the new destination first.");
            return false;
        }
        return true;
    }

    async function readSource(draft) {
        const response = await discord.get("/channels/" + draft.from + "/messages?around=" + draft.id + "&limit=1");
        if (!response.ok) return;
        const messages = response.json();
        const msg = Array.isArray(messages) && messages.find(m => m.id === draft.id && m.channel_id === draft.from);
        if (!eligible(msg)) return;
        return msg;
    }

    // Index selection is safe only while the original list is unchanged.
    function signature(msg) {
        return JSON.stringify([msg.author?.id, msg.content, msg.edited_timestamp, msg.attachments,
            msg.embeds, msg.sticker_items, msg.flags]);
    }

    /** @returns {Phoenix.PageSection} */
    const buttons = (...items) => ({ type: "buttons", buttons: items });
    const button = (label, onPress, primary = false) => ({ label, onPress, primary });
    const cancel = button("Cancel", dismiss);

    function edit(draft) {
        if (draft !== active) return;
        draft.phase = "edit";
        /** @type {Phoenix.PageSection[]} */
        const sections = [
            { type: "text", title: "From " + draft.sourceName.split("\n")[0], text: draft.summary },
            { type: "text", title: "Destination", text:
                "Open the channel or DM you want, then review below. Stay here to forward to this channel." },
        ];
        /** @returns {Phoenix.PageSection} */
        const toggle = (title, value, change, description = "") => ({
            type: "switch", title, value, description,
            onToggle(on) {
                if (draft !== active || draft.phase !== "edit") return;
                change(on);
                edit(draft);
            },
        });
        if (draft.items.length) {
            sections.push(toggle("Choose files and embeds only", draft.partial, on => draft.partial = on,
                "Leave out message text and include just the selected items."));
            if (draft.partial) {
                for (const item of draft.items)
                    sections.push(toggle(item.title, item.selected, on => item.selected = on));
            }
        }
        sections.push(toggle("Send silently", draft.silent, on => draft.silent = on,
            "Suppress push and desktop notifications."));
        sections.push(buttons(cancel, button("Review destination", () => review(draft), true)));
        if (draft.panel) draft.panel.update({ sections });
        else draft.panel = ui.showFloatingPanel({
            title: "Forward options", width: 400, sections,
            onClose() { if (active === draft) active = undefined; },
        });
    }

    async function review(draft) {
        if (!current(draft) || draft.phase !== "edit") return;
        const selected = draft.items.filter(item => item.selected);
        if (draft.partial && !selected.length) return ui.toast("Select at least one file or embed.");
        const to = phoenix.here?.().channelId;
        if (!valid(to)) return ui.toast("Open a channel or DM first.");
        draft.phase = "checking";
        try {
            const destination = await channel(to);
            if (!current(draft, to)) return;
            if (!destination) throw new Error();
            const summary = draft.partial ? selected.map(item => item.title).join("\n") : draft.summary;
            draft.phase = "review";
            const confirm = button("Forward once", () => send(draft, to, destination), true);
            draft.panel.update({ sections: [
                { type: "notice", title: to === draft.from ? "To this same channel" : "To", text: destination },
                { type: "text", title: draft.partial ? "Selected media only" : "Entire message", text: summary },
                { type: "text", title: "Notifications", text: draft.silent ? "Silent" : "Standard" },
                buttons(cancel, button("Back", () => {
                    if (draft.phase === "review") edit(draft);
                }), confirm),
            ] });
        } catch {
            if (draft !== active) return;
            edit(draft);
            ui.toast("That destination is unavailable. Open another channel and review again.");
        }
    }

    async function send(draft, to, destination) {
        if (posting || draft.phase !== "review" || !current(draft, to)) return;
        draft.phase = "sending";
        let requested = false;
        try {
            draft.panel.update({ sections: [{ type: "text", title: "Checking source", text: destination }] });
            const [source, target] = await Promise.all([channel(draft.from), channel(to)]);
            if (!current(draft, to)) return;
            if (!source || target !== destination || source !== draft.sourceName) throw new Error();
            const message = await readSource(draft);
            if (!current(draft, to)) return;
            if (!message || signature(message) !== draft.signature) {
                dismiss();
                return ui.toast("Source changed or unavailable. Nothing was forwarded.");
            }
            const reference = { type: 1, channel_id: draft.from, message_id: draft.id, fail_if_not_exists: true };
            if (draft.partial) {
                const selected = draft.items.filter(item => item.selected);
                if (!selected.length) throw new Error();
                reference.forward_only = {
                    attachment_ids: selected.filter(item => item.file).map(item => item.file),
                    embed_indices: selected.filter(item => item.index !== undefined).map(item => item.index),
                };
            }
            const body = { message_reference: reference, allowed_mentions: { parse: [] } };
            if (draft.silent) body.flags = 4096;
            posting = requested = true;
            const result = await discord.post("/channels/" + to + "/messages", body);
            if (draft !== active) return;
            dismiss();
            ui.toast(result.ok ? "Message forwarded." :
                "Discord returned " + result.status + ". Check the destination before trying again.");
        } catch {
            if (draft !== active) return;
            dismiss();
            ui.toast(requested ? "Delivery unknown. Check the destination before trying again." :
                "Could not verify the source and destination. Nothing was forwarded.");
        } finally {
            if (requested) posting = false;
        }
    }

    async function start(ctx) {
        if (posting) return ui.toast("A forward is still in progress.");
        dismiss();
        const token = loading;
        const view = phoenix.here?.();
        const from = ctx.message?.channel_id || ctx.channelId;
        if (!valid(from) || !valid(ctx.messageId) || !valid(view?.userId) || from !== view.channelId ||
            (ctx.currentUserId && ctx.currentUserId !== view.userId)) return ui.toast("Open the source channel first.");
        const draft = {
            user: view.userId, from, id: ctx.messageId, silent: settings.silent, partial: false,
            expires: Date.now() + 300000, items: [],
        };
        try {
            draft.sourceName = await channel(from);
            if (token !== loading) return;
            if (!draft.sourceName || phoenix.here?.().userId !== draft.user) throw new Error();
            const message = await readSource(draft);
            if (token !== loading) return;
            if (!message || phoenix.here?.().userId !== draft.user) throw new Error();
            draft.signature = signature(message);
            const text = message.content?.includes("||") ? "[spoiler]" : label(message.content, 180);
            const files = message.attachments || [], embeds = message.embeds || [];
            const counts = [[files, "file"], [embeds, "embed"], [message.sticker_items, "sticker"]]
                .filter(([items]) => items?.length)
                .map(([items, noun]) => items.length + " " + noun + (items.length === 1 ? "" : "s"));
            draft.summary = [text, counts.join(" · ")].filter(Boolean).join("\n") || "Entire message";
            for (const file of files) {
                if (valid(file.id)) draft.items.push({
                    title: "File · " + label(file.filename), file: file.id, selected: false,
                });
            }
            embeds.forEach((embed, index) => draft.items.push({
                title: "Embed " + (index + 1) + " · " + label(embed.title || embed.provider?.name || embed.type || "Preview"),
                index, selected: false,
            }));
            active = draft;
            edit(draft);
        } catch {
            if (token !== loading) return;
            dismiss();
            ui.toast("Forward options are unavailable for this message or channel.");
        }
    }

    function original(ctx) {
        const ref = ctx.message?.message_reference;
        if (ref?.type !== 1 || !valid(ref.message_id) || !valid(ref.channel_id)) return;
        if (ref.guild_id && !valid(ref.guild_id)) return;
        return "https://discord.com/channels/" + (ref.guild_id || "@me") + "/" + ref.channel_id + "/" + ref.message_id;
    }

    ui.addMessageAction({
        label: "Forward with options…", place: { side: "after", row: "copy-link" },
        // Menu data may be incomplete. readSource validates the full object on press.
        visible: ctx => valid(ctx.messageId) && (ctx.message?.type == null || !!eligible(ctx.message)),
        onPress: start,
    });
    ui.addMessageAction({
        label: "Copy original message link", place: { side: "after", row: "copy-link" },
        visible: ctx => !!original(ctx),
        onPress(ctx) {
            const link = original(ctx);
            if (!link) return;
            ui.copy(link);
            ui.toast("Original message link copied.");
        },
    });
    phoenix.onAccountSwitch(dismiss);
    phoenix.onUnload(() => { dismiss(); releaseStay?.(); });
})();
