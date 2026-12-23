//! A composer shortcut on Sunbird's desktop message hover bar.
mod mention;

use std::cell::RefCell;
use sunbird::plugin::{
   entities::Message,
   types::Icon,
   ui::{Action, Choice, MessageAction, add_message_button, current_place, insert_composer, toast},
};

thread_local! {
   static BUTTON: RefCell<Option<Action>> = const { RefCell::new(None) };
}

struct QuickMentionToolbar;

#[sunbird_sdk::plugin(
   grants: [],
   description: "Mention a message author from the hover toolbar",
   platform: "windows-x86_64",
   version: "1.0.0",
   author: "ImmortalWhisper",
)]
impl Plugin for QuickMentionToolbar {
   async fn init() -> Result<(), String> {
      let button = MessageAction {
         row: Choice {
            label: "Mention author".into(),
            icon: Some(Icon::Mana("At".into())),
            danger: false,
         },
         priority: 0,
         conditional: true,
         children: vec![],
      };
      let handle = add_message_button(0, &button)
         .map_err(|error| format!("Message toolbar unavailable ({})", error.name()))?;
      BUTTON.set(Some(handle));
      Ok(())
   }

   fn action_visible(_tag: u32, message: &Message) -> bool {
      message
         .author()
         .and_then(|user| user.id())
         .is_some_and(|id| id != 0)
   }

   async fn message_action(_tag: u32, _child: Option<u32>, message: &Message) {
      let user = message.author().and_then(|user| user.id());
      match mention::draft(user, message.channel(), current_place().channel) {
         Err(reason) => toast(reason),
         Ok(text) => {
            if let Err(error) = insert_composer(&text) {
               toast(&format!("Cannot insert mention ({})", error.name()));
            }
         }
      }
   }
}
