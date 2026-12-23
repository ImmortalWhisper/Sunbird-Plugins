// @description Choose a Go Live size and frame rate up to 720p at 30 FPS. Requires Sunbird PR #329.
// @version 0.1.0
// @author ImmortalWhisper
// @permissions go-live
// @platform windows-x86_64
// @enabled false

(() => {
  "use strict";

  const live = phoenix.goLive;
  if (phoenix.platform !== "windows" || !live || typeof live.setProfile !== "function") {
    throw new Error("LimitlessScreenshare requires the Windows x64 Go Live API from Sunbird PR #329.");
  }

  const savedKey = "appliedProfile";
  /** @typedef {{ width: number, height: number, fps: number }} Profile */
  /** @type {Profile | null} */
  let active = null;
  let closed = false;
  let querying = false;

  /** @param {string} message */
  function notify(message) {
    if (!closed) phoenix.ui.toast(message);
  }

  /** @param {Profile} profile */
  function summary(profile) {
    return `${profile.width} × ${profile.height} at ${profile.fps} FPS`;
  }

  // Validate both the editor and the saved profile. Always build a fresh
  // object so fields such as codec preferences cannot reach the runtime.
  /** @param {unknown} input @returns {Profile} */
  function validate(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new Error("Choose a profile and apply it again.");
    }
    const { width, height, fps } = /** @type {Profile} */ (input);
    if (!Number.isInteger(width) || width % 2 || width < 160 || width > 1280) {
      throw new Error("Width must be an even number from 160 to 1280.");
    }
    if (!Number.isInteger(height) || height % 2 || height < 90 || height > 720) {
      throw new Error("Height must be an even number from 90 to 720.");
    }
    if (!Number.isInteger(fps) || fps < 1 || fps > 30) {
      throw new Error("Frame rate must be a whole number from 1 to 30.");
    }
    return { width, height, fps };
  }

  function draft() {
    switch (editor.mode) {
      case "slides": return { width: 1280, height: 720, fps: 10 };
      case "motion": return { width: 960, height: 540, fps: 30 };
      case "compact": return { width: 640, height: 360, fps: 15 };
      case "custom": return editor;
      default: throw new Error("Select a preset or Custom.");
    }
  }

  const editor = phoenix.settings.define({
    mode: {
      type: "select", title: "Profile", default: "custom",
      description: "Apply your choice below. An active share keeps its current settings.",
      options: [
        { value: "custom", label: "Custom" },
        { value: "slides", label: "Slides · 1280 × 720 at 10 FPS" },
        { value: "motion", label: "Motion · 960 × 540 at 30 FPS" },
        { value: "compact", label: "Compact · 640 × 360 at 15 FPS" }
      ]
    },
    width: {
      type: "number", title: "Custom width", default: 1280,
      description: "160–1280 pixels, even numbers only."
    },
    height: {
      type: "number", title: "Custom height", default: 720,
      description: "90–720 pixels, even numbers only."
    },
    fps: {
      type: "number", title: "Custom frame rate", default: 24,
      description: "1–30 frames per second."
    },
    apply: {
      type: "button", title: "Apply to future shares",
      onPress() {
        try {
          const profile = validate(draft());
          live.setProfile(profile);
          active = profile;
        } catch (error) {
          return notify(`Profile unchanged. ${String(error)}`);
        }
        try {
          phoenix.storage.set(savedKey, active);
          notify(`Next share · ${summary(active)}`);
        } catch {
          notify("Applied for this session. Could not save the profile.");
        }
      }
    },
    reset: {
      type: "button", title: "Use Discord defaults",
      description: "Clear the applied profile. Keep the custom values in the editor.",
      onPress() {
        try {
          if (active) live.setProfile(null);
          active = null;
        } catch {
          return notify("Could not release the current profile.");
        }
        try {
          phoenix.storage.delete(savedKey);
          notify("Future shares use Discord’s settings.");
        } catch {
          notify("Cleared for now. The saved profile may return on reload.");
        }
      }
    },
    check: {
      type: "button", title: "Check applied and last share settings",
      onPress() {
        const next = active ? summary(active) : "Discord defaults";
        try {
          const last = live.status();
          notify(`Next · ${next}\nLast encoder request · ${last ? summary(last.sent) : "none"}`);
        } catch {
          notify(`Next · ${next}\nLast encoder request unavailable.`);
        }
      }
    },
    stats: {
      type: "button", title: "Check live video",
      description: "Show the sender’s measured resolution and frame rate when available.",
      async onPress() {
        if (querying || closed) return;
        querying = true;
        try {
          const report = await live.stats();
          if (!report) return notify("No active share.");
          if (report.idle) return notify("Waiting for a viewer.");
          const resolution = report.resolution || "Resolution unavailable";
          const rate = typeof report.fps === "number" && Number.isFinite(report.fps)
            ? `${report.fps.toFixed(1)} FPS` : "Frame rate unavailable";
          notify(`${resolution} · ${rate}`);
        } catch {
          notify("Live video statistics unavailable.");
        } finally {
          querying = false;
        }
      }
    }
  });

  phoenix.onUnload(() => {
    closed = true;
    if (active) live.setProfile(null);
  });

  try {
    const saved = phoenix.storage.get(savedKey);
    if (saved !== undefined && saved !== null) {
      const profile = validate(saved);
      live.setProfile(profile);
      active = profile;
    }
  } catch (error) {
    notify(`Saved profile inactive. ${String(error)}`);
  }
})();
