use std::cell::{Cell, RefCell};
use sunbird::plugin::{
    commands::{
        Command, CommandOption, CommandShape, Invocation, OptionKind, OptionValue, Outcome,
        declare_command,
    },
    discord::{Response, get},
    discord_write::{Write, WriteMethod, send},
    entities::Message,
    files::save_as,
    host::current_user,
    http::{Method, Request, fetch_with_redirects},
    types::{Icon, Place},
    ui::{Action, Choice, MessageAction, add_message_action, choose, copy, current_place, toast},
};

thread_local! {
    static HELD: RefCell<Option<(Command,Action)>>=const {RefCell::new(None)};
    static BUSY: Cell<bool>=const {Cell::new(false)};
}

fn row(label: &str) -> Choice {
    Choice {
        label: label.into(),
        danger: false,
        icon: None,
    }
}
async fn select(title: &str, rows: Vec<Choice>) -> Option<usize> {
    let mut start = 0;
    loop {
        let end = (start + 10).min(rows.len());
        let mut page = rows[start..end].to_vec();
        if end < rows.len() {
            page.push(row("Next page"))
        }
        if start > 0 {
            page.push(row("Previous page"))
        }
        let choice = choose(Some(title.into()), None, page).await? as usize;
        if choice < end - start {
            return Some(start + choice);
        }
        if choice == end - start && end < rows.len() {
            start = end
        } else {
            start = start.saturating_sub(10)
        }
    }
}
async fn confirm(action: &str, text: String) -> bool {
    choose(
        Some(format!("{action}?")),
        Some(text),
        vec![
            row("Cancel"),
            Choice {
                danger: action == "Delete",
                ..row(action)
            },
        ],
    )
    .await
        == Some(1)
}
fn check(response: Response) -> Result<String, String> {
    match response.status {
        200..=299 => Ok(response.body),
        403 => Err("Discord denied access. Check your server permissions.".into()),
        429 => Err("Rate limited. Please wait before trying again.".into()),
        _ => Err(format!("Discord returned HTTP {}.", response.status)),
    }
}
async fn read(path: String) -> Result<Value, String> {
    let text = check(get(path).await.map_err(|_| "Discord unavailable.")?)?;
    serde_json::from_str(&text).map_err(|_| "Invalid Discord response.".into())
}
fn active(user: u64) -> Result<(), String> {
    if current_user() == Some(user) {
        Ok(())
    } else {
        Err("Account changed. Cancelled.".into())
    }
}
async fn asset(item: &Item) -> Result<Vec<u8>, String> {
    let reply = fetch_with_redirects(
        Request {
            method: Method::Get,
            url: item.url(),
            headers: Vec::new(),
            body: None,
        },
        Vec::new(),
    )
    .await
    .map_err(|_| "Could not reach the Discord CDN.")?;
    if reply.status != 200 {
        return Err(format!("CDN returned HTTP {}.", reply.status));
    }
    item.validate(&reply.body)?;
    Ok(reply.body)
}
async fn export(item: &Item) -> Result<(), String> {
    let data = asset(item).await?;
    let name = format!("{}-{}.{}", item.name, item.id, item.ext());
    if let Some(file) = save_as(name)
        .await
        .map_err(|_| "Choose a new, unused filename.")?
    {
        file.write(data)
            .await
            .map_err(|_| "Could not finish writing the file.")?;
        toast("Expression saved.");
    }
    Ok(())
}
async fn guilds(user: u64) -> Result<Vec<Guild>, String> {
    active(user)?;
    let raw = read("/users/@me/guilds?limit=200".into()).await?;
    active(user)?;
    Ok(raw
        .as_array()
        .ok_or("Missing servers.")?
        .iter()
        .filter_map(Guild::from_json)
        .collect())
}
async fn duplicate(item: &Item, user: u64) -> Result<(), String> {
    let allowed: Vec<_> = guilds(user)
        .await?
        .into_iter()
        .filter(|g| g.create)
        .collect();
    if allowed.is_empty() {
        return Err("No server grants Create Expressions.".into());
    }
    let Some(i) = select(
        "Copy to server",
        allowed.iter().map(|g| row(&g.name)).collect(),
    )
    .await
    else {
        return Ok(());
    };
    let target = &allowed[i];
    if !confirm(
        "Clone",
        format!(
            "Create a copy of {} ({}) in {} ({})? Only copy artwork you have permission to use.",
            item.name, item.id, target.name, target.id
        ),
    )
    .await
    {
        return Ok(());
    }
    active(user)?;
    let data = asset(item).await?;
    active(user)?;
    if item.sticker {
        #[cfg(sticker_upload)]
        {
            use sunbird::plugin::{
                discord_write::{StickerUpload, create_guild_sticker},
                entities::StickerFormat,
            };
            let meta = read(format!("/stickers/{}", item.id)).await?;
            let format = match item.format {
                Format::Png => StickerFormat::Png,
                Format::Apng => StickerFormat::Apng,
                Format::Gif => StickerFormat::Gif,
                Format::Lottie => StickerFormat::Lottie,
            };
            let sticker = StickerUpload {
                name: item.name.clone(),
                description: meta["description"].as_str().unwrap_or_default().into(),
                tags: meta["tags"].as_str().ok_or("Missing sticker tags.")?.into(),
                format,
                bytes: data,
            };
            active(user)?;
            check(
                create_guild_sticker(target.id, sticker)
                    .await
                    .map_err(|_| "Sticker upload failed.")?,
            )?;
        }
        #[cfg(not(sticker_upload))]
        return Err("Save the sticker and use Server Settings to upload it.".into());
    } else {
        let body = item.emoji_upload(&data)?;
        check(
            send(Write {
                method: WriteMethod::Post,
                path: format!("/guilds/{}/emojis", target.id),
                body: Some(body.to_string()),
            })
            .await
            .map_err(|_| "Emoji upload failed.")?,
        )?;
    }
    toast("Expression created.");
    Ok(())
}

