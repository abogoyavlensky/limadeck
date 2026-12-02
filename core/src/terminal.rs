//! Open shell: where it opens and the command that opens an external
//! terminal running `limactl shell`. LimaDeck's own terminal is the default;
//! the macOS terminals (or, on Linux, the system terminal) stay as choices.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Terminal {
    /// The built-in terminal: a PTY in the backend, drawn in the window.
    #[default]
    Limadeck,
    Terminal,
    Iterm,
    Ghostty,
    /// Linux only: `x-terminal-emulator`.
    System,
}

impl Terminal {
    /// The external macOS terminals, in menu order.
    pub const ALL: [Terminal; 3] = [Terminal::Terminal, Terminal::Iterm, Terminal::Ghostty];

    pub fn label(self) -> &'static str {
        match self {
            Terminal::Limadeck => "LimaDeck",
            Terminal::Terminal => "Terminal",
            Terminal::Iterm => "iTerm",
            Terminal::Ghostty => "Ghostty",
            Terminal::System => "System terminal",
        }
    }

    /// Where the app bundle lives when it is installed (any one is enough).
    pub fn bundle_paths(self) -> &'static [&'static str] {
        match self {
            Terminal::Terminal => {
                &["/System/Applications/Utilities/Terminal.app", "/Applications/Utilities/Terminal.app"]
            }
            Terminal::Iterm => &["/Applications/iTerm.app"],
            Terminal::Ghostty => &["/Applications/Ghostty.app"],
            Terminal::Limadeck | Terminal::System => &[],
        }
    }
}

/// The choices Settings offers, in order: LimaDeck first, then the macOS
/// terminals that are installed (Terminal always is), or on Linux the system
/// terminal.
pub fn choices(macos: bool, installed: impl Fn(Terminal) -> bool) -> Vec<Terminal> {
    let mut out = vec![Terminal::Limadeck];
    if macos {
        out.extend(Terminal::ALL.into_iter().filter(|t| *t == Terminal::Terminal || installed(*t)));
    } else {
        out.push(Terminal::System);
    }
    out
}

/// What Open shell uses: the saved choice if it is still offered, otherwise
/// the first external terminal (an uninstalled iTerm falls back to Terminal,
/// a macOS choice on Linux to the system terminal).
pub fn effective(chosen: Terminal, choices: &[Terminal]) -> Terminal {
    if choices.contains(&chosen) {
        return chosen;
    }
    choices.iter().copied().find(|t| *t != Terminal::Limadeck).unwrap_or(Terminal::Limadeck)
}

/// Escapes text for an AppleScript string literal.
pub fn applescript_string(s: &str) -> String {
    format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""))
}

/// The program and arguments that open `terminal` running `command_line`
/// (already shell-quoted) on macOS. The non-macOS choices mean Terminal here.
pub fn macos_launch(terminal: Terminal, command_line: &str) -> (String, Vec<String>) {
    let cmd = applescript_string(command_line);
    match terminal {
        Terminal::Terminal | Terminal::Limadeck | Terminal::System => (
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
    ("x-terminal-emulator".into(), vec!["-e".into(), "sh".into(), "-c".into(), command_line.into()])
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
        assert!(
            args.iter()
                .any(|a| a == r#"tell current session of newWindow to write text "LIMA_HOME='/x y' limactl shell fx""#)
        );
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
        assert_eq!(serde_json::to_string(&Terminal::Limadeck).unwrap(), "\"limadeck\"");
        assert_eq!(Terminal::ALL.map(|t| t.label()), ["Terminal", "iTerm", "Ghostty"]);
        assert_eq!(Terminal::default(), Terminal::Limadeck);
    }

    #[test]
    fn limadeck_comes_first_then_installed_terminals() {
        let only_ghostty = |t: Terminal| t == Terminal::Ghostty;
        assert_eq!(choices(true, only_ghostty), [Terminal::Limadeck, Terminal::Terminal, Terminal::Ghostty]);
        assert_eq!(choices(false, only_ghostty), [Terminal::Limadeck, Terminal::System]);
    }

    #[test]
    fn a_choice_no_longer_offered_falls_back_to_an_external_terminal() {
        let mac = choices(true, |_| false);
        assert_eq!(effective(Terminal::Limadeck, &mac), Terminal::Limadeck);
        assert_eq!(effective(Terminal::Terminal, &mac), Terminal::Terminal);
        assert_eq!(effective(Terminal::Iterm, &mac), Terminal::Terminal, "iTerm was uninstalled");
        let linux = choices(false, |_| true);
        assert_eq!(effective(Terminal::Terminal, &linux), Terminal::System);
        assert_eq!(effective(Terminal::Limadeck, &linux), Terminal::Limadeck);
    }
}
