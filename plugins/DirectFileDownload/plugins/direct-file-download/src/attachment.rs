pub struct Attachment {
    pub url: String,
    pub name: String,
}

fn id_matches(text: &str, expected: u64) -> bool {
    expected != 0
        && text.len() <= 20
        && text.bytes().all(|b| b.is_ascii_digit())
        && text.parse::<u64>() == Ok(expected)
}

pub fn allowed(url: &str, channel: u64, attachment: u64) -> bool {
    if url.len() > 8192
        || url
            .bytes()
            .any(|c| !c.is_ascii_graphic() || matches!(c, b'#' | b'\\'))
    {
        return false;
    }
    let Some(rest) = url.strip_prefix("https://cdn.discordapp.com/attachments/") else {
        return false;
    };
    let mut parts = rest.split('?').next().unwrap_or_default().split('/');
    let Some(room) = parts.next() else {
        return false;
    };
    let Some(id) = parts.next() else { return false };
    let Some(leaf) = parts.next() else {
        return false;
    };
    let lower = leaf.to_ascii_lowercase();
    parts.next().is_none()
        && id_matches(room, channel)
        && id_matches(id, attachment)
        && !matches!(leaf, "" | "." | "..")
        && !["%2f", "%5c", "%2e"].iter().any(|bad| lower.contains(bad))
}

// The sender controls the original filename. Preserve ordinary media extensions.
// Use an inert default for anything active, ambiguous or otherwise unknown.
pub fn suggestion(name: &str) -> String {
    let base = name
        .split('.')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_uppercase();
    if name.len() > 200
        || base.is_empty()
        || matches!(
            base.as_str(),
            "CON" | "PRN" | "AUX" | "NUL" | "CLOCK$" | "CONIN$" | "CONOUT$"
        )
        || ((base.starts_with("COM") || base.starts_with("LPT")) && base.chars().count() == 4)
        || name.ends_with([' ', '.'])
        || name.starts_with(' ')
        || name.chars().any(|c| {
            c.is_control()
                || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
                || "<>:\"/\\|?*".contains(c)
        })
    {
        return "attachment.download".into();
    }
    let ext = name.rsplit_once('.').map_or("", |(_, ext)| ext);
    match ext.to_ascii_lowercase().as_str() {
        "jpg" | "jpeg" | "png" | "webp" | "gif" | "avif" | "bmp" | "mp3" | "flac" | "wav"
        | "ogg" | "mp4" | "m4a" | "webm" | "mov" | "mkv" | "txt" | "md" | "json" => name.to_owned(),
        _ => format!("{name}.download"),
    }
}

pub fn response_ok(status: u16, headers: &[(String, String)], body_len: usize) -> bool {
    status == 200
        && headers.iter().all(|(name, value)| {
            !name.eq_ignore_ascii_case("content-length")
                || value.trim().parse::<usize>() == Ok(body_len)
        })
}

pub fn pick(list: &[Attachment], index: Option<u32>) -> Option<&Attachment> {
    list.get(index? as usize)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signed_url_matches_the_selected_channel_and_file() {
        let url = "https://cdn.discordapp.com/attachments/11/22/a%20b.jpg?ex=1&hm=example";
        assert!(allowed(url, 11, 22));
        assert!(!allowed(url, 99, 22));
        assert!(!allowed(url, 11, 11));
    }

    #[test]
    fn only_direct_attachment_paths() {
        for tail in [
            ".invalid/attachments/1/2/a",
            "@invalid/attachments/1/2/a",
            "/avatars/1/2/a",
            "/attachments/1/X/a",
            "/attachments/1/2/..",
            "/attachments/1/2/a%2fb",
            "/attachments/1/2/a%5cb",
            "/attachments/1/2/a/b",
            "/attachments/1/2/a\r\nInjected",
            "/attachments/1/2/a#fragment",
            "/attachments/1/2/",
            "/attachments/1/2/%2e.",
        ] {
            assert!(
                !allowed(&format!("https://cdn.discordapp.com{tail}"), 1, 2),
                "{tail}"
            );
        }
    }

    #[test]
    fn filenames_are_only_suggestions() {
        for name in [
            "..\\report.txt",
            "C:\\path",
            "foo:bar.txt",
            "NUL.jpg",
            "COM1.txt",
            "LPT2",
            "...",
            "foo\0.jpg",
            "a\u{202e}gpj.exe",
            "x. ",
        ] {
            assert_eq!(suggestion(name), "attachment.download");
        }
        assert_eq!(suggestion("sample.bin"), "sample.bin.download");
        assert_eq!(suggestion("旅行.png"), "旅行.png");
    }

    #[test]
    fn partial_and_error_responses_never_reach_save_as() {
        let headers = [("Content-Length".into(), " 3 ".into())];
        for status in [206, 301, 403, 500] {
            assert!(!response_ok(status, &headers, 3));
        }
        assert!(!response_ok(200, &headers, 2));
        assert!(response_ok(200, &headers, 3));
        assert!(response_ok(200, &[], 0));
    }

    #[test]
    fn picker_obeys_selection_and_cancellation() {
        let files = ["one", "two"].map(|name| Attachment {
            name: name.to_owned(),
            url: String::new(),
        });
        assert!(pick(&files, None).is_none());
        assert!(pick(&files, Some(2)).is_none());
        assert_eq!(pick(&files, Some(1)).unwrap().name, "two");
    }
}
