use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};

#[cfg(target_arch = "wasm32")]
include!("plugin.rs");

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
enum Format {
    Png,
    Apng,
    Gif,
    Lottie,
}
#[derive(Debug, Clone)]
struct Item {
    id: u64,
    name: String,
    sticker: bool,
    format: Format,
    managed: bool,
    creator: Option<u64>,
}
fn snow(v: &Value) -> Option<u64> {
    v.as_u64()
        .or_else(|| v.as_str()?.parse().ok())
        .filter(|n| *n != 0)
}

impl Item {
    fn from_json(v: &Value, sticker: bool) -> Option<Self> {
        let format = if sticker {
            match v["format_type"].as_u64()? {
                1 => Format::Png,
                2 => Format::Apng,
                3 => Format::Lottie,
                4 => Format::Gif,
                _ => return None,
            }
        } else if v["animated"] == true {
            Format::Gif
        } else {
            Format::Png
        };
        Some(Self {
            id: snow(&v["id"])?,
            name: v["name"].as_str()?.to_string(),
            format,
            sticker,
            managed: v["managed"] == true,
            creator: snow(&v["user"]["id"]),
        })
    }
    fn ext(&self) -> &'static str {
        match self.format {
            Format::Png | Format::Apng => "png",
            Format::Gif => "gif",
            Format::Lottie => "json",
        }
    }
    fn route(&self) -> &'static str {
        if self.sticker { "stickers" } else { "emojis" }
    }
    fn url(&self) -> String {
        let host = if self.sticker && self.format == Format::Gif {
            "media.discordapp.net"
        } else {
            "cdn.discordapp.com"
        };
        format!("https://{host}/{}/{}.{}", self.route(), self.id, self.ext())
    }
    fn markup(&self) -> String {
        if self.sticker {
            return self.url();
        }
        let marker = if self.format == Format::Gif { "a" } else { "" };
        format!("<{marker}:{}:{}>", self.name, self.id)
    }
    fn validate(&self, data: &[u8]) -> Result<(), String> {
        let max = if self.sticker { 512 * 1024 } else { 256 * 1024 };
        if data.len() > max {
            return Err("The original exceeds Discord's expression size limit.".into());
        }
        let valid = match self.format {
            Format::Png | Format::Apng => data.starts_with(b"\x89PNG\r\n\x1a\n"),
            Format::Gif => data.starts_with(b"GIF89a") || data.starts_with(b"GIF87a"),
            Format::Lottie => {
                serde_json::from_slice::<Value>(data).is_ok_and(|v| v["layers"].is_array())
            }
        };
        if !valid {
            return Err("The CDN returned an unexpected format.".into());
        }
        Ok(())
    }
    fn emoji_upload(&self, bytes: &[u8]) -> Result<Value, String> {
        self.validate(bytes)?;
        if self.sticker || !valid_name(&self.name, false) {
            return Err("This cannot be uploaded as a custom emoji.".into());
        }
        Ok(
            json!({"name":self.name,"image":format!("data:image/{};base64,{}",self.ext(),STANDARD.encode(bytes))}),
        )
    }
}
fn valid_name(s: &str, sticker: bool) -> bool {
    if sticker {
        (2..=30).contains(&s.chars().count()) && clean(s)
    } else {
        (2..=32).contains(&s.len()) && s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_')
    }
}
fn clean(s: &str) -> bool {
    !s.chars()
        .any(|c| c.is_control() || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
}
fn collect_message(v: &Value) -> Vec<Item> {
    let mut out = Vec::new();
    let mut add = |item: Item| {
        if !out
            .iter()
            .any(|a: &Item| a.id == item.id && a.sticker == item.sticker)
        {
            out.push(item)
        }
    };
    for part in v["content"].as_str().unwrap_or_default().split('<').skip(1) {
        let Some((emoji, _)) = part.split_once('>') else {
            continue;
        };
        let mut parts = emoji.split(':');
        if let (Some(prefix @ ("" | "a")), Some(name), Some(raw), None) =
            (parts.next(), parts.next(), parts.next(), parts.next())
        {
            if let Ok(id) = raw.parse::<u64>()
                && id != 0
                && valid_name(name, false)
            {
                add(Item {
                    id,
                    name: name.into(),
                    format: if prefix == "a" {
                        Format::Gif
                    } else {
                        Format::Png
                    },
                    sticker: false,
                    managed: false,
                    creator: None,
                })
            }
        }
    }
    for (key, sticker) in [("reactions", false), ("sticker_items", true)] {
        if let Some(values) = v[key].as_array() {
            for value in values {
                if let Some(item) =
                    Item::from_json(if sticker { value } else { &value["emoji"] }, sticker)
                {
                    add(item)
                }
            }
        }
    }
    out
}

#[derive(Debug)]
struct Guild {
    id: u64,
    name: String,
    manage: bool,
    create: bool,
}
impl Guild {
    fn from_json(v: &Value) -> Option<Self> {
        let bits = snow(&v["permissions"]).unwrap_or(0);
        let admin = v["owner"] == true || bits & 8 != 0;
        Some(Self {
            id: snow(&v["id"])?,
            name: v["name"].as_str()?.to_owned(),
            manage: admin || bits & (1 << 30) != 0,
            create: admin || bits & (1 << 43) != 0,
        })
    }
    fn can_change(&self, user: u64, item: &Item) -> bool {
        !item.managed && (self.manage || (self.create && item.creator == Some(user)))
    }
}

#[derive(Default)]
struct Changes {
    name: Option<String>,
    tags: Option<String>,
    description: Option<String>,
}
impl Changes {
    fn patch(&self, item: &Item) -> Result<Value, String> {
        let mut body = json!({});
        if let Some(s) = &self.name {
            if !valid_name(s, item.sticker) {
                return Err("Check the new name. Emoji names allow 2–32 letters, digits or underscores. Sticker names allow 2–30 characters.".into());
            }
            body["name"] = json!(s);
        }
        if let Some(s) = &self.tags {
            if !item.sticker || !clean(s) || !(1..=200).contains(&s.chars().count()) {
                return Err("Tags require a sticker and 1–200 characters.".into());
            }
            body["tags"] = json!(s)
        }
        if let Some(s) = &self.description {
            if !item.sticker || !clean(s) || !(2..=100).contains(&s.chars().count()) {
                return Err("Descriptions require a sticker and 2–100 characters.".into());
            }
            body["description"] = json!(s)
        }
        Ok(body)
    }
}

#[cfg(test)]
mod tests;
