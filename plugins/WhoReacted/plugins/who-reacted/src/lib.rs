mod model;

use exports::sunbird::plugin::ui_handler::Event;
use model::{Group, PAGE, Pages};
use std::cell::RefCell;
use sunbird::plugin::{
    discord::get,
    entities::Message,
    gateway::{Filter, Payload, Subscription, subscribe},
    host::current_user,
    json::{Kind, Value},
    types::{Icon, Place},
    ui::{
        self, Action, Align, Button, ButtonStyle, Choice, Component, Decorator, Dialog, DialogSize,
        Glyph, GlyphArt, Image, MessageAction, Mounted, Node, Piece, Rendered, Scroll, Select,
        SelectEntry, Space, Stack, Text, TextStyle, UiError,
    },
};

struct Person {
    id: u64,
    name: String,
    image: String,
}

fn person(user: &Value) -> Option<Person> {
    let id = user.get("id")?.unsigned()?;
    let name = user
        .get("global_name")
        .and_then(|s| s.text())
        .map(|s| model::clean(&s));
    let handle = user
        .get("username")
        .and_then(|s| s.text())
        .map(|s| model::clean(&s));
    let name = match (name, handle) {
        (Some(name), Some(handle)) if !name.is_empty() && name != handle => {
            format!("{name}  @{handle}")
        }
        (_, Some(handle)) if !handle.is_empty() => format!("@{handle}"),
        _ => format!("User {id}"),
    };
    let hash = user.get("avatar").and_then(|v| v.text());
    let discriminator = user
        .get("discriminator")
        .and_then(|v| v.unsigned())
        .and_then(|n| u32::try_from(n).ok())
        .unwrap_or(0);
    Some(Person {
        id,
        name,
        image: model::avatar(id, hash.as_deref(), discriminator),
    })
}

fn choices(message: &Value) -> Vec<Group> {
    let mut groups = Vec::new();
    let Some(list) = message.get("reactions") else {
        return groups;
    };
    for (slot, r) in list.items().iter().enumerate() {
        let Some(emoji) = r.get("emoji") else {
            continue;
        };
        let Some(name) = emoji.get("name").and_then(|v| v.text()) else {
            continue;
        };
        let custom = emoji.get("id").and_then(|v| v.unsigned());
        let total = r.get("count").and_then(|v| v.unsigned()).unwrap_or(0);
        let details = r.get("count_details");
        let number = |key| details.as_ref()?.get(key)?.unsigned();
        groups.extend(model::groups(
            slot,
            &name,
            custom,
            total,
            number("normal"),
            number("burst"),
        ));
    }
    groups
}

type ResultNode = Result<Node, UiError>;

fn label(text: &str, style: TextStyle) -> ResultNode {
    Node::create(
        0,
        &Component::Text(Text {
            value: text.into(),
            style,
            color: None,
        }),
    )
}

fn row() -> ResultNode {
    Node::create(
        0,
        &Component::Row(Stack {
            gap: Space::Sm,
            align: Align::Center,
            wrap: false,
        }),
    )
}

fn button(tag: u32, label: &str, enabled: bool) -> ResultNode {
    Node::create(
        tag,
        &Component::Button(Button {
            label: label.into(),
            style: ButtonStyle::Secondary,
            active: false,
            disabled: !enabled,
            icon: None,
        }),
    )
}

struct Gallery {
    _mounted: Mounted,
    tag: u32,
    root: Node,
    body: Node,
    pages: Pages,
    groups: Vec<Group>,
}

impl Gallery {
    fn open(tag: u32, groups: Vec<Group>) -> Result<Self, UiError> {
        let root = Node::create(
            tag,
            &Component::Column(Stack {
                gap: Space::Md,
                align: Align::Stretch,
                wrap: false,
            }),
        )?;
        let select = Select {
            entries: groups
                .iter()
                .enumerate()
                .map(|(i, g)| SelectEntry {
                    value: i.to_string(),
                    label: g.label.clone(),
                })
                .collect(),
            selected: Some("0".into()),
        };
        root.insert(&Node::create_select(tag + 1, &select)?, None);
        let body = label("Loading people…", TextStyle::Muted)?;
        root.insert(&body, None);
        let mounted = ui::open_dialog(
            &Dialog {
                title: "Who reacted?".into(),
                subtitle: None,
                size: DialogSize::Medium,
            },
            &root,
            None,
        )?;
        Ok(Self {
            _mounted: mounted,
            tag,
            root,
            body,
            pages: Pages::default(),
            groups,
        })
    }

    fn replace(&mut self, body: Node) {
        self.root.remove(&self.body);
        self.root.insert(&body, None);
        self.body = body;
    }

