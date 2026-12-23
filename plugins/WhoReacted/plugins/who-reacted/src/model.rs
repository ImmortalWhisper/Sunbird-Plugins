use std::fmt::Write;

pub const PAGE: usize = 12;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Group {
    pub slot: usize,
    pub label: String,
    pub emoji: String,
    pub burst: bool,
}

fn encode(text: &str) -> String {
    let mut result = String::new();
    for b in text.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b'~') {
            result.push(char::from(b));
        } else {
            let _ = write!(result, "%{b:02X}");
        }
    }
    result
}

pub fn groups(
    slot: usize,
    name: &str,
    custom: Option<u64>,
    count: u64,
    normal: Option<u64>,
    burst: Option<u64>,
) -> Vec<Group> {
    if name.is_empty()
        || name.len() > 256
        || name.chars().any(char::is_control)
        || matches!(name, "." | "..")
        || name.contains(['/', '\\'])
    {
        return Vec::new();
    }
    let emoji = custom.map_or_else(|| name.to_owned(), |id| format!("{name}:{id}"));
    let display = if custom.is_some() {
        format!(":{name}:")
    } else {
        name.to_owned()
    };
    let burst = burst.unwrap_or(0);
    let normal = normal.unwrap_or_else(|| count.saturating_sub(burst));
    [(normal, false), (burst, true)]
        .into_iter()
        .filter(|(n, _)| *n != 0)
        .map(|(n, burst)| Group {
            slot,
            label: format!("{display}   {n}{}", if burst { "  ·  Super" } else { "" }),
            emoji: encode(&emoji),
            burst,
        })
        .collect()
}

impl Group {
    pub fn path(&self, channel: u64, message: u64, after: Option<u64>) -> String {
        let mut path = format!(
            "/channels/{channel}/messages/{message}/reactions/{}?type={}&limit={}",
            self.emoji,
            u8::from(self.burst),
            PAGE + 1
        );
        if let Some(cursor) = after {
            let _ = write!(path, "&after={cursor}");
        }
        path
    }
}

pub fn avatar(user: u64, hash: Option<&str>, discriminator: u32) -> String {
    if let Some(hash) = hash {
        let digest = hash.strip_prefix("a_").unwrap_or(hash);
        if digest.len() == 32 && digest.bytes().all(|b| b.is_ascii_hexdigit()) {
            return format!("https://cdn.discordapp.com/avatars/{user}/{hash}.png?size=64");
        }
    }
    let index = if discriminator == 0 {
        (user >> 22) % 6
    } else {
        u64::from(discriminator % 5)
    };
    format!("https://cdn.discordapp.com/embed/avatars/{index}.png")
}

pub fn clean(name: &str) -> String {
    name.chars()
        .filter(|c| {
            !c.is_control() && !matches!(*c, '\u{2028}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
        .take(64)
        .collect()
}

#[derive(Default)]
pub struct Pages {
    pub group: usize,
    pub cursors: Vec<u64>,
    pub next: Option<u64>,
}

impl Pages {
    pub fn select(&mut self, index: usize, count: usize) -> bool {
        if index >= count {
            return false;
        }
        self.group = index;
        self.cursors.clear();
        self.next = None;
        true
    }

    pub fn forward(&mut self) -> bool {
        if let Some(id) = self.next.take()
            && self.cursors.last().is_none_or(|last| *last < id)
        {
            self.cursors.push(id);
            return true;
        }
        false
    }

    pub fn back(&mut self) -> bool {
        self.next = None;
        self.cursors.pop().is_some()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unicode_is_encoded_as_one_path_component() {
        let list = groups(0, "❤️", None, 3, None, None);
        assert_eq!(
            list[0].path(15, 42, None),
            "/channels/15/messages/42/reactions/%E2%9D%A4%EF%B8%8F?type=0&limit=13"
        );
    }

    #[test]
    fn types_share_one_slot_but_have_separate_routes() {
        let list = groups(3, "cheer", Some(88), 4, Some(2), Some(2));
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].slot, list[1].slot);
        assert_eq!(
            list[1].path(1, 2, Some(u64::MAX)),
            "/channels/1/messages/2/reactions/cheer%3A88?type=1&limit=13&after=18446744073709551615"
        );
        assert_ne!(list[0].path(1, 2, None), list[1].path(1, 2, None));
        assert_eq!(groups(1, "x", None, 4, None, Some(4)).len(), 1);
    }

    #[test]
    fn malformed_names_cannot_change_the_endpoint() {
        for name in ["", "..", "a/b", "x\\y", "x\n"] {
            assert!(groups(0, name, None, 3, None, None).is_empty());
        }
        assert_eq!(encode("a?b%"), "a%3Fb%25");
        assert_eq!(clean("A\n\u{202E}B"), "AB");
    }

    #[test]
    fn only_discord_avatar_paths_are_generated() {
        let animated = "a_f7a21dbfb4ef0dddb14e0055a99a7215";
        assert_eq!(
            avatar(70, Some(animated), 0),
            format!("https://cdn.discordapp.com/avatars/70/{animated}.png?size=64")
        );
        assert_eq!(
            avatar(7 << 22, Some("../private"), 0),
            "https://cdn.discordapp.com/embed/avatars/1.png"
        );
        assert!(avatar(12, None, 1234).ends_with("/4.png"));
    }

    #[test]
    fn after_cursors_are_monotonic_and_reset_when_switching_emoji() {
        let mut p = Pages::default();
        assert!(!p.forward());
        p.next = Some(120);
        assert!(p.forward());
        p.next = Some(120);
        assert!(!p.forward());
        p.next = Some(250);
        assert!(p.forward());
        assert!(p.back());
        assert_eq!(p.cursors, [120]);
        assert!(!p.select(3, 3));
        assert!(p.select(1, 3));
        assert!(p.cursors.is_empty());
        assert!(!p.back());
    }
}
