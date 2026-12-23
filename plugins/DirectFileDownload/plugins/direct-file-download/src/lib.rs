mod attachment;

use attachment::{Attachment, allowed, pick, response_ok, suggestion};
use std::cell::{Cell, RefCell};
use sunbird::plugin::{
    entities::Message,
    files::{FileError, save_as},
    http::{FetchError, Method, Request, fetch_with_redirects},
    types::Icon,
    ui::{Action, Choice, MessageAction, add_message_action, choose, toast},
};

thread_local! {
    static ACTION: RefCell<Option<Action>> = const { RefCell::new(None) };
    static SAVING: Cell<bool> = const { Cell::new(false) };
}

fn attachments(message: &Message) -> Vec<Attachment> {
    let Some(channel) = message.channel() else {
        return vec![];
    };
    message
        .attachments()
        .into_iter()
        .filter_map(|item| {
            let url = item.url()?;
            if !allowed(&url, channel, item.id()?) {
                return None;
            }
            let name = suggestion(&item.filename().unwrap_or_default());
            Some(Attachment { url, name })
        })
        .collect()
}

async fn download(files: &[Attachment]) -> Result<(), &'static str> {
    let index = match files.len() {
        0 => return Err("Attachment unavailable. Reopen the message."),
        1 => Some(0),
        _ => {
            let choices = files
                .iter()
                .enumerate()
                .map(|(index, item)| Choice {
                    label: format!("{}. {}", index + 1, item.name),
                    danger: false,
                    icon: None,
                })
                .collect();
            choose(Some("Choose an attachment".into()), None, choices).await
        }
    };
    let Some(item) = pick(files, index) else {
        return Ok(());
    };
    toast("Downloading attachment…");
    let response = fetch_with_redirects(
        Request {
            url: item.url.clone(),
            method: Method::Get,
            headers: vec![],
            body: None,
        },
        vec![],
    )
    .await
    .map_err(|error| match error {
        FetchError::TooLarge => "This file exceeds Sunbird’s 64 MiB download limit.",
        _ => "Could not download the attachment.",
    })?;
    if !response_ok(response.status, &response.headers, response.body.len()) {
        return Err("Attachment unavailable or incomplete. Reopen the message and try again.");
    }
    let Some(file) = save_as(item.name.clone())
        .await
        .map_err(|error| match error {
            FileError::AlreadyExists => "Choose a new filename. Existing files are never replaced.",
            _ => "Could not create the destination file.",
        })?
    else {
        return Ok(());
    };
    for chunk in response.body.chunks(256 * 1024) {
        file.write(chunk.to_vec())
            .await
            .map_err(|_| "Write failed. Remove the incomplete file before retrying.")?;
    }
    drop(file);
    toast("Attachment saved.");
    Ok(())
}

struct DirectFileDownload;

#[sunbird_sdk::plugin(
    platform: "windows-x86_64",
    grants: [files, http],
    description: "Save a selected message attachment directly through Windows Save As.",
    version: "1.0.0",
    author: "ImmortalWhisper",
)]
impl Plugin for DirectFileDownload {
    async fn init() -> Result<(), String> {
        let action = add_message_action(
            0,
            &MessageAction {
                row: Choice {
                    label: "Download attachment…".into(),
                    icon: Some(Icon::Mana("Download".into())),
                    danger: false,
                },
                conditional: true,
                priority: 0,
                children: vec![],
            },
        )
        .map_err(|e| e.name())?;
        ACTION.set(Some(action));
        Ok(())
    }

    fn action_visible(_tag: u32, message: &Message) -> bool {
        !attachments(message).is_empty()
    }

    async fn message_action(_tag: u32, _child: Option<u32>, message: &Message) {
        if SAVING.replace(true) {
            toast("Finish your current download first.");
            return;
        }
        let result = download(&attachments(message)).await;
        SAVING.set(false);
        if let Err(error) = result {
            toast(error);
        }
    }
}