    fn show(&mut self, result: Result<&[Person], &str>) -> Result<(), UiError> {
        let body = Node::create(
            0,
            &Component::Column(Stack {
                gap: Space::Sm,
                align: Align::Stretch,
                wrap: false,
            }),
        )?;
        match result {
            Err(reason) => body.insert(&label(reason, TextStyle::Body)?, None),
            Ok([]) => body.insert(
                &label("No one is listed for this reaction.", TextStyle::Muted)?,
                None,
            ),
            Ok(people) => {
                let scroll = Node::create(
                    0,
                    &Component::Scroll(Scroll {
                        max_height: Some(360),
                        columns: 1,
                    }),
                )?;
                for p in people.iter().take(PAGE) {
                    let line = row()?;
                    if let Ok(image) = Node::create(
                        0,
                        &Component::Image(Image {
                            url: p.image.clone(),
                            width: 32,
                            height: 32,
                        }),
                    ) {
                        line.insert(&image, None);
                    }
                    line.insert(&label(&p.name, TextStyle::Body)?, None);
                    scroll.insert(&line, None);
                }
                body.insert(&scroll, None);
            }
        }
        let nav = row()?;
        nav.insert(
            &button(self.tag + 2, "Previous", !self.pages.cursors.is_empty())?,
            None,
        );
        nav.insert(
            &label(
                &format!("Page {}", self.pages.cursors.len() + 1),
                TextStyle::Muted,
            )?,
            None,
        );
        nav.insert(
            &button(self.tag + 3, "Next", self.pages.next.is_some())?,
            None,
        );
        nav.insert(&button(self.tag + 4, "Refresh", true)?, None);
        body.insert(&nav, None);
        self.replace(body);
        Ok(())
    }
}

// Optional enhancement on hosts with a reaction decoration. Keep only the last
// inspected message and only its explicitly requested first pages.
struct Preview {
    account: u64,
    message: u64,
    channel: u64,
    groups: Vec<Group>,
    images: Vec<Vec<String>>,
}

#[derive(Default)]
struct State {
    _action: Option<Action>,
    _events: Vec<Subscription>,
    decorator: Option<Decorator>,
    preview: Option<Preview>,
    gallery: Option<Gallery>,
    tag: u32,
    revision: u64,
}

impl State {
    fn clear(&mut self) {
        self.revision += 1;
        self.gallery = None;
        if let Some(prev) = self.preview.take()
            && let Some(decorator) = &self.decorator
        {
            decorator.invalidate(Some(prev.message));
        }
    }
}

thread_local! { static STATE: RefCell<State> = RefCell::default(); }

async fn read(path: String) -> Result<Vec<Value>, &'static str> {
    let response = get(path)
        .await
        .map_err(|_| "Discord could not be reached.")?;
    match response.status {
        200 => {
            let list = Value::parse(&response.body)
                .filter(|v| matches!(v.kind(), Kind::Array))
                .ok_or("Unexpected response from Discord.")?;
            Ok(list.items())
        }
        403 | 404 => Err("This message or reaction is no longer available."),
        429 => Err("Discord limited this request. Try again later."),
        _ => Err("Discord could not load this list."),
    }
}

async fn load() {
    let request = STATE.with_borrow_mut(|s| {
        let g = s.gallery.as_mut()?;
        let p = s.preview.as_ref()?;
        if current_user() != Some(p.account) {
            return None;
        }
        let group = &g.groups[g.pages.group];
        let path = group.path(p.channel, p.message, g.pages.cursors.last().copied());
        if let Ok(loading) = label("Loading people…", TextStyle::Muted) {
            g.replace(loading);
        }
        s.revision += 1;
        Some((path, s.revision, p.account))
    });
    let Some((path, revision, account)) = request else {
        return;
    };
    let answer = read(path).await.and_then(|list| {
        list.iter()
            .map(person)
            .collect::<Option<Vec<_>>>()
            .ok_or("Invalid reaction list.")
    });
    STATE.with_borrow_mut(|s| {
        if s.revision != revision || current_user() != Some(account) {
            return;
        }
        let Some(g) = &mut s.gallery else { return };
        g.pages.next = None;
        if let Ok(people) = &answer {
            if people.len() > PAGE {
                g.pages.next = Some(people[PAGE - 1].id);
            }
            if g.pages.cursors.is_empty()
                && s.decorator.is_some()
                && let Some(p) = &mut s.preview
            {
                p.images[g.pages.group] = people.iter().take(3).map(|v| v.image.clone()).collect();
                if let Some(dec) = &s.decorator {
                    dec.invalidate(Some(p.message));
                }
            }
        }
        if g.show(answer.as_deref().map_err(|s| *s)).is_err() {
            ui::toast("Could not display this page.");
        }
    });
}

struct WhoReacted;

#[sunbird_sdk::plugin(
    platform: "windows-x86_64",
    grants: [discord_read, gateway],
    description: "Browse avatars and names by reaction from the message menu",
    version: "1.0.0",
    author: "ImmortalWhisper",
)]
impl Plugin for WhoReacted {
    async fn init() -> Result<(), String> {
        let action = ui::add_message_action(
            0,
            &MessageAction {
                row: Choice {
                    label: "Who reacted?".into(),
                    icon: Some(Icon::Mana("People".into())),
                    danger: false,
                },
                priority: 0,
                conditional: false,
                children: vec![],
            },
        )
        .map_err(|e| e.name().to_owned())?;
        let decorator = ui::decorate(1, "message-reactions", 0).ok();
        let all = Filter {
            channel: None,
            guild: None,
            author: None,
        };
        let events = [
            "MESSAGE_REACTION_ADD",
            "MESSAGE_REACTION_ADD_MANY",
            "MESSAGE_REACTION_REMOVE",
            "MESSAGE_REACTION_REMOVE_ALL",
            "MESSAGE_REACTION_REMOVE_EMOJI",
            "MESSAGE_DELETE",
        ]
        .iter()
        .filter_map(|name| subscribe(0, name, all).ok())
        .collect();
        STATE.with_borrow_mut(|s| {
            s._action = Some(action);
            s.decorator = decorator;
            s._events = events;
        });
        Ok(())
    }

