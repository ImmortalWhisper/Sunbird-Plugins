include!("binding.rs");

use std::cell::RefCell;
use sunbird::plugin::{
   discord_write::{Write, WriteMethod, send},
   entities::{Message, MessageFlags},
   host::{current_user, defer},
   ui::{Gesture, Mounted, add_double_tap, add_message_click, keys_held, toast},
};

#[derive(sunbird_sdk::Settings)]
struct Options {
   #[setting(key = "own", title = "Double-click your messages", default = Binding::Edit)]
   own: Binding,
   #[setting(
      key = "reply",
      title = "Double-click others' messages to reply",
      default = true
   )]
   reply: bool,
   #[setting(key = "modifier", title = "Key required for double-clicks", default = Modifier::Any)]
   modifier: Modifier,
   #[setting(
      key = "deleteOwn",
      title = "Backspace + click deletes your message",
      description = "Deletes immediately without confirmation. This does not affect the regular Delete menu.",
      default = false
   )]
   delete_own: bool,
}

thread_local! {
   static DOUBLE: RefCell<Option<Mounted>> = const {RefCell::new(None)};
   static SINGLE: RefCell<Option<Mounted>> = const {RefCell::new(None)};
   static PENDING: RefCell<Option<Delete>> = const {RefCell::new(None)};
}

fn set_delete(on: bool) -> Result<(), String> {
   let listener = if on {
      Some(
         add_message_click(1)
            .map_err(|error| format!("Single clicks unavailable ({})", error.name()))?,
      )
   } else {
      None
   };
   SINGLE.set(listener);
   Ok(())
}

fn author(message: &Message) -> Option<u64> {
   message.author()?.id()
}

fn transient(message: &Message) -> bool {
   message
      .flags()
      .intersects(MessageFlags::LOADING | MessageFlags::EPHEMERAL)
}

struct MessageClickActions;

#[sunbird_sdk::plugin(
   settings: Options,
   grants: [discord_write],
   description: "Configure double-click edit and reply, with optional Backspace-click deletion",
   version: "1.0.0",
   platform: "windows-x86_64",
   author: "ImmortalWhisper",
)]
impl Plugin for MessageClickActions {
   async fn init() -> Result<(), String> {
      let handle = add_double_tap(0)
         .map_err(|error| format!("Double clicks unavailable ({})", error.name()))?;
      DOUBLE.set(Some(handle));
      set_delete(Options::load().delete_own)
   }

   async fn setting_changed(key: OptionsKey, options: Options) {
      if matches!(key, OptionsKey::DeleteOwn)
         && let Err(reason) = set_delete(options.delete_own)
      {
         toast(&reason);
      }
   }

   fn double_tapped(_tag: u32, message: &Message) -> Option<Gesture> {
      let keys = keys_held()?;
      let options = Options::load();
      if !options
         .modifier
         .accepts(keys.ctrl, keys.shift, keys.alt, keys.backspace)
         || message.id().is_none_or(|id| id == 0)
         || transient(message)
      {
         return None;
      }
      match double_click(author(message), current_user(), options.own, options.reply) {
         Binding::Edit => Some(Gesture::Edit),
         Binding::Reply => Some(Gesture::Reply),
         Binding::Off => None,
      }
   }

   fn message_clicked(_tag: u32, message: &Message) -> bool {
      if !keys_held().is_some_and(|keys| keys.backspace)
         || !Options::load().delete_own
         || transient(message)
      {
         return false;
      }
      let Some(target) = Delete::for_own(
         author(message),
         current_user(),
         message.channel(),
         message.id(),
      ) else {
         return false;
      };
      // Keep just one outstanding delete, including while Discord answers.
      if PENDING.with_borrow(Option::is_some) {
         toast("A deletion is already pending");
         return true;
      }
      PENDING.set(Some(target));
      defer(1, target.message);
      true
   }

   async fn deferred(_tag: u32, id: u64) {
      let Some(target) = PENDING
         .with_borrow(|request| *request)
         .filter(|target| target.message == id)
      else {
         return;
      };
      if let Some(path) = target.path(current_user(), Options::load().delete_own) {
         let result = send(Write {
            method: WriteMethod::Delete,
            path,
            body: None,
         })
         .await;
         match result {
            Ok(response) if (200..300).contains(&response.status) => {}
            Ok(response) => toast(&format!("Delete failed (HTTP {})", response.status)),
            Err(_) => toast("Delete failed. Check your connection."),
         }
      }
      PENDING.set(None);
   }
}
