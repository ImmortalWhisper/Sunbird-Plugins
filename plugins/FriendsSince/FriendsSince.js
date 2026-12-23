// @description Show Discord's recorded friendship date beside friends' names and in their user menus.
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions gateway

(() => {
   const sql = `
      SELECT json_extract(CAST(v AS TEXT), '$.id') AS id,
             json_extract(CAST(v AS TEXT), '$.since') AS since
        FROM relationships
       WHERE CASE WHEN json_valid(CAST(v AS TEXT))
                  THEN json_extract(CAST(v AS TEXT), '$.type') = 1 END
         AND (SELECT json_extract(CAST(v AS TEXT), '$.id') FROM meta WHERE k = 'me') = ?`;

   /** @type {string | null} */
   let owner = null;
   /** @type {string | null} */
   let selected = null;
   let generation = 0;
   let dates = new Map();
   let stopped = false;
   const settings = phoenix.settings.define({
      showDates: {
         type: "switch",
         title: "Show dates beside names",
         description: "Includes profiles, member lists and DMs. Turn off for menu access only.",
         default: true,
         onChange() { names?.update?.(); }
      }
   });
   const names = phoenix.ui.addMemberDecoration?.({
      render({userId}) {
         const date = dates.get(userId);
         return settings.showDates && date ? "Friends since " + date : null;
      }
   });

   /** @param {unknown} value */
   function utcDay(value) {
      if (typeof value !== "string") return null;
      const match = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.exec(value);
      if (!match) return null;
      const day = new Date(match[1] + "T00:00:00Z");
      if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== match[1]) return null;
      // Discord sends microseconds. Normalize them before handing the ISO date to QuickJS.
      const instant = Date.parse(value.replace(/\.(\d{3})\d+/, ".$1"));
      if (!(instant >= Date.UTC(2015, 0, 1) && instant <= Date.now())) return null;
      return new Date(instant).toISOString().slice(0, 10);
   }

   function clear() {
      ++generation;
      owner = null;
      dates.clear();
      names?.update?.();
   }

   async function refresh(delay = 0) {
      const ticket = ++generation;
      if (delay) await phoenix.sleep(delay);
      if (stopped || ticket !== generation) return;
      const me = phoenix.here?.().userId;
      if (!me || (selected && selected !== me)) { clear(); return; }
      const next = new Map();
      try {
         const rows = await phoenix.stores.sql(sql, me);
         for (const {id, since} of rows) {
            if (typeof id !== "string" || !/^[1-9]\d{0,19}$/.test(id) || id === me) continue;
            const date = utcDay(since);
            if (date) next.set(id, date);
         }
      } catch {
         // The cache may be unavailable early in startup.
         if (ticket === generation) clear();
         return;
      }
      if (stopped || ticket !== generation) return;
      if (phoenix.here?.().userId !== me) { clear(); return; }
      const changed = owner !== me || dates.size !== next.size ||
         [...next].some(([id, date]) => dates.get(id) !== date);
      owner = me;
      dates = next;
      if (changed) names?.update?.();
   }

   try {
      phoenix.ui.addMenuAction?.({
         target: "user",
         label: "Friends since",
         visible: ({id, currentUserId}) => currentUserId === owner && dates.has(id),
         async onPress({id, currentUserId}) {
            if (!currentUserId || currentUserId !== owner) return;
            await refresh();
            const date = currentUserId === owner && dates.get(id);
            if (!date) { phoenix.ui.toast("Friendship date unavailable."); return; }
            await phoenix.ui.choose({
               title: "Friends since " + date,
               message: "Discord recorded this date for your friendship (UTC). It may reflect when the request was sent.",
               options: ["Close"]
            });
         }
      });
   } catch {
      if (!names) throw new Error("This build supports neither user menus nor name decorations.");
   }

   phoenix.onAccountSwitch(id => { selected = id; clear(); void refresh(); });
   phoenix.onUnload(() => { stopped = true; ++generation; });
   for (const key of ["ready", "relationshipAdd", "relationshipUpdate", "relationshipRemove"]) {
      const event = phoenix.gateway[key];
      // Events can be for a background account. Only read the foreground account's cache.
      if (event) phoenix.on(event, () => { void refresh(500); });
   }
   void (async () => {
      while (!stopped) {
         await refresh();
         await phoenix.sleep(owner ? 90000 : 5000);
      }
   })();
})();
