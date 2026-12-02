//! The built-in terminal's sessions: how one ended, in words for the
//! "Session ended" line.

/// What is known when a session's `limactl shell` process is gone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Exit {
    /// The process's exit code, if it exited rather than being killed.
    pub code: Option<u32>,
    /// The user pressed End session (or the app is quitting).
    pub ended_by_user: bool,
    /// The instance is still Running and not being stopped.
    pub vm_running: bool,
}

pub fn exit_reason(name: &str, exit: Exit) -> String {
    if exit.ended_by_user {
        return "You ended the session.".into();
    }
    if !exit.vm_running {
        return format!("{name} stopped.");
    }
    match exit.code {
        Some(0) => "The shell exited.".into(),
        // ssh's own failure code: the connection dropped or never came up.
        Some(255) => format!("The connection to {name} closed."),
        Some(code) => format!("The shell exited with code {code}."),
        None => "The shell was ended.".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RUNNING: Exit = Exit { code: Some(0), ended_by_user: false, vm_running: true };

    #[test]
    fn reasons() {
        assert_eq!(exit_reason("fx", RUNNING), "The shell exited.");
        assert_eq!(exit_reason("fx", Exit { code: Some(1), ..RUNNING }), "The shell exited with code 1.");
        assert_eq!(exit_reason("fx", Exit { code: Some(255), ..RUNNING }), "The connection to fx closed.");
        assert_eq!(exit_reason("fx", Exit { code: None, ..RUNNING }), "The shell was ended.");
    }

    #[test]
    fn a_stopped_vm_or_the_user_explains_it_first() {
        assert_eq!(exit_reason("fx", Exit { code: Some(255), vm_running: false, ..RUNNING }), "fx stopped.");
        assert_eq!(
            exit_reason("fx", Exit { code: None, ended_by_user: true, vm_running: false }),
            "You ended the session."
        );
    }
}