async fn manage(
    user: u64,
    items: Vec<Item>,
    server: Option<&Guild>,
    changes: Changes,
) -> Result<(), String> {
    if items.is_empty() {
        return Err("No matching custom expressions.".into());
    }
    let rows = items
        .iter()
        .map(|item| Choice {
            icon: if item.format == Format::Lottie {
                None
            } else {
                Some(Icon::Url(item.url()))
            },
            ..row(&format!("{} · {}", item.name, item.id))
        })
        .collect();
    let Some(i) = select("Select an expression", rows).await else {
        return Ok(());
    };
    let item = &items[i];
    let mut choices = vec![
        row("Copy link"),
        row("Copy ID"),
        row("Copy name"),
        row("Save as…"),
    ];
    if !item.sticker {
        choices.push(row("Copy emoji markup"))
    }
    if !item.sticker || cfg!(sticker_upload) {
        choices.push(row("Clone to server…"))
    }
    let patch = changes.patch(item)?;
    let can_change = server.is_some_and(|g| g.can_change(user, item));
    if can_change {
        if patch != json!({}) {
            choices.push(row("Review edits…"));
        } else {
            choices.push(row("How to edit"))
        }
        choices.push(Choice {
            danger: true,
            ..row("Delete…")
        });
    } else if server.is_none() {
        choices.push(row("Manage in this server"))
    }
    let Some(index) = select(&item.name, choices.clone()).await else {
        return Ok(());
    };
    active(user)?;
    let action = choices[index].label.as_str();
    match action {
        "Copy link" => copy(&item.url()),
        "Copy ID" => copy(&item.id.to_string()),
        "Copy name" => copy(&item.name),
        "Copy emoji markup" => copy(&item.markup()),
        "Save as…" => return export(item).await,
        "Clone to server…" => return duplicate(item, user).await,
        "How to edit" | "Manage in this server" => {
            let _=choose(Some("Manage an expression".into()),Some("In the expression’s home server, run /expressions with an optional new name or sticker details. Choose the item and review before saving.".into()),vec![row("Close")]).await;
            return Ok(());
        }
        "Review edits…" | "Delete…" if can_change => {
            let guild = server.ok_or("Open the expression's home server.")?;
            let delete = action == "Delete…";
            let (title, detail) = if delete {
                ("Delete", "This cannot be undone.".to_owned())
            } else {
                ("Save", patch.to_string())
            };
            let question = format!(
                "{} ({}) in {} ({}).\n{}",
                item.name, item.id, guild.name, guild.id, detail
            );
            if !confirm(title, question).await {
                return Ok(());
            }
            active(user)?;
            if current_place().guild != Some(guild.id) {
                return Err("Server changed. Cancelled.".into());
            }
            let path = format!("/guilds/{}/{}/{}", guild.id, item.route(), item.id);
            let method = if delete {
                WriteMethod::Delete
            } else {
                WriteMethod::Patch
            };
            check(
                send(Write {
                    method,
                    path,
                    body: (!delete).then(|| patch.to_string()),
                })
                .await
                .map_err(|_| "Request failed. Check the server before trying again.")?,
            )?;
            toast(if delete {
                "Expression deleted."
            } else {
                "Expression updated."
            });
            return Ok(());
        }
        _ => return Ok(()),
    }
    toast("Copied.");
    Ok(())
}

