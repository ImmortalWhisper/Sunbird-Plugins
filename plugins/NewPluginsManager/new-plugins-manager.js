// @description Get a banner when new Windows plugins appear in Sunbird's official catalog.
// @version 1.0.0
// @author ImmortalWhisper
// @platform windows-x86_64
// @permissions http

(() => {
  "use strict";

  const registry = "https://plugins.sunbird.tools/index.json";
  const assets = "https://assets.sunbird.tools/";
  const accepted = new Set(["desktop", "windows", "windows-x86", "windows-x86_64"]);
  let stopped = false;
  let busy = false;

  /** @typedef {{name: string, description: string}} Entry */
  /** @typedef {{seen: string[], recent: Entry[], checked: string}} Snapshot */

  const settings = phoenix.settings.define({
    channel: {
      type: "select",
      title: "Catalog channel",
      description: "Match your Sunbird channel. Each channel has its own history.",
      options: [
        { value: "prerelease", label: "Prerelease" },
        { value: "stable", label: "Stable" }
      ],
      default: "prerelease"
    },
    automatic: {
      type: "switch",
      title: "Check automatically",
      description: "Check shortly after startup and every hour while Sunbird runs.",
      default: true
    },
    check: {
      type: "button",
      title: "Check now",
      description: "The first successful check records current plugins silently.",
      onPress() { void check(true); }
    },
    recent: {
      type: "button",
      title: "Recent additions",
      description: "See the last 50 additions and the time of the last successful check.",
      onPress() { showRecent(settings.channel); }
    }
  });

  /** @param {string} url */
  async function read(url) {
    const response = await phoenix.fetch(url, { redirectHosts: [] });
    if (!response.ok) throw new Error("Catalog request failed");
    const text = response.text();
    if (text.length > 1024 * 1024) throw new Error("Catalog too large");
    return JSON.parse(text);
  }

  /** @param {unknown} entries */
  function windowsEntries(entries) {
    if (!Array.isArray(entries) || !entries.length) throw new Error("Missing catalog");
    /** @type {Map<string, Entry>} */
    const matches = new Map();
    /** @type {Set<string>} */
    const names = new Set();
    for (const item of entries) {
      if (!item || typeof item.name !== "string" ||
          !/^[a-zA-Z0-9_-]{1,64}$/.test(item.name) || typeof item.description !== "string") {
        throw new Error("Invalid plugin entry");
      }
      names.add(item.name);
      const target = item.platform;
      if (target !== undefined) {
        const list = Array.isArray(target) ? target : [target];
        if (!list.every(value => typeof value === "string")) throw new Error("Invalid platform");
        if (!list.some(value => accepted.has(value))) continue;
      }
      if (!matches.has(item.name)) {
        matches.set(item.name, {
          name: item.name,
          description: item.description.replace(/\s+/g, " ").trim().slice(0, 240)
        });
      }
    }
    return { names, matches };
  }

  /** @param {string} channel */
  async function catalog(channel) {
    const path = channel === "stable" ? "" : "prerelease/";
    const [bundled, index] = await Promise.all([
      read(assets + path + "plugins/index.json"), read(registry)
    ]);
    if (index?.schema !== 1) throw new Error("Unknown registry schema");
    const site = windowsEntries(bundled);
    const releases = windowsEntries(index.plugins);
    // A registry entry supersedes an older site copy even when only mobile releases exist.
    for (const name of releases.names) site.matches.delete(name);
    for (const [name, entry] of releases.matches) site.matches.set(name, entry);
    if (!site.matches.size) throw new Error("Empty Windows catalog");
    return site.matches;
  }

  /** @param {string} channel @returns {Snapshot | undefined} */
  function history(channel) {
    return phoenix.storage.get("catalog-v1-" + channel);
  }

  /** @param {string} channel */
  function showRecent(channel) {
    const saved = history(channel);
    if (!saved) {
      phoenix.ui.toast("Run Check now to record this catalog.");
      return;
    }
    const rows = saved.recent.map(item => item.name + "\n" + item.description);
    void phoenix.ui.showSheet({
      title: "Recent additions (" + channel + ")",
      text: "Last checked " + saved.checked + "\n\n" +
        (rows.join("\n\n") || "No new plugins since the first check.") +
        "\n\nFind these names in Settings > Sunbird > Plugin Catalog.",
      options: ["Close"]
    }).catch(() => {
      if (!stopped) phoenix.ui.toast("Could not open the list.");
    });
  }

  /** @param {boolean} manual */
  async function check(manual) {
    if (stopped) return;
    if (busy) {
      if (manual) phoenix.ui.toast("A catalog check is already running.");
      return;
    }
    const channel = settings.channel;
    busy = true;
    try {
      const entries = await catalog(channel);
      if (stopped || channel !== settings.channel || (!manual && !settings.automatic)) return;
      const saved = history(channel);
      const seen = new Set(saved?.seen);
      const added = saved ? [...entries.values()].filter(item => !seen.has(item.name)) : [];
      for (const name of entries.keys()) seen.add(name);
      const next = {
        seen: [...seen],
        recent: [...added, ...(saved?.recent ?? [])].slice(0, 50),
        checked: new Date().toISOString()
      };
      phoenix.storage.set("catalog-v1-" + channel, next);
      if (added.length) {
        const names = added.slice(0, 3).map(item => item.name).join(", ");
        const more = added.length > 3 ? " and " + (added.length - 3) + " more" : "";
        phoenix.ui.notify({
          title: added.length === 1 ? "New Sunbird plugin" : added.length + " new Sunbird plugins",
          body: names + more,
          durationMs: 12000,
          onPress() { showRecent(channel); }
        });
      } else if (manual) {
        phoenix.ui.toast(saved ? "No new plugins." : "Tracking " + entries.size + " Windows plugins.");
      }
    } catch {
      if (stopped) return;
      phoenix.log.warn("Catalog check failed. Try Check now later.");
      if (manual) phoenix.ui.toast("Catalog check failed. Try again later.");
    } finally {
      busy = false;
    }
  }

  phoenix.onUnload(() => { stopped = true; });
  async function poll() {
    await phoenix.sleep(15000);
    while (!stopped) {
      if (settings.automatic) await check(false);
      if (!stopped) await phoenix.sleep(3600000);
    }
  }
  void poll().catch(() => {
    if (!stopped) phoenix.log.warn("Automatic checks stopped. Reload the plugin to resume.");
  });
})();
