//! Select Phoenix's own expanded layout for each message toolbar.
use std::cell::RefCell;

use sunbird::plugin::tweaks::{
   Held,
   take,
};

thread_local! {
   static LAYOUT: RefCell<Option<Held>> = const { RefCell::new(None) };
}

struct ShowAllMessageButtons;

#[sunbird_sdk::plugin(
   platform: "windows-x86_64",
   grants: [],
   description: "Show the Shift toolbar when hovering over a message",
   version: "1.0.0",
   author: "ImmortalWhisper",
)]
impl Plugin for ShowAllMessageButtons {
   async fn init() -> Result<(), String> {
      let expanded = take("expanded-message-toolbar").map_err(|err| {
         format!(
            "Requires a Sunbird build with the expanded message toolbar ({})",
            err.name()
         )
      })?;
      LAYOUT.set(Some(expanded));
      Ok(())
   }
}
