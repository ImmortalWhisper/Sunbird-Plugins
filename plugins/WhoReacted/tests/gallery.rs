// Run inside the pinned plugin-harness test target, as described in README.md.
mod who_reacted {
    use plugin_harness::{Api, Message, Method, scenario};
    use serde_json::json;

    fn reaction(kind: u8, cursor: &str) -> Api {
        Api::Other {
            method: Method::Get,
            path: format!(
                "/channels/1/messages/900/reactions/party%3A99?type={kind}&limit=13{cursor}"
            ),
        }
    }

    scenario!(navigates_reactions_and_renders_the_avatar_nodes, |app| {
        let menu = app.action();
        assert_eq!(menu.label(), "Who reacted?");
        app.reply_with(
            Api::Messages { channel: 1 },
            200,
            &json!([{
                "id":"900","channel_id":"1","reactions":[{
                    "emoji":{"name":"party","id":"99"},
                    "count":14,"count_details":{"normal":13,"burst":1}
                }]
            }]),
        );
        let people: Vec<_> = (1..=13)
            .map(|i| {
                json!({
                    "id":i.to_string(),"username":format!("user{i}"),"discriminator":"0004"
                })
            })
            .collect();
        app.reply_with(reaction(0, ""), 200, &people);
        app.reply_with(reaction(0, "&after=12"), 200, &vec![people[12].clone()]);
        app.reply_with(
            reaction(1, ""),
            200,
            &json!([{
                "id":"66","username":"wave","global_name":"Wave",
                "avatar":"a_12345678901234567890123456789012"
            }]),
        );
        menu.press(&Message::new(900));
        assert_eq!(
            app.requests(),
            [Api::Messages { channel: 1 }, reaction(0, "")]
        );
        assert_eq!(app.page().title(), "Who reacted?");
        assert_eq!(app.page().images().len(), 12);
        assert_eq!(
            app.page().images()[0],
            "https://cdn.discordapp.com/embed/avatars/4.png"
        );
        app.page().press(1);
        assert_eq!(app.page().texts(), ["@user13", "Page 2"]);
        app.page().press(0);
        assert_eq!(app.page().images().len(), 12);
        app.page().pick(0, "1");
        assert_eq!(app.page().texts(), ["Wave  @wave", "Page 1"]);
        assert_eq!(
            app.page().images(),
            [
                "https://cdn.discordapp.com/avatars/66/a_12345678901234567890123456789012.png?size=64"
            ]
        );
    });

    scenario!(does_not_open_a_neighboring_message, |app| {
        app.reply_with(
            Api::Messages { channel: 1 },
            200,
            &json!([{
                "id":"901","channel_id":"1","reactions":[{"emoji":{"name":"x"},"count":1}]
            }]),
        );
        app.action().press(&Message::new(900));
        assert_eq!(app.requests(), [Api::Messages { channel: 1 }]);
        assert_eq!(app.toasts(), ["The selected message is unavailable."]);
    });

    scenario!(does_not_retry_when_rate_limited, |app| {
        app.reply(Api::Messages { channel: 1 }, 429);
        app.action().press(&Message::new(900));
        assert_eq!(app.requests(), [Api::Messages { channel: 1 }]);
        assert_eq!(
            app.toasts(),
            ["Discord limited this request. Try again later."]
        );
    });
}
