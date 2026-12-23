use std::collections::BTreeSet;

/// Keep only IDs, for one channel at a time. A message can override either
/// channel default and setting the whole channel resets those exceptions.
#[derive(Default)]
pub struct Selection {
    channel: Option<u64>,
    all: bool,
    exceptions: BTreeSet<u64>,
}

impl Selection {
    pub fn active(&self) -> bool {
        self.all || !self.exceptions.is_empty()
    }

    pub fn whole(&self, channel: u64) -> bool {
        self.channel == Some(channel) && self.all
    }

    pub fn wants_row(&self, message: u64) -> bool {
        self.all != self.exceptions.contains(&message)
    }

    pub fn shows(&self, channel: u64, message: u64) -> bool {
        self.channel == Some(channel) && self.wants_row(message)
    }

    pub fn set_channel(&mut self, channel: u64, reveal: bool) {
        self.exceptions.clear();
        self.channel = Some(channel);
        self.all = reveal;
    }

    /// Return the single changed row, or None when old rows in another
    /// channel must also disappear from Sunbird's decoration cache.
    pub fn set_message(&mut self, channel: u64, message: u64, reveal: bool) -> Option<u64> {
        let clear_other_channel = self.active() && self.channel != Some(channel);
        if self.channel != Some(channel) {
            self.set_channel(channel, false);
        }
        if self.all == reveal {
            self.exceptions.remove(&message);
        } else {
            self.exceptions.insert(message);
        }
        (!clear_other_channel).then_some(message)
    }
}

/// Return the end of a matched inline or fenced code span. Unmatched
/// delimiters are ordinary text, so later spoilers can still be read.
fn code_end(text: &str, start: usize) -> usize {
    let rest = &text[start..];
    let ticks = rest.bytes().take_while(|b| *b == b'`').count();
    let body = start + ticks;
    if ticks > 3 {
        return body;
    }
    let delimiters = &rest[..ticks];
    text[body..]
        .find(delimiters)
        .map_or(body, |offset| body + offset + ticks)
}

/// ASCII delimiters are always UTF-8 boundaries. Never slice on a scan
/// position after skipping an escape, which could precede a multibyte char.
pub fn spoiler_text(text: &str) -> Option<String> {
    if !text.contains("||") {
        return None;
    }
    let bytes = text.as_bytes();
    let mut at = 0;
    let mut open = None;
    let mut out = String::new();
    while at < bytes.len() {
        match bytes[at] {
            b'\\' => at += 2,
            b'`' => at = code_end(text, at),
            b'|' if bytes.get(at + 1) == Some(&b'|') => {
                if let Some(start) = open.take() {
                    let part: &str = &text[start..at];
                    if !part.trim().is_empty() {
                        if !out.is_empty() {
                            out.push('\n');
                        }
                        out.push_str("**Spoiler** · ");
                        out.push_str(part);
                    }
                } else {
                    open = Some(at + 2);
                }
                at += 2;
            }
            _ => at += 1,
        }
    }
    (!out.is_empty()).then_some(out)
}

/// Only explicitly named spoiler pictures from this very attachment.
pub fn spoiler_image(
    channel: u64,
    id: u64,
    filename: &str,
    mime: &str,
    url: &str,
    sensitive: bool,
) -> bool {
    if sensitive
        || !filename.starts_with("SPOILER_")
        || !matches!(
            mime,
            "image/jpeg" | "image/png" | "image/webp" | "image/gif"
        )
    {
        return false;
    }
    let Some(path) = url
        .strip_prefix("https://cdn.discordapp.com/attachments/")
        .or_else(|| url.strip_prefix("https://media.discordapp.net/attachments/"))
    else {
        return false;
    };
    path.strip_prefix(&format!("{channel}/{id}/"))
        .and_then(|rest| rest.split('?').next())
        .is_some_and(|name| {
            !name.is_empty() && !name.contains(['/', '\\', '#']) && name != ".." && name != "."
        })
}

