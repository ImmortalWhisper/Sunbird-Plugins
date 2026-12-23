use std::cell::{Cell, RefCell};
use sunbird::plugin::{
    commands::{
        Command, CommandOption, CommandShape, Invocation, OptionKind, OptionValue, Outcome,
        declare_command,
    },
    discord_write::{Write, WriteMethod, send},
    host::{current_user, now},
    http::{Method, Request, fetch_with_redirects},
    types::Place,
    ui::{Choice, choose, current_place, toast},
};

thread_local! {
    static COMMAND: RefCell<Option<Command>> = const { RefCell::new(None) };
    static BUSY: Cell<bool> = const {Cell::new(false)};
}

struct Destination {
    channel: u64,
    user: u64,
}
impl Service for Destination {
    fn here(&self) -> bool {
        current_user() == Some(self.user) && current_place().channel == Some(self.channel)
    }
    async fn confirm(&self, summary: String) -> bool {
        let choices = ["Cancel", "Send clip"]
            .into_iter()
            .map(|label| Choice {
                label: label.into(),
                icon: None,
                danger: false,
            })
            .collect();
        choose(Some("Share this recording?".into()), Some(summary), choices).await == Some(1)
    }
    async fn post(&self, path: String, body: Value) -> Result<Value, String> {
        let reply = send(Write {
            path,
            body: Some(body.to_string()),
            method: WriteMethod::Post,
        })
        .await
        .map_err(|_| "Discord request failed. Check the channel before retrying.")?;
        if !(200..300).contains(&reply.status) {
            return Err(format!(
                "Discord declined the request (HTTP {}).",
                reply.status
            ));
        }
        serde_json::from_str(&reply.body)
            .map_err(|_| "Unexpected Discord reply. Check the channel before retrying.".into())
    }
    async fn put(&self, url: String, bytes: Vec<u8>) -> Result<(), String> {
        toast("Uploading clip…");
        let reply = fetch_with_redirects(
            Request {
                method: Method::Put,
                url,
                body: Some(bytes),
                headers: vec![("Content-Type".into(), "video/mp4".into())],
            },
            Vec::new(),
        )
        .await
        .map_err(|_| "Clip transfer failed. No message posted.")?;
        if !(200..300).contains(&reply.status) {
            return Err(format!(
                "Storage declined the upload (HTTP {}).",
                reply.status
            ));
        }
        Ok(())
    }
}

struct ClipUpload;
#[sunbird_sdk::plugin(
    grants: [discord_write,http],
    platform: ["windows-x86_64"],
    description: "Share an existing Discord MP4 clip with /clipupload after confirmation",
    version: "1.0.0",
    author: "ImmortalWhisper",
)]
impl Plugin for ClipUpload {
    async fn init() -> Result<(), String> {
        let command = declare_command(
            0,
            "clipupload",
            "Pick an original Discord clip, review, then send",
            None,
            &CommandShape::Options(vec![
                CommandOption {
                    name: "video".into(),
                    description: "Discord MP4 clip up to 10 MiB".into(),
                    kind: OptionKind::Attachment,
                    required: true,
                    ..Default::default()
                },
                CommandOption {
                    name: "title".into(),
                    description: "Clip title".into(),
                    kind: OptionKind::Text,
                    max_length: Some(80),
                    ..Default::default()
                },
            ]),
        )
        .map_err(|_| "Could not register /clipupload")?;
        COMMAND.set(Some(command));
        Ok(())
    }

    async fn invoked(_: u32, invocation: Invocation, place: Place) -> Outcome {
        let (Some(channel), Some(user)) = (place.channel, current_user()) else {
            return Outcome::Reply("Open a channel first.".into());
        };
        let mut file = None;
        let mut title = "My clip".to_owned();
        for arg in invocation.arguments {
            match arg.value {
                OptionValue::Attachment(f) => file = Some(f),
                OptionValue::Text(t) if !t.trim().is_empty() => title = t.trim().into(),
                _ => {}
            }
        }
        let Some(file) = file else {
            return Outcome::None;
        };
        if !file.filename.to_ascii_lowercase().ends_with(".mp4") {
            return Outcome::Reply("Choose an MP4 clip.".into());
        }
        if BUSY.replace(true) {
            return Outcome::Reply("Finish the current upload first.".into());
        }
        let result = share(
            &Destination { channel, user },
            channel,
            user,
            file.bytes,
            &title,
            now(),
        )
        .await;
        BUSY.set(false);
        toast(match &result {
            Ok(text) => text,
            Err(error) => error,
        });
        Outcome::None
    }
}
