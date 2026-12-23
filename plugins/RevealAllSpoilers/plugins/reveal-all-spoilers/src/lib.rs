mod logic;

use std::cell::RefCell;

use exports::sunbird::plugin::ui_handler;
use logic::{Selection, spoiler_text};
use sunbird::plugin::{
    entities::{AttachmentFlags, Message, MessageFlags},
    gateway::{Filter, Payload, Subscription, subscribe},
    host::sleep,
    stores::drawn_message,
    types::{Icon, Place},
    ui::{
        Action, Align, Button, ButtonStyle, Choice, Component, Decorator, Image, MessageAction,
        Mounted, Node, Piece, Rendered, Space, Stack, UiError, add_message_action, current_place,
        decorate, mount, open_page, toast,
    },
};
use sunbird_sdk::{Decoration, Event, Slot};

const SHOW_ONE: u32 = 1;
const HIDE_ONE: u32 = 2;
const SHOW_CHANNEL: u32 = 3;
const HIDE_CHANNEL: u32 = 4;
const HEADER: u32 = 5;
const GALLERY: u32 = 6;

struct Controls {
    lines: Decorator,
    _actions: Vec<Action>,
    _header: Option<(Node, Mounted)>,
    _updates: Option<Subscription>,
}

thread_local! {
    static CONTROLS: RefCell<Option<Controls>> = const { RefCell::new(None) };
    static SELECTED: RefCell<Selection> = RefCell::new(Selection::default());
    static PAGE: RefCell<Option<Mounted>> = const { RefCell::new(None) };
}

fn refresh(id: Option<u64>) {
    CONTROLS.with_borrow(|controls| {
        if let Some(controls) = controls {
            controls.lines.invalidate(id);
        }
    });
}

fn header() -> Option<(Node, Mounted)> {
    let node = Node::create(
        HEADER,
        &Component::Button(Button {
            label: "Toggle text spoilers in this channel".into(),
            icon: Some(Icon::Mana("ChatEye".into())),
            style: ButtonStyle::Icon,
            active: false,
            disabled: false,
        }),
    )
    .ok()?;
    let mounted = mount(Slot::HeaderActions.name(), &node).ok()?;
    Some((node, mounted))
}

fn set_channel(channel: u64, reveal: bool) {
    SELECTED.with_borrow_mut(|s| s.set_channel(channel, reveal));
    refresh(None);
    toast(if reveal {
        "Showing all text spoilers in this channel"
    } else {
        "Text spoiler previews hidden"
    });
}

fn preview(message: &Message) -> Option<String> {
    if message
        .flags()
        .contains(MessageFlags::HIDDEN_SUSPENDED_USER)
    {
        return None;
    }
    spoiler_text(&message.content()?)
}

/// The native attachment masks stay untouched. Only the explicit gallery
/// action creates image nodes, so channel toggles cannot fetch images.
fn images(message: &Message) -> Vec<Image> {
    let Some(channel) = message.channel() else {
        return vec![];
    };
    if message
        .flags()
        .contains(MessageFlags::HIDDEN_SUSPENDED_USER)
    {
        return vec![];
    }
    let attachments = message.attachments();
    if attachments.is_empty() {
        return vec![];
    }
    let Some(raw) = message.json().get("attachments") else {
        return vec![];
    };
    attachments
        .into_iter()
        .zip(raw.items())
        .filter_map(|(file, fields)| {
            let id = file.id()?;
            if fields.get("id")?.unsigned()? != id {
                return None;
            }
            let sensitive = file.flags().intersects(
                AttachmentFlags::CONTAINS_EXPLICIT_MEDIA
                    | AttachmentFlags::CONTAINS_GORE_CONTENT
                    | AttachmentFlags::CONTAINS_SELF_HARM_CONTENT,
            );
            let name = file.filename()?;
            let mime = file.content_type()?;
            let url = [file.proxy_url(), file.url()]
                .into_iter()
                .flatten()
                .find(|link| logic::spoiler_image(channel, id, &name, &mime, link, sensitive))?;
            let dimension = |key| u32::try_from(fields.get(key)?.unsigned()?).ok();
            let (width, height) = logic::fit(dimension("width")?, dimension("height")?)?;
            Some(Image { url, width, height })
        })
        .collect()
}

fn open_gallery(message: &Message) -> Result<(), UiError> {
    let pictures = images(message);
    if pictures.is_empty() {
        toast("No spoiler images available");
        return Ok(());
    }
    let root = Node::create(
        GALLERY,
        &Component::Column(Stack {
            gap: Space::Md,
            align: Align::Center,
            wrap: false,
        }),
    )?;
    if let Some(text) = preview(message) {
        root.insert(&Node::create_markup(0, &text)?, None);
    }
    for picture in pictures {
        root.insert(&Node::create(0, &Component::Image(picture))?, None);
    }
    PAGE.set(Some(open_page("Message spoilers", &root)?));
    Ok(())
}

