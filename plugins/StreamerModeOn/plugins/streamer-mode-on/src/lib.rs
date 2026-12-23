mod share;

use share::Share;
use std::cell::RefCell;
use sunbird::plugin::{
    gateway::{Filter, Payload, Subscription, subscribe},
    host::current_user,
    json::Value,
    tweaks::{Held, take},
    ui::toast,
};
use sunbird_sdk::{Event, Tweak, sound_volume};

#[derive(sunbird_sdk::Settings)]
struct Options {
    #[setting(
        key = "quiet",
        title = "Mute Discord app sounds",
        description = "Includes call rings and notification sounds. Voice and video keep playing.",
        default = true
    )]
    quiet: bool,
    #[setting(
        key = "sidebar",
        title = "Collapse the channel list",
        description = "Keeps the current conversation visible.",
        default = true
    )]
    sidebar: bool,
    #[setting(
        key = "counts",
        title = "Hide request counts",
        description = "Temporarily hides friend and message request counters.",
        default = false
    )]
    counts: bool,
}

#[derive(Clone, Copy, sunbird_sdk::Tag)]
enum Listener {
    Ready,
    Voice,
}

thread_local! {
    static WATCH: RefCell<Vec<Subscription>> = const { RefCell::new(Vec::new()) };
    static SHARE: RefCell<Share> = RefCell::new(Share::default());
    static EFFECTS: RefCell<Vec<Held>> = const { RefCell::new(Vec::new()) };
}

// Hold the replacements before releasing the previous set. Other plugins'
// sound levels and sidebar preferences remain in force when ours end.
fn apply(options: Options) {
    let mut next = Vec::new();
    if SHARE.with_borrow(|share| share.live) {
        let mut missing = Vec::new();
        for (enabled, name, label) in [
            (options.quiet, sound_volume(0), "sound mute"),
            (
                options.sidebar,
                Tweak::CollapseChannels.name().into(),
                "sidebar",
            ),
            (
                options.counts,
                Tweak::HideFriendRequestCount.name().into(),
                "friend count",
            ),
            (
                options.counts,
                Tweak::HideMessageRequestCount.name().into(),
                "message count",
            ),
        ] {
            if enabled {
                match take(&name) {
                    Ok(hold) => next.push(hold),
                    Err(_) => missing.push(label),
                }
            }
        }
        if !missing.is_empty() {
            toast(&format!(
                "Unavailable while sharing — {}",
                missing.join(", ")
            ));
        }
    }
    EFFECTS.set(next);
}

fn observe(share: &mut Share, state: &Value) -> bool {
    share.update(
        state.get("user_id").and_then(|v| v.unsigned()),
        state.get("session_id").and_then(|v| v.text()),
        state
            .get("channel_id")
            .and_then(|v| v.unsigned())
            .is_some_and(|id| id != 0),
        state
            .get("self_stream")
            .and_then(|v| v.boolean())
            .unwrap_or(false),
    )
}

struct StreamerModeOn;

#[sunbird_sdk::plugin(
    grants: [gateway],
    settings: Options,
    tags: Listener,
    platform: "windows-x86_64",
    enabled: false,
    description: "Partial streamer mode. Temporarily mutes app sounds and collapses the channel list when you share.",
    warning: "Local controls only. Messages, account details, invite links and desktop banners may remain visible. Does not switch Discord's built-in Streamer Mode.",
    author: "ImmortalWhisper",
    version: "1.0.0",
    min_sunbird: "2026.12.20.1856",
)]
impl Plugin for StreamerModeOn {
    async fn init() -> Result<(), String> {
        let any = Filter {
            channel: None,
            guild: None,
            author: None,
        };
        let ready = subscribe(Listener::Ready.into(), Event::Ready.name(), any)?;
        let voice = subscribe(Listener::Voice.into(), Event::VoiceStateUpdate.name(), any)?;
        WATCH.set(vec![ready, voice]);
        SHARE.with_borrow_mut(|s| s.reset(current_user(), None));
        Ok(())
    }

    async fn account_switched(user: u64) {
        SHARE.with_borrow_mut(|s| s.reset(Some(user), None));
        EFFECTS.set(Vec::new());
    }

    async fn setting_changed(_key: OptionsKey, options: Options) {
        apply(options);
    }

    async fn gateway_event(tag: Listener, payload: &Payload) {
        let data = payload.json();
        let changed = SHARE.with_borrow_mut(|share| match tag {
            Listener::Voice => {
                if share.user.is_none() {
                    share.user = current_user();
                }
                observe(share, &data)
            }
            Listener::Ready => {
                let Some(user) = data
                    .get("user")
                    .and_then(|v| v.get("id"))
                    .and_then(|v| v.unsigned())
                else {
                    return false;
                };
                if current_user().or(share.user).is_some_and(|id| id != user) {
                    return false;
                }
                share.reset(Some(user), data.get("session_id").and_then(|v| v.text()));
                if let Some(guilds) = data.get("guilds") {
                    for guild in guilds.items() {
                        if let Some(states) = guild.get("voice_states") {
                            if states.items().iter().any(|state| observe(share, state)) {
                                break;
                            }
                        }
                    }
                }
                true
            }
        });
        if changed {
            apply(Options::load());
        }
    }
}
