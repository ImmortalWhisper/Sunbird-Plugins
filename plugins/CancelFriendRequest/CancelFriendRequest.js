// @description Cancel an outgoing friend request from a user's context menu after confirmation.
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions gateway discord-read discord-write
// @enabled false

(() => {
   const path = "/users/@me/relationships";
   const query = `
      SELECT json_extract(CAST(v AS TEXT), '$.id') AS id
        FROM relationships
       WHERE CASE WHEN json_valid(CAST(v AS TEXT))
                  THEN json_extract(CAST(v AS TEXT), '$.type') = 4 END
         AND (SELECT json_extract(CAST(v AS TEXT), '$.id') FROM meta WHERE k = 'me') = ?`;

   /** @type {Set<string>} */
   const outgoing = new Set();
   /** @type {string | null} */
   let owner = null;
   /** @type {string | null} */
   let selected = null;
   let revision = 0;
   let queryNumber = 0;
   let stopped = false;
   let busy = false;

   /** @param {unknown} id @returns {id is string} */
   function validId(id) {
      return typeof id === "string" && /^[1-9]\d{0,19}$/.test(id);
   }

   function invalidate() {
      ++revision;
      ++queryNumber;
      owner = null;
      outgoing.clear();
   }

   async function refresh(delay = 0) {
      const ticket = ++queryNumber;
      if (delay) await phoenix.sleep(delay);
      if (stopped || ticket !== queryNumber) return;
      const me = phoenix.here?.().userId;
      if (!validId(me) || (selected && me !== selected)) { invalidate(); return; }
      try {
         const rows = await phoenix.stores.sql(query, me);
         if (stopped || ticket !== queryNumber) return;
         if (phoenix.here?.().userId !== me) { invalidate(); return; }
         owner = me;
         outgoing.clear();
         for (const {id} of rows) {
            if (validId(id) && id !== me) outgoing.add(id);
         }
      } catch {
         if (ticket === queryNumber) invalidate();
      }
   }

   /** @param {Phoenix.MenuContext} ctx */
   function visible(ctx) {
      return !stopped && ctx.target === "user" && ctx.currentUserId === owner &&
         ctx.id === ctx.userId && outgoing.has(ctx.id);
   }

   /** @param {string} id */
   async function verify(id) {
      const response = await phoenix.discord.get(path);
      if (response.status !== 200) throw new Error("Relationship list unavailable");
      const all = response.json();
      if (!Array.isArray(all)) throw new Error("Invalid relationship list");
      const matches = all.filter(row => row?.id === id);
      const row = matches[0];
      if (matches.length !== 1 || row.type !== 4 || row.user?.id !== id ||
          typeof row.user.username !== "string" || !/^[a-zA-Z0-9._]{1,32}$/.test(row.user.username)) {
         return null;
      }
      return {username: row.user.username, since: row.since};
   }

   /** @param {Phoenix.MenuContext} ctx */
   async function cancel(ctx) {
      if (busy || !visible(ctx)) return;
      const start = revision;
      const current = () => start === revision && visible(ctx) &&
         phoenix.here?.().userId === ctx.currentUserId;
      if (!current()) return;
      busy = true;
      let sent = false;
      try {
         const before = await verify(ctx.id);
         if (!current()) return;
         if (!before) {
            outgoing.delete(ctx.id);
            phoenix.ui.toast("Could not verify an outgoing request.");
            return;
         }
         const choice = await phoenix.ui.choose({
            title: "Cancel friend request?",
            message: "Recipient: @" + before.username + " (" + ctx.id + ").\n" +
               "If they accept between the final check and cancellation, this could remove the new friendship.",
            options: ["Keep request", {label: "Cancel request", danger: true}]
         });
         if (choice !== 1 || !current()) return;

         // Discord uses the same endpoint for several kinds of relationship.
         const after = await verify(ctx.id);
         if (!current()) return;
         if (!after || before.username !== after.username || before.since !== after.since) {
            outgoing.delete(ctx.id);
            phoenix.ui.toast("The request changed. Nothing was canceled.");
            return;
         }
         sent = true;
         const result = await phoenix.discord.delete(path + "/" + ctx.id);
         if (stopped || phoenix.here?.().userId !== ctx.currentUserId) return;
         if (result.status !== 204) throw new Error("Unexpected cancellation response");
         ++queryNumber;
         outgoing.delete(ctx.id);
         phoenix.ui.toast("Friend request canceled.");
      } catch {
         if (!stopped && phoenix.here?.().userId === ctx.currentUserId) {
            phoenix.ui.toast(sent
               ? "Cancellation unconfirmed. Check Pending before trying again."
               : "Could not check the request. Nothing was canceled.");
         }
      } finally {
         busy = false;
      }
   }

   if (!phoenix.ui.addMenuAction) throw new Error("User menus are unavailable in this build.");
   phoenix.ui.addMenuAction({
      target: "user",
      label: "Cancel friend request",
      danger: true,
      visible,
      onPress: cancel
   });
   phoenix.onAccountSwitch(id => { selected = id; invalidate(); void refresh(); });
   phoenix.onUnload(() => { stopped = true; invalidate(); });
   for (const key of ["ready", "relationshipAdd", "relationshipUpdate", "relationshipRemove"]) {
      const event = phoenix.gateway[key];
      if (event) phoenix.on(event, () => { invalidate(); void refresh(500); });
   }
   void (async () => {
      while (!stopped) {
         await refresh();
         await phoenix.sleep(owner ? 90000 : 5000);
      }
   })();
})();
