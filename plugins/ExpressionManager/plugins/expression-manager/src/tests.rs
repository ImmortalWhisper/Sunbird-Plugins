use super::*;

#[test]
fn messages_deduplicate_and_ignore_non_custom_items() {
    let items = collect_message(&json!({
        "content":"hello <:cat:123> <a:dog:444> <a:dog:444> <:abc:../bad> <@123> <:a:3>",
        "reactions":[{"emoji":{"name":"cat","id":"123"}},{"emoji":{"name":"ok","id":"987"}},{"emoji":{"id":null}}],
        "sticker_items":[{"name":"Dance","id":"111","format_type":4}]
    }));
    assert_eq!(items.len(), 4);
    assert_eq!(items[0].markup(), "<:cat:123>");
    assert_eq!(items[1].markup(), "<a:dog:444>");
    assert_eq!(items[2].url(), "https://cdn.discordapp.com/emojis/987.png");
    assert_eq!(
        items[3].url(),
        "https://media.discordapp.net/stickers/111.gif"
    );
    assert_eq!(items[3].route(), "stickers");
}
#[test]
fn permission_matrix() {
    let mut item =
        Item::from_json(&json!({"id":"11","name":"cat","user":{"id":"42"}}), false).unwrap();
    let guild = |bits: u64| {
        Guild::from_json(&json!({"id":"1","name":"test","permissions":bits.to_string()})).unwrap()
    };
    assert!(!guild(0).can_change(42, &item));
    assert!(guild(1 << 43).can_change(42, &item));
    assert!(!guild(1 << 43).can_change(43, &item));
    assert!(guild(1 << 30).can_change(43, &item));
    assert!(!guild(1 << 30).create);
    assert!(guild(8).create);
    item.managed = true;
    assert!(!guild(8).can_change(42, &item));
    assert_eq!(guild(8).id, 1);
    assert_eq!(guild(8).name, "test");
}
#[test]
fn patches_are_sparse() {
    let item = Item::from_json(&json!({"id":"77","name":"wave","format_type":2}), true).unwrap();
    let changes = Changes {
        name: None,
        tags: Some("wave".into()),
        description: Some("Welcome".into()),
    };
    assert_eq!(
        changes.patch(&item).unwrap(),
        json!({"tags":"wave","description":"Welcome"})
    );
    assert!(
        changes
            .patch(&Item {
                sticker: false,
                ..item
            })
            .is_err()
    );
    assert!(!valid_name("single line\n", true));
    assert!(!valid_name("🐈", false));
    assert!(valid_name("my_cat", false));
}
#[test]
fn media_types_and_limits() {
    let item = Item::from_json(&json!({"id":"77","name":"wave"}), false).unwrap();
    assert_eq!(
        item.emoji_upload(b"\x89PNG\r\n\x1a\n").unwrap(),
        json!({"name":"wave","image":"data:image/png;base64,iVBORw0KGgo="})
    );
    assert!(item.validate(b"GIF89a").is_err());
    assert!(item.validate(b"<!doctype html>").is_err());
    let mut huge = b"\x89PNG\r\n\x1a\n".to_vec();
    huge.resize(256 * 1024 + 1, 0);
    assert!(item.validate(&huge).is_err());
    let sticker =
        Item::from_json(&json!({"id":"78","name":"motion","format_type":3}), true).unwrap();
    assert!(sticker.validate(br#"{"layers":[]}"#).is_ok());
    assert!(sticker.validate(br#"{}"#).is_err());
    assert_eq!(sticker.url(), "https://cdn.discordapp.com/stickers/78.json");
}