async fn browse(user: u64, place: Place, inv: Invocation) -> Result<(), String> {
    let id = place.guild.ok_or("Run /expressions inside a server.")?;
    let mut changes = Changes::default();
    let mut filter = String::new();
    for arg in inv.arguments {
        if let OptionValue::Text(text) = arg.value {
            let s = text.trim().to_owned();
            match arg.name.as_str() {
                "filter" => filter = s.to_lowercase(),
                "name" => changes.name = Some(s),
                "tags" => changes.tags = Some(s),
                "description" => changes.description = Some(s),
                _ => {}
            }
        }
    }
    let sticker = match choose(
        Some("Browse server expressions".into()),
        None,
        vec![row("Custom emoji"), row("Stickers")],
    )
    .await
    {
        Some(0) => false,
        Some(1) => true,
        _ => return Ok(()),
    };
    let guild = guilds(user)
        .await?
        .into_iter()
        .find(|g| g.id == id)
        .ok_or("Could not confirm server permissions.")?;
    let kind = if sticker { "stickers" } else { "emojis" };
    let raw = read(format!("/guilds/{id}/{kind}")).await?;
    active(user)?;
    let list = raw
        .as_array()
        .ok_or("Missing expression list.")?
        .iter()
        .filter_map(|v| Item::from_json(v, sticker))
        .filter(|item| item.name.to_lowercase().contains(&filter) || item.id.to_string() == filter)
        .collect();
    manage(user, list, Some(&guild), changes).await
}
struct ExpressionManager;
#[sunbird_sdk::plugin(
    grants:[discord_write,http,files],
    platform:["windows-x86_64"],
    description:"Manage server emoji and stickers with /expressions and the message menu",
    version:"1.0.0",
    author:"ImmortalWhisper",
)]
impl Plugin for ExpressionManager {
    async fn init() -> Result<(), String> {
        let options = [
            ("filter", "Find by name or ID"),
            ("name", "Set a new name"),
            ("tags", "Set sticker tags"),
            ("description", "Set a sticker description"),
        ]
        .into_iter()
        .map(|(name, description)| CommandOption {
            name: name.to_owned(),
            description: description.to_owned(),
            kind: OptionKind::Text,
            required: false,
            ..Default::default()
        })
        .collect();
        let command = declare_command(
            0,
            "expressions",
            "Browse and manage this server’s emoji or stickers",
            None,
            &CommandShape::Options(options),
        )
        .map_err(|_| "Could not register /expressions")?;
        let action = add_message_action(
            0,
            &MessageAction {
                row: row("Manage expressions"),
                conditional: true,
                priority: 0,
                children: Vec::new(),
            },
        )
        .map_err(|e| e.name())?;
        HELD.set(Some((command, action)));
        Ok(())
    }
    async fn invoked(_: u32, inv: Invocation, place: Place) -> Outcome {
        let Some(user) = current_user() else {
            return Outcome::Reply("Account unavailable.".into());
        };
        if BUSY.replace(true) {
            return Outcome::Reply("Finish the previous action first.".into());
        }
        if let Err(e) = browse(user, place, inv).await {
            toast(&e)
        }
        BUSY.set(false);
        Outcome::None
    }
    fn action_visible(_: u32, message: &Message) -> bool {
        let text = message.content().unwrap_or_default();
        text.contains("<:")
            || text.contains("<a:")
            || !message.sticker_items().is_empty()
            || message.json().get("reactions").is_some_and(|v| {
                v.items().iter().any(|r| {
                    r.get("emoji")
                        .and_then(|e| e.get("id"))
                        .and_then(|id| id.unsigned())
                        .is_some()
                })
            })
    }
    async fn message_action(_: u32, _child: Option<u32>, message: &Message) {
        let Some(user) = current_user() else { return };
        if BUSY.replace(true) {
            return;
        }
        let items = serde_json::from_str(&message.json().to_text())
            .map(|v| collect_message(&v))
            .unwrap_or_default();
        if let Err(e) = manage(user, items, None, Changes::default()).await {
            toast(&e)
        }
        BUSY.set(false)
    }
}