/// Fit an image into the dialog without upscaling. Dimensions may come
/// from a malformed row, so keep the intermediate products in u64.
pub fn fit(width: u32, height: u32) -> Option<(u32, u32)> {
    if width == 0 || height == 0 {
        return None;
    }
    let w = u64::from(width);
    let h = u64::from(height);
    let scale = (w * 300).max(h * 400).max(400 * 300);
    let side = |value: u64| u32::try_from((value * 400 * 300 / scale).max(1)).ok();
    Some((side(w)?, side(h)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn multiple_and_adjacent() {
        assert_eq!(
            spoiler_text("Before ||one||||two|| then ||**three**||").as_deref(),
            Some("**Spoiler** · one\n**Spoiler** · two\n**Spoiler** · **three**")
        );
    }

    #[test]
    fn unicode_and_multiline() {
        assert_eq!(
            spoiler_text("é \\☀ ||初め\n終わり||").as_deref(),
            Some("**Spoiler** · 初め\n終わり")
        );
    }

    #[test]
    fn ignores_empty_unpaired_and_escaped_delimiters() {
        for text in [
            "",
            "||",
            "plain | bar",
            "||||",
            "||   ||",
            "||open",
            r"\||literal\||",
        ] {
            assert_eq!(spoiler_text(text), None);
        }
        assert_eq!(
            spoiler_text(r"\\||real||").as_deref(),
            Some("**Spoiler** · real")
        );
    }

    #[test]
    fn code_spans_and_fences_are_literal() {
        let input = "`||x||` ``||y||``\n```txt\n||z||\n```\n||use `a || b`||";
        assert_eq!(
            spoiler_text(input).as_deref(),
            Some("**Spoiler** · use `a || b`")
        );
        assert_eq!(
            spoiler_text("` ||still valid||").as_deref(),
            Some("**Spoiler** · still valid")
        );
    }

    #[test]
    fn message_toggle_does_not_enable_the_channel() {
        let mut state = Selection::default();
        assert!(!state.active());
        assert_eq!(state.set_message(10, 11, true), Some(11));
        assert_eq!(state.set_message(10, 11, true), Some(11));
        assert!(!state.wants_row(12));
        assert!(state.shows(10, 11));
        assert!(!state.shows(10, 12));
        assert!(!state.whole(10));
        assert_eq!(state.set_message(10, 11, false), Some(11));
        assert!(!state.active());
    }

    #[test]
    fn channel_toggle_resets_exceptions() {
        let mut state = Selection::default();
        state.set_channel(10, true);
        assert!(state.whole(10));
        assert!(state.shows(10, 11));
        assert_eq!(state.set_message(10, 11, false), Some(11));
        assert!(!state.shows(10, 11));
        assert!(state.shows(10, 12));
        state.set_channel(10, true);
        assert!(state.shows(10, 11));
        state.set_channel(10, false);
        assert!(!state.shows(10, 12));
        assert!(!state.active());
    }

    #[test]
    fn a_second_channel_clears_the_previous_one() {
        let mut state = Selection::default();
        state.set_channel(10, true);
        assert!(!state.shows(20, 11));
        assert_eq!(state.set_message(20, 22, true), None);
        assert!(!state.shows(10, 11));
        assert!(state.shows(20, 22));
        assert!(!state.shows(20, 23));
    }

    #[test]
    fn gallery_uses_only_marked_matching_discord_images() {
        let url = "https://cdn.discordapp.com/attachments/10/42/SPOILER_pic.png?x=1";
        let image =
            |name, mime, link, sensitive| spoiler_image(10, 42, name, mime, link, sensitive);
        assert!(image("SPOILER_pic.png", "image/png", url, false));
        assert!(!image("pic.png", "image/png", url, false));
        assert!(!image("SPOILER_pic.png", "image/png", url, true));
        assert!(!image("SPOILER_pic.png", "video/mp4", url, false));
        for bad in [
            "https://cdn.discordapp.com.other.test/attachments/10/42/a.png",
            "https://cdn.discordapp.com/attachments/99/42/a.png",
            "https://cdn.discordapp.com/attachments/10/100/a.png",
            "https://cdn.discordapp.com/attachments/10/42/../file",
        ] {
            assert!(!image("SPOILER_pic.png", "image/png", bad, false));
        }
    }

    #[test]
    fn image_sizing_keeps_aspect_and_bounds() {
        assert_eq!(fit(1920, 1080), Some((400, 225)));
        assert_eq!(fit(400, 800), Some((150, 300)));
        assert_eq!(fit(96, 96), Some((96, 96)));
        assert_eq!(fit(0, 50), None);
        assert_eq!(fit(u32::MAX, 1), Some((400, 1)));
    }
}
