//! Open shell: which terminals exist and the command that opens one running
//! `limactl shell`. Only macOS terminals are offered in v1; on Linux (dev
//! and CI) a generic fallback keeps the action working.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Terminal {
    Terminal,
    Iterm,
    Ghostty,
}

impl Terminal {
    pub const ALL: [Terminal; 3] = [Terminal::Terminal, Terminal::Iterm, Terminal::Ghostty];

    pub fn label(self) -> &'static str {
        match self {
            Terminal::Terminal => "Terminal",
            Terminal::Iterm => "iTerm",
            Terminal::Ghostty => "Ghostty",
        }
    }

    /// Where the app bundle lives when it is installed (any one is enough).
    pub fn bundle_paths(self) -> &'static [&'static str] {
        match self {
            Terminal::Terminal => &[
                "/System/Applications/Utilities/Terminal.app",
                "/Applications/Utilities/Terminal.app",
            ],
            Terminal::Iterm => &["/Applications/iTerm.app"],
            Terminal::Ghostty => &["/Applications/Ghostty.app"],
        }
    }
}

/// Escapes text for an AppleScript string literal.
pub fn applescript_string(s: &str) -> String {
    format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""))
}

/// The program and arguments that open `terminal` running `command_line`
/// (already shell-quoted) on macOS.
pub fn macos_launch(terminal: Terminal, command_line: &str) -> (String, Vec<String>) {
    let cmd = applescript_string(command_line);
    match terminal {
        Terminal::Terminal => (
            "osascript".into(),
            vec![
                "-e".into(),
                format!("tell application \"Terminal\" to do script {cmd}"),
                "-e".into(),
                "tell application \"Terminal\" to activate".into(),
            ],
        ),
        Terminal::Iterm => (
            "osascript".into(),
            vec![
                "-e".into(),
                "tell application \"iTerm\"".into(),
                "-e".into(),
                "activate".into(),
                "-e".into(),
                "set newWindow to (create window with default profile)".into(),
                "-e".into(),
                format!("tell current session of newWindow to write text {cmd}"),
                "-e".into(),
                "end tell".into(),
            ],
        ),
        // Ghostty takes the command after -e; a login shell runs it so the
        // user's environment is there when the shell exits back.
        Terminal::Ghostty => (
            "open".into(),
            vec![
                "-na".into(),
                "Ghostty".into(),
                "--args".into(),
                "-e".into(),
                "/bin/zsh".into(),
                "-lc".into(),
                command_line.into(),
            ],
        ),
    }
}

/// Linux fallback (dev and CI only): the Debian alternatives terminal.
pub fn linux_launch(command_line: &str) -> (String, Vec<String>) {
    (
        "x-terminal-emulator".into(),
        vec!["-e".into(), "sh".into(), "-c".into(), command_line.into()],
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escapes_applescript() {
        assert_eq!(applescript_string(r#"a "b" \c"#), r#""a \"b\" \\c""#);
    }

    #[test]
    fn terminal_app() {
        let (prog, args) = macos_launch(Terminal::Terminal, "/opt/homebrew/bin/limactl shell default");
        assert_eq!(prog, "osascript");
        assert_eq!(args[1], r#"tell application "Terminal" to do script "/opt/homebrew/bin/limactl shell default""#);
        assert_eq!(args[3], r#"tell application "Terminal" to activate"#);
    }

    #[test]
    fn iterm_writes_the_command_into_a_new_window() {
        let (prog, args) = macos_launch(Terminal::Iterm, "LIMA_HOME='/x y' limactl shell fx");
        assert_eq!(prog, "osascript");
        assert!(args.iter().any(|a| a == r#"tell current session of newWindow to write text "LIMA_HOME='/x y' limactl shell fx""#));
        assert_eq!(args.iter().filter(|a| *a == "-e").count(), 5);
    }

    #[test]
    fn ghostty_runs_through_a_login_shell() {
        let (prog, args) = macos_launch(Terminal::Ghostty, "limactl shell fx");
        assert_eq!(prog, "open");
        assert_eq!(args, ["-na", "Ghostty", "--args", "-e", "/bin/zsh", "-lc", "limactl shell fx"]);
    }

    #[test]
    fn serde_names() {
        assert_eq!(serde_json::to_string(&Terminal::Iterm).unwrap(), "\"iterm\"");
        assert_eq!(Terminal::ALL.map(|t| t.label()), ["Terminal", "iTerm", "Ghostty"]);
    }
}