struct RevealAllSpoilers;

#[sunbird_sdk::plugin(
    grants: [gateway],
    platform: "windows-x86_64",
    description: "Reveal text spoilers by message or channel and preview a message's spoiler images",
    version: "1.0.0",
    author: "ImmortalWhisper",
)]
impl Plugin for RevealAllSpoilers {
    async fn init() -> Result<(), String> {
        let lines = decorate(0, Decoration::MessageContentMarkup.name(), 0)?;
        let mut actions = Vec::new();
        for (tag, label) in [
            (SHOW_ONE, "Reveal text spoilers in this message"),
            (HIDE_ONE, "Hide text spoilers in this message"),
            (GALLERY, "Preview spoiler images and text"),
            (SHOW_CHANNEL, "Reveal text spoilers in this channel"),
            (HIDE_CHANNEL, "Hide text spoilers in this channel"),
        ] {
            actions.push(add_message_action(
                tag,
                &MessageAction {
                    row: Choice {
                        label: label.into(),
                        icon: Some(Icon::Mana("ChatEye".into())),
                        danger: false,
                    },
                    conditional: true,
                    priority: 0,
                    children: Vec::new(),
                },
            )?);
        }
        let updates = subscribe(
            0,
            Event::MessageUpdate.name(),
            Filter {
                channel: None,
                guild: None,
                author: None,
            },
        )
        .ok();
        CONTROLS.set(Some(Controls {
            lines,
            _actions: actions,
            _header: header(),
            _updates: updates,
        }));
        Ok(())
    }

    fn action_visible(tag: u32, message: &Message) -> bool {
        let (Some(channel), Some(id)) = (message.channel(), message.id()) else {
            return false;
        };
        SELECTED.with_borrow(|s| match tag {
            SHOW_ONE | HIDE_ONE => {
                s.shows(channel, id) == (tag == HIDE_ONE) && preview(message).is_some()
            }
            SHOW_CHANNEL => !s.whole(channel),
            HIDE_CHANNEL => s.whole(channel),
            GALLERY => !images(message).is_empty(),
            _ => false,
        })
    }

    async fn message_action(tag: u32, _child: Option<u32>, message: &Message) {
        let (Some(channel), Some(id)) = (message.channel(), message.id()) else {
            return;
        };
        match tag {
            SHOW_ONE | HIDE_ONE => {
                let changed =
                    SELECTED.with_borrow_mut(|s| s.set_message(channel, id, tag == SHOW_ONE));
                refresh(changed);
            }
            SHOW_CHANNEL | HIDE_CHANNEL => set_channel(channel, tag == SHOW_CHANNEL),
            GALLERY => {
                if open_gallery(message).is_err() {
                    toast("Could not open spoiler images");
                }
            }
            _ => {}
        }
    }

    async fn ui_event(tag: u32, event: ui_handler::Event, place: Place) {
        if tag == GALLERY && matches!(event, ui_handler::Event::Dismissed) {
            PAGE.set(None);
        }
        if tag == HEADER && matches!(event, ui_handler::Event::Press) {
            if let Some(channel) = place.channel.or_else(|| current_place().channel) {
                let on = SELECTED.with_borrow(|s| s.whole(channel));
                set_channel(channel, !on);
            } else {
                toast("Open a channel first");
            }
        }
    }

    fn render(_tag: u32, id: u64) -> Option<Rendered> {
        if !SELECTED.with_borrow(|s| s.wants_row(id)) {
            return None;
        }
        // Read the row Phoenix just drew. No background history requests,
        // SQL scan, rewrite of the message, or separate content cache.
        let message = drawn_message(id)?;
        let channel = message.channel()?;
        if !SELECTED.with_borrow(|s| s.shows(channel, id)) {
            return None;
        }
        Some(Rendered {
            pieces: vec![Piece {
                text: preview(&message)?,
                color: None,
                icons: vec![],
            }],
            tint: None,
        })
    }

    async fn gateway_event(_tag: u32, payload: &Payload) {
        if !SELECTED.with_borrow(Selection::active) {
            return;
        }
        let (Some(channel), Some(id)) = (payload.channel(), payload.id()) else {
            return;
        };
        if SELECTED.with_borrow(|s| s.shows(channel, id)) {
            // Allow Phoenix to replace the rendered row after an edit.
            sleep(100).await;
            refresh(Some(id));
        }
    }

    async fn account_switched(_user: u64) {
        SELECTED.set(Selection::default());
        PAGE.set(None);
        refresh(None);
    }
}
