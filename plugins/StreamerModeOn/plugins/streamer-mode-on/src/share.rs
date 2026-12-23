/// Track only the account in front. A plugin enabled mid-call may not
/// have received READY yet, so use the account id alone until then.
#[derive(Default)]
pub struct Share {
    pub user: Option<u64>,
    session: Option<String>,
    pub live: bool,
}

impl Share {
    pub fn reset(&mut self, user: Option<u64>, session: Option<String>) {
        *self = Self {
            user,
            session,
            live: false,
        };
    }

    pub fn update(
        &mut self,
        user: Option<u64>,
        session: Option<String>,
        connected: bool,
        stream: bool,
    ) -> bool {
        if self.user.is_none() || self.user != user {
            return false;
        }
        let active = connected && stream && (self.session.is_none() || self.session == session);
        let changed = active != self.live;
        self.live = active;
        changed
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transitions_are_idempotent() {
        let mut s = Share::default();
        s.reset(Some(42), Some("here".into()));
        let local = || Some("here".into());
        assert!(!s.update(Some(1), local(), true, true));
        assert!(!s.update(Some(42), local(), true, false));
        assert!(s.update(Some(42), local(), true, true));
        assert!(!s.update(Some(42), local(), true, true));
        assert!(!s.update(Some(1), None, false, false));
        assert!(s.live);
        assert!(s.update(Some(42), local(), true, false));
        assert!(!s.live);
        assert!(s.update(Some(42), local(), true, true));
        assert!(s.update(Some(42), local(), false, true));
        assert!(!s.live);
    }

    #[test]
    fn ignores_unknown_users_and_handles_device_handoffs() {
        let mut s = Share::default();
        assert!(!s.update(None, None, true, true));
        s.reset(Some(42), Some("here".into()));
        assert!(!s.update(Some(42), Some("elsewhere".into()), true, true));
        assert!(s.update(Some(42), Some("here".into()), true, true));
        assert!(s.update(Some(42), Some("elsewhere".into()), true, true));
        assert!(!s.live);
    }

    #[test]
    fn late_enable_and_switch() {
        let mut s = Share::default();
        s.reset(Some(42), None);
        assert!(s.update(Some(42), Some("here".into()), true, true));
        s.reset(Some(1), None);
        assert!(!s.live);
        assert!(!s.update(Some(42), None, true, true));
    }
}
