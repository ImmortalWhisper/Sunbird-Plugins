#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[cfg_attr(not(test), derive(sunbird_sdk::Choice))]
pub enum Modifier {
   #[cfg_attr(not(test), choice(value = "any", label = "No key required"))]
   Any,
   #[cfg_attr(not(test), choice(value = "either", label = "Ctrl or Shift"))]
   Either,
   #[cfg_attr(not(test), choice(value = "ctrl", label = "Ctrl"))]
   Ctrl,
   #[cfg_attr(not(test), choice(value = "shift", label = "Shift"))]
   Shift,
   #[cfg_attr(not(test), choice(value = "both", label = "Ctrl and Shift"))]
   Both,
   #[cfg_attr(not(test), choice(value = "alt", label = "Alt"))]
   Alt,
}

impl Modifier {
   pub fn accepts(self, ctrl: bool, shift: bool, alt: bool, backspace: bool) -> bool {
      if backspace {
         return false;
      }
      match self {
         Self::Any => true,
         Self::Either => ctrl || shift,
         Self::Both => ctrl && shift,
         Self::Ctrl => ctrl,
         Self::Shift => shift,
         Self::Alt => alt,
      }
   }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[cfg_attr(not(test), derive(sunbird_sdk::Choice))]
pub enum Binding {
   #[cfg_attr(not(test), choice(value = "edit", label = "Edit"))]
   Edit,
   #[cfg_attr(not(test), choice(value = "reply", label = "Reply"))]
   Reply,
   #[cfg_attr(not(test), choice(value = "off", label = "Do nothing"))]
   Off,
}

pub fn double_click(
   author: Option<u64>,
   current: Option<u64>,
   own: Binding,
   reply: bool,
) -> Binding {
   match (author, current) {
      (Some(1..), Some(1..)) if author == current => own,
      (Some(1..), Some(1..)) if reply => Binding::Reply,
      _ => Binding::Off,
   }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Delete {
   pub channel: u64,
   pub author: u64,
   pub message: u64,
}

impl Delete {
   pub fn for_own(
      author: Option<u64>,
      current: Option<u64>,
      channel: Option<u64>,
      message: Option<u64>,
   ) -> Option<Self> {
      let request = Self {
         channel: channel?,
         author: author?,
         message: message?,
      };
      (request.author == current?
         && request.author != 0
         && request.channel != 0
         && request.message != 0)
         .then_some(request)
   }

   pub fn path(self, current: Option<u64>, enabled: bool) -> Option<String> {
      (enabled && current == Some(self.author))
         .then(|| format!("/channels/{}/messages/{}", self.channel, self.message))
   }
}

#[cfg(test)]
mod tests {
   use super::*;

   #[test]
   fn modifier_combinations() {
      for (modifier, cases) in [
         (Modifier::Any, [true, true, true, true, true]),
         (Modifier::Either, [false, true, true, true, false]),
         (Modifier::Both, [false, false, false, true, false]),
         (Modifier::Ctrl, [false, true, false, true, false]),
         (Modifier::Shift, [false, false, true, true, false]),
         (Modifier::Alt, [false, false, false, false, true]),
      ] {
         for (i, expected) in cases.into_iter().enumerate() {
            assert_eq!(
               modifier.accepts(i & 1 != 0, i & 2 != 0, i == 4, false),
               expected
            );
            assert!(!modifier.accepts(i & 1 != 0, i & 2 != 0, i == 4, true));
         }
      }
   }

   #[test]
   fn own_and_other_bindings_are_independent() {
      for own in [Binding::Edit, Binding::Reply, Binding::Off] {
         assert_eq!(double_click(Some(1), Some(1), own, true), own);
         assert_eq!(double_click(Some(2), Some(1), own, true), Binding::Reply);
         assert_eq!(double_click(Some(2), Some(1), own, false), Binding::Off);
         assert_eq!(double_click(None, Some(1), own, true), Binding::Off);
         assert_eq!(double_click(Some(1), None, own, true), Binding::Off);
      }
   }

   #[test]
   fn deletion_needs_own_message_and_stable_account() {
      let me = Some(5);
      let target = Delete::for_own(me, me, Some(42), Some(91)).unwrap();
      assert_eq!(
         target.path(me, true).as_deref(),
         Some("/channels/42/messages/91")
      );
      assert!(target.path(me, false).is_none());
      assert!(target.path(Some(6), true).is_none());
      assert!(target.path(None, true).is_none());
      assert!(Delete::for_own(Some(6), me, Some(42), Some(91)).is_none());
      for missing in [None, Some(0)] {
         assert!(Delete::for_own(missing, missing, Some(42), Some(91)).is_none());
         assert!(Delete::for_own(me, me, missing, Some(91)).is_none());
         assert!(Delete::for_own(me, me, Some(42), missing).is_none());
      }
   }
}