    async fn message_action(_tag: u32, _child: Option<u32>, message: &Message) {
        let (Some(channel), Some(id), Some(account)) =
            (message.channel(), message.id(), current_user())
        else {
            ui::toast("The message or account is unavailable.");
            return;
        };
        let ticket = STATE.with_borrow_mut(|s| {
            s.clear();
            s.revision
        });
        let result = read(format!("/channels/{channel}/messages?around={id}&limit=1")).await;
        if current_user() != Some(account) || !STATE.with_borrow(|s| s.revision == ticket) {
            return;
        }
        let messages = match result {
            Ok(v) => v,
            Err(err) => {
                ui::toast(err);
                return;
            }
        };
        let Some(found) = messages.iter().find(|v| {
            v.get("id").and_then(|i| i.unsigned()) == Some(id)
                && v.get("channel_id").and_then(|i| i.unsigned()) == Some(channel)
        }) else {
            ui::toast("The selected message is unavailable.");
            return;
        };
        let groups = choices(found);
        if groups.is_empty() {
            ui::toast("This message has no available reactions.");
            return;
        }
        let opened = STATE.with_borrow_mut(|s| {
            s.tag = s.tag.wrapping_add(8);
            let Ok(gallery) = Gallery::open(s.tag, groups.clone()) else {
                return false;
            };
            s.gallery = Some(gallery);
            s.preview = Some(Preview {
                account,
                channel,
                message: id,
                images: vec![vec![]; groups.len()],
                groups,
            });
            true
        });
        if opened {
            load().await;
        } else {
            ui::toast("Could not open the reactions dialog.");
        }
    }

    async fn ui_event(tag: u32, event: Event, _place: Place) {
        let fetch = STATE.with_borrow_mut(|s| {
            let Some(g) = &mut s.gallery else {
                return false;
            };
            match (tag.checked_sub(g.tag), event) {
                (Some(0), Event::Dismissed) => {
                    s.gallery = None;
                    s.revision += 1;
                    false
                }
                (Some(1), Event::Input(value)) => value
                    .parse()
                    .ok()
                    .is_some_and(|i| g.pages.select(i, g.groups.len())),
                (Some(2), Event::Press) => g.pages.back(),
                (Some(3), Event::Press) => g.pages.forward(),
                (Some(4), Event::Press) => true,
                _ => false,
            }
        });
        if fetch {
            load().await;
        }
    }

    async fn gateway_event(_tag: u32, payload: &Payload) {
        let Some(open) = STATE.with_borrow(|s| s.preview.as_ref().map(|p| p.message)) else {
            return;
        };
        let id = payload
            .json()
            .get("message_id")
            .and_then(|v| v.unsigned())
            .or_else(|| payload.id());
        if id != Some(open) {
            return;
        }
        STATE.with_borrow_mut(|s| {
            if payload.event() == "MESSAGE_DELETE" {
                s.clear();
                return;
            }
            if let Some(p) = &mut s.preview {
                p.images.iter_mut().for_each(Vec::clear);
                if let Some(d) = &s.decorator {
                    d.invalidate(Some(open));
                }
            }
        });
    }

    async fn account_switched(_user: u64) {
        STATE.with_borrow_mut(State::clear);
    }

    fn render(_tag: u32, id: u64) -> Option<Rendered> {
        STATE.with_borrow(|s| {
            let p = s.preview.as_ref()?;
            if id != p.message || current_user() != Some(p.account) {
                return None;
            }
            let message = sunbird::plugin::stores::drawn_message(id)?;
            if message.channel() != Some(p.channel) || choices(&message.json()) != p.groups {
                return None;
            }
            let slots = p.groups.last()?.slot + 1;
            let mut pieces: Vec<Piece> = (0..slots)
                .map(|_| Piece {
                    text: String::new(),
                    color: None,
                    icons: vec![],
                })
                .collect();
            for (group, urls) in p.groups.iter().zip(&p.images) {
                let icons = &mut pieces[group.slot].icons;
                for url in urls {
                    if icons.len() == 3 || icons.iter().any(|i| i.uri.as_ref() == Some(url)) {
                        continue;
                    }
                    icons.push(Glyph {
                        art: GlyphArt::Svg(
                            "<svg viewBox=\"0 0 16 16\"><circle cx=\"8\" cy=\"8\" r=\"7\"/></svg>"
                                .into(),
                        ),
                        color: None,
                        uri: Some(url.clone()),
                    });
                }
            }
            Some(Rendered { pieces, tint: None })
        })
    }
}
