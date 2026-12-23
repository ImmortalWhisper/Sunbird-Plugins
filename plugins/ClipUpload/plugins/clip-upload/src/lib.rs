use serde_json::{Value, json};

#[cfg(target_arch = "wasm32")]
include!("plugin.rs");

const MAX_BYTES: usize = 10 * 1024 * 1024;
const BUCKET: &str = "https://discord-attachments-uploads-prd.storage.googleapis.com/";
const CLIP_ID: &[u8] = b"uuid\xa1\xc8\x52\x99\x33\x46\x4d\xb8\x88\xf0\x83\xf5\x7a\x75\xa5\xef";

/// Read MP4 boxes without treating a marker inside the video stream as metadata.
fn boxes(mut data: &[u8]) -> impl Iterator<Item = (&[u8], &[u8])> {
    std::iter::from_fn(move || {
        let size = u32::from_be_bytes(data.get(..4)?.try_into().ok()?);
        let kind = data.get(4..8)?;
        let (header, end) = match size {
            0 => (8, data.len()),
            1 => (
                16,
                usize::try_from(u64::from_be_bytes(data.get(8..16)?.try_into().ok()?)).ok()?,
            ),
            _ => (8, size as usize),
        };
        let content = data.get(header..end)?;
        data = data.get(end..)?;
        Some((kind, content))
    })
}
fn child<'a>(data: &'a [u8], name: &[u8]) -> Option<&'a [u8]> {
    boxes(data)
        .find(|(kind, _)| *kind == name)
        .map(|(_, bytes)| bytes)
}

fn clip_date(file: &[u8], now: u64) -> Result<String, &'static str> {
    if file.len() > MAX_BYTES {
        return Err("Choose a clip up to 10 MiB.");
    }
    if file.get(4..8) != Some(b"ftyp") || !child(file, b"mdat").is_some_and(|d| !d.is_empty()) {
        return Err("Choose an MP4 with a media stream.");
    }
    let moov = child(file, b"moov").ok_or("Missing MP4 movie header.")?;
    if !boxes(moov).any(|(kind, track)| {
        kind == b"trak"
            && child(track, b"mdia")
                .and_then(|m| child(m, b"hdlr"))
                .and_then(|h| h.get(8..12))
                == Some(b"vide")
    }) {
        return Err("No video track found.");
    }
    if !file.ends_with(CLIP_ID)
        && !boxes(file).any(|(k, v)| k == b"uuid" && v.starts_with(&CLIP_ID[4..]))
    {
        return Err("Choose an original MP4 exported by Discord Clips.");
    }
    // MP4 timestamps count seconds since 1904. Some exports omit this value.
    let created = child(moov, b"mvhd")
        .and_then(|h| match h.first()? {
            0 => Some(u64::from(u32::from_be_bytes(h.get(4..8)?.try_into().ok()?))),
            1 => Some(u64::from_be_bytes(h.get(4..12)?.try_into().ok()?)),
            _ => None,
        })
        .and_then(|s| s.checked_sub(2_082_844_800))
        .filter(|&s| s > 0 && s <= now / 1000)
        .unwrap_or(now / 1000);
    chrono::DateTime::from_timestamp(created as i64, 0)
        .map(|d| d.to_rfc3339_opts(chrono::SecondsFormat::Secs, true))
        .ok_or("Invalid clip date.")
}

fn slot(reply: &Value) -> Option<(&str, &str)> {
    let [one] = reply["attachments"].as_array()?.as_slice() else {
        return None;
    };
    let url = one["upload_url"].as_str()?;
    let name = one["upload_filename"].as_str()?;
    let id = name.strip_suffix("/clip.mp4")?;
    if id.is_empty()
        || !id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
        || url.strip_prefix(BUCKET)?.split_once('?')?.0 != name
        || url.contains(['\\', '#'])
        || url.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return None;
    }
    Some((url, name))
}

trait Service {
    fn here(&self) -> bool;
    async fn confirm(&self, summary: String) -> bool;
    async fn post(&self, path: String, body: Value) -> Result<Value, String>;
    async fn put(&self, url: String, bytes: Vec<u8>) -> Result<(), String>;
}

async fn share(
    api: &impl Service,
    channel: u64,
    user: u64,
    video: Vec<u8>,
    title: &str,
    now: u64,
) -> Result<&'static str, String> {
    let date = clip_date(&video, now)?;
    if title.chars().count() > 80
        || title.chars().any(|c| {
            c.is_control() || matches!(c,'\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
    {
        return Err("Use a short, single-line title.".into());
    }
    let still_here = || {
        api.here()
            .then_some(())
            .ok_or("Channel or account changed. Stopped.")
    };
    still_here()?;
    let summary = format!(
        "Send “{title}” to channel {channel}?\n{} KiB, dated {date}. The original file includes all audio and metadata. Only share with permission.",
        video.len().div_ceil(1024)
    );
    if !api.confirm(summary).await {
        return Ok("Cancelled.");
    }
    still_here()?;
    let response = api.post(format!("/channels/{channel}/attachments"),json!({
        "files":[{"id":"0","filename":"clip.mp4","file_size":video.len(),"is_clip":true,"original_content_type":"video/mp4"}]
    })).await?;
    let (url, name) = slot(&response).ok_or("Unexpected upload destination. No file sent.")?;
    still_here()?;
    api.put(url.to_owned(), video).await?;
    still_here()?;
    let message = api.post(format!("/channels/{channel}/messages"),json!({
        "attachments":[{"id":"0","filename":"clip.mp4","uploaded_filename":name,"is_clip":true,
            "title":title,"clip_created_at":date,"clip_participant_ids":[user.to_string()]}],
        "allowed_mentions":{"parse":[]}
    })).await?;
    if message["attachments"][0]["flags"]
        .as_u64()
        .unwrap_or_default()
        & 1
        == 0
    {
        return Ok("Message sent. Discord did not confirm a clip flag.");
    }
    Ok("Clip sent.")
}

#[cfg(test)]
mod tests;
