fn digits(s: &str) -> bool {
    s.len() <= 20 && s.bytes().all(|b| b.is_ascii_digit())
}
fn letters(s: &str) -> bool {
    s.len() == 2 && s.bytes().all(|b| b.is_ascii_lowercase())
}
fn slug(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 128
        && s.as_bytes()[0].is_ascii_alphanumeric()
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

// Reject every route outside these page types. Discard Steam's decorative slug.
pub fn route(input: &str) -> Option<String> {
    if input.len() > 512 {
        return None;
    }
    let (host, path) = input.strip_prefix("https://")?.split_once('/')?;
    let path = path.strip_suffix('/').unwrap_or(path);
    let parts: Vec<_> = path.split('/').collect();
    if !parts
        .iter()
        .all(|s| slug(s) || s.strip_prefix("pl.").is_some_and(slug))
    {
        return None;
    }
    let parts = parts.as_slice();
    match host {
        "open.spotify.com" => {
            let parts = match parts {
                [locale, tail @ ..] if locale.strip_prefix("intl-").is_some_and(letters) => tail,
                _ => parts,
            };
            let [
                kind @ ("track" | "album" | "artist" | "playlist" | "episode" | "show" | "user"
                | "prerelease"),
                id,
            ] = parts
            else {
                return None;
            };
            slug(id).then(|| format!("spotify:{kind}:{id}"))
        }
        "store.steampowered.com" => {
            let [kind @ ("app" | "sub" | "bundle"), id, tail @ ..] = parts else {
                return None;
            };
            (digits(id) && tail.len() <= 1)
                .then(|| format!("steam://openurl/https://store.steampowered.com/{kind}/{id}/"))
        }
        "steamcommunity.com" => match parts {
            ["profiles", id] if digits(id) => Some(format!(
                "steam://openurl/https://steamcommunity.com/profiles/{id}"
            )),
            [kind @ ("id" | "groups"), name] if slug(name) => Some(format!(
                "steam://openurl/https://steamcommunity.com/{kind}/{name}"
            )),
            _ => None,
        },
        "store.epicgames.com" => {
            let parts = match parts {
                [locale, tail @ ..]
                    if letters(locale)
                        || locale
                            .split_once('-')
                            .is_some_and(|(a, b)| letters(a) && letters(b)) =>
                {
                    tail
                }
                _ => parts,
            };
            let ["p", name] = parts else { return None };
            slug(name).then(|| format!("com.epicgames.launcher://store/p/{name}"))
        }
        "listen.tidal.com" | "tidal.com" => {
            let parts = parts.strip_prefix(&["browse"]).unwrap_or(parts);
            let [
                kind @ ("track" | "album" | "artist" | "playlist" | "user" | "video" | "mix"),
                id,
            ] = parts
            else {
                return None;
            };
            id.bytes()
                .all(|b| b.is_ascii_hexdigit() || b == b'-')
                .then(|| format!("tidal://{kind}/{id}"))
        }
        "music.apple.com" | "geo.music.apple.com" => {
            let (locale, parts) = match parts {
                [country, tail @ ..] if letters(country) => (*country, tail),
                _ => ("us", parts),
            };
            let [
                kind @ ("album" | "artist" | "song" | "playlist" | "curator"),
                rest @ ..,
            ] = parts
            else {
                return None;
            };
            let id = match rest {
                [id] => *id,
                [name, id] if slug(name) => *id,
                _ => return None,
            };
            (digits(id) || (*kind == "playlist" && id.strip_prefix("pl.").is_some_and(slug))).then(
                || {
                    format!(
                        "itunes://music.apple.com/{locale}/{kind}/{}",
                        rest.join("/")
                    )
                },
            )
        }
        "vrchat.com" => {
            let ["home", kind, id] = parts else {
                return None;
            };
            let prefix = match *kind {
                "user" => "usr_",
                "avatar" => "avtr_",
                "world" => "wrld_",
                "group" => "grp_",
                _ => return None,
            };
            let uuid = id.strip_prefix(prefix)?;
            let shape = [8, 4, 4, 4, 12];
            (uuid.split('-').map(str::len).eq(shape)
                && uuid.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-'))
            .then(|| format!("vrcx://{kind}/{id}"))
        }
        "t.me" => {
            let [username] = parts else { return None };
            ((5..=32).contains(&username.len())
                && username.as_bytes()[0].is_ascii_alphabetic()
                && username
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'_'))
            .then(|| format!("tg://resolve?domain={username}"))
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::route;
    #[test]
    fn maps_app_pages() {
        for (source, expected) in [
            (
                "open.spotify.com/intl-es/track/abc123",
                "spotify:track:abc123",
            ),
            (
                "store.steampowered.com/app/123/Game_Title/",
                "steam://openurl/https://store.steampowered.com/app/123/",
            ),
            (
                "steamcommunity.com/profiles/123",
                "steam://openurl/https://steamcommunity.com/profiles/123",
            ),
            (
                "store.epicgames.com/en-us/p/some-game",
                "com.epicgames.launcher://store/p/some-game",
            ),
            ("listen.tidal.com/browse/album/123", "tidal://album/123"),
            (
                "music.apple.com/fr/playlist/mix/pl.a1",
                "itunes://music.apple.com/fr/playlist/mix/pl.a1",
            ),
            (
                "geo.music.apple.com/album/123",
                "itunes://music.apple.com/us/album/123",
            ),
            (
                "vrchat.com/home/user/usr_12345678-abcd-0000-abcd-0123456789ab",
                "vrcx://user/usr_12345678-abcd-0000-abcd-0123456789ab",
            ),
            ("t.me/example", "tg://resolve?domain=example"),
        ] {
            assert_eq!(
                route(&format!("https://{source}")).as_deref(),
                Some(expected)
            );
        }
    }

    #[test]
    fn rejects_non_page_routes() {
        for page in [
            "https://store.steampowered.com/run/123",
            "https://t.me/joinchat/xyz",
            "steam://run/123",
            "https://steamcommunity.com/linkfilter/anything",
            "https://open.spotify.com/album/a/b",
            "https://music.apple.com/us/song/..",
            "https://store.epicgames.com/en-us/p/abc/def",
            "https://t.me/\0abc",
            "https://vrchat.com/home/user/avtr_12345678-abcd-0000-abcd-0123456789ab",
            "https://tidal.com/album/a%2fb",
            "https://open.spotify.com/track/🎵",
            "https://open.spotify.com/track/abc?url=x",
            "https://t.me/example#x",
            "https://open.spotify.com/track/example x",
            "https://spotify.link/example",
        ] {
            assert_eq!(route(page), None, "{page}");
        }
    }

    #[test]
    fn requires_exact_origin() {
        for host in [
            "t.me.evil.test",
            "a.t.me",
            "t.me.",
            "t.me:443",
            "x@t.me",
            "t.me\\x",
        ] {
            assert_eq!(route(&format!("https://{host}/example")), None);
        }
        assert_eq!(route("http://t.me/example"), None);
    }
}
