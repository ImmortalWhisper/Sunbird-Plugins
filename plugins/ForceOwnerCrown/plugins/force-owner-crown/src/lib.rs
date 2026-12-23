//! Adapted from Selene's Always Owner Crown. Only Discord draws the indicator.

use std::{
   cell::RefCell,
   collections::HashMap,
};

use sunbird::plugin::{
   gateway::{
      Filter,
      Payload,
      Subscription,
      subscribe,
   },
   host::{
      current_user,
      defer,
      sleep,
   },
   json::Value,
   stores::{
      Cell,
      sql,
   },
   ui::{
      Mounted,
      set_member_owners,
   },
};
use sunbird_sdk::Event;

#[derive(Clone, Copy, sunbird_sdk::Tag)]
enum Hook {
   Warm,
   Ready,
   Guild,
   Leave,
}

#[derive(Default)]
struct State {
   subscriptions: Vec<Subscription>,
   list:          Option<Mounted>,
   // A tombstone keeps an old local row from restoring a departed guild.
   owners:        HashMap<u64, Option<u64>>,
   generation:    u64,
   changed:       bool,
}

thread_local! {
   static STATE: RefCell<State> = RefCell::default();
}

impl State {
   fn reset(&mut self) {
      self.generation = self.generation.wrapping_add(1);
      self.owners.clear();
      self.changed = true;
   }

   fn guild(&mut self, guild: &Value) {
      let Some(id) = guild
         .get("id")
         .and_then(|v| v.unsigned())
         .filter(|&n| n != 0)
      else {
         return;
      };
      if let Some(owner) = guild
         .get("properties")
         .and_then(|p| p.get("owner_id"))
         .and_then(|v| v.unsigned())
         .or_else(|| guild.get("owner_id").and_then(|v| v.unsigned()))
         .filter(|&n| n != 0)
      {
         self.changed |= self.owners.insert(id, Some(owner)) != Some(Some(owner));
      }
   }

   fn publish(&mut self) {
      if !self.changed {
         return;
      }
      let owners = self
         .owners
         .iter()
         .filter_map(|(&guild, &owner)| Some((guild, owner?)))
         .collect::<Vec<_>>();
      if let Ok(list) = set_member_owners(&owners) {
         self.list = Some(list);
         self.changed = false;
      } else {
         self.list = None;
      }
   }
}

fn number(cell: &Cell) -> Option<u64> {
   match cell {
      Cell::Text(s) => s.parse().ok(),
      Cell::Integer(n) => u64::try_from(*n).ok(),
      Cell::Blob(bytes) => std::str::from_utf8(bytes).ok()?.parse().ok(),
      _ => None,
   }
   .filter(|&n| n != 0)
}

// A login can race the local guild store. Fill gaps without ever overriding
// a newer ownership event, and stop as soon as the snapshot is complete.
async fn preload(generation: u64) {
   const QUERY: &str = include_str!("owner.sql");
   let account = current_user();
   for delay in [0, 100, 250, 500, 1_000, 2_000, 4_000] {
      if delay != 0 {
         sleep(delay).await;
      }
      if account != current_user() || STATE.with_borrow(|s| s.generation != generation) {
         return;
      }
      let Ok(rows) = sql(QUERY.to_owned(), Vec::new()).await else {
         continue;
      };
      if account != current_user() {
         return;
      }
      let done = STATE.with_borrow_mut(|s| {
         if generation != s.generation {
            return true;
         }
         let mut complete = !rows.rows.is_empty();
         for row in rows.rows {
            let [key, owner] = row.as_slice() else {
               continue;
            };
            let Some(guild) = number(key) else { continue };
            if let std::collections::hash_map::Entry::Vacant(slot) = s.owners.entry(guild) {
               if let Some(user) = number(owner) {
                  slot.insert(Some(user));
                  s.changed = true;
               } else {
                  complete = false;
               }
            }
         }
         s.publish();
         complete
      });
      if done {
         break;
      }
   }
}

struct ForceOwnerCrown;

#[sunbird_sdk::plugin(
   platform: "windows",
   grants: [gateway],
   description: "Shows Discord's built-in owner crown in server member lists on Windows x64.",
   version: "2.0.0",
   author: "ImmortalWhisper",
   tags: Hook,
)]
impl Plugin for ForceOwnerCrown {
   async fn init() -> Result<(), String> {
      let list = set_member_owners(&[])
         .map_err(|err| format!("Native owner crowns require a compatible Sunbird build on Windows x64 ({})", err.name()))?;
      let all = Filter {
         channel: None,
         guild:   None,
         author:  None,
      };
      let mut subscriptions = Vec::new();
      for (tag, event) in [
         (Hook::Ready, Event::Ready),
         (Hook::Guild, Event::GuildCreate),
         (Hook::Guild, Event::GuildUpdate),
         (Hook::Leave, Event::GuildDelete),
      ] {
         if let Ok(sub) = subscribe(tag.into(), event.name(), all) {
            subscriptions.push(sub);
         }
      }
      STATE.with_borrow_mut(|s| {
         s.list = Some(list);
         s.subscriptions = subscriptions;
      });
      defer(Hook::Warm.into(), 0);
      Ok(())
   }

   async fn deferred(_tag: Hook, generation: u64) {
      preload(generation).await;
   }

   async fn account_switched(_user: u64) {
      STATE.with_borrow_mut(|s| {
         s.reset();
         s.publish();
         defer(Hook::Warm.into(), s.generation);
      });
   }

   async fn gateway_event(tag: Hook, payload: &Payload) {
      let json = payload.json();
      STATE.with_borrow_mut(|s| {
         match tag {
            Hook::Ready => {
               s.reset();
               if let Some(guilds) = json.get("guilds") {
                  for guild in guilds.items() {
                     s.guild(&guild);
                  }
               }
               defer(Hook::Warm.into(), s.generation);
            },
            Hook::Guild => s.guild(&json),
            Hook::Leave => {
               if json.get("unavailable").and_then(|v| v.boolean()) != Some(true)
                  && let Some(id) = json.get("id").and_then(|v| v.unsigned())
               {
                  s.changed |= s.owners.insert(id, None) != Some(None);
               }
            },
            Hook::Warm => return,
         }
         s.publish();
      });
   }
}
