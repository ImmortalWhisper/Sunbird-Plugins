//! Standalone switch for Sunbird's no-animation-typing-dots tweak.

use std::cell::RefCell;

use sunbird::plugin::tweaks::{
   Held,
   take,
};

thread_local! {
   static DOTS: RefCell<Option<Held>> = const { RefCell::new(None) };
}

struct NoTypingAnimation;

#[sunbird_sdk::plugin(
   platform: "windows-x86_64",
   grants: [],
   description: "Keep native typing dots visible and still. Requires the Sunbird typing dots runtime change.",
   version: "1.0.0",
   author: "ImmortalWhisper",
)]
impl Plugin for NoTypingAnimation {
   async fn init() -> Result<(), String> {
      let hold = take("no-animation-typing-dots").map_err(|err| {
         format!(
            "Static typing dots unavailable ({}). Install a Windows x64 Sunbird build with the typing dots tweak.",
            err.name()
         )
      })?;
      DOTS.set(Some(hold));
      Ok(())
   }
}
