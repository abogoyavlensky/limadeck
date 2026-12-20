//! The `limactl` invocations the app runs, as argument lists, plus the
//! shell-quoted forms shown to the user ("Will run", output headers, the
//! command a terminal runs for Open shell).

use serde::{Deserialize, Serialize};

/// A long-running action on one instance. While one runs, the instance's
/// other actions are disabled (the per-instance lock).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Action {
    Create,
    Start,
    Stop,
    ForceStop,
    Restart,
    Edit,
    SaveAndRestart,
    /// Save a stopped VM's form or YAML, then start it.
    SaveAndStart,
    SaveYaml,
    Delete,
}

impl Action {
    /// What the instance is doing, for the list row and the menu: "Starting…".
    pub fn transient_label(self) -> &'static str {
        match self {
            Action::Create => "Creating…",
            Action::Start | Action::SaveAndStart => "Starting…",
            Action::Stop | Action::ForceStop => "Stopping…",
            Action::Restart | Action::SaveAndRestart => "Restarting…",
            Action::Edit | Action::SaveYaml => "Saving…",
            Action::Delete => "Deleting…",
        }
    }

    /// The verb for messages: "start", "stop", ...
    pub fn verb(self) -> &'static str {
        match self {
            Action::Create => "create",
            Action::Start | Action::SaveAndStart => "start",
            Action::Stop => "stop",
            Action::ForceStop => "force stop",
            Action::Restart | Action::SaveAndRestart => "restart",
            Action::Edit | Action::SaveYaml => "save",
            Action::Delete => "delete",
        }
    }
}

fn args(items: &[&str]) -> Vec<String> {
    items.iter().map(|s| s.to_string()).collect()
}

pub fn version() -> Vec<String> {
    args(&["--version"])
}

pub fn list() -> Vec<String> {
    args(&["list", "--json"])
}

pub fn templates() -> Vec<String> {
    args(&["create", "--list-templates"])
}

pub fn start(name: &str) -> Vec<String> {
    args(&["start", name, "--tty=false", "--progress"])
}

pub fn stop(name: &str, force: bool) -> Vec<String> {
    let mut a = args(&["stop", name, "--tty=false"]);
    if force {
        a.push("--force".into());
    }
    a
}

pub fn restart(name: &str) -> Vec<String> {
    args(&["restart", name, "--tty=false"])
}

pub fn delete(name: &str, force: bool) -> Vec<String> {
    let mut a = args(&["delete", name, "--tty=false"]);
    if force {
        a.push("--force".into());
    }
    a
}

/// `limactl create --name NAME [--set EXPR] TEMPLATE`. `template` is
/// `template:NAME` or a path to a YAML file.
pub fn create(name: &str, template: &str, set: Option<&str>) -> Vec<String> {
    let mut a = args(&["create", "--tty=false", "--name", name]);
    if let Some(expr) = set {
        a.push("--set".into());
        a.push(expr.into());
    }
    a.push(template.into());
    a
}

/// Prints, as one line of JSON, the form's fields as Lima resolves them for a
/// YAML file: its `base` templates merged in, Lima's defaults filled in and
/// `~` expanded. [`crate::edit::Fields::from_resolved`] reads it.
pub fn resolve(file: &str) -> Vec<String> {
    const FIELDS: &str = r#"{"cpus": .cpus, "memory": .memory, "disk": .disk, "mounts": [.mounts[] | {"location": .location, "writable": .writable}]} | @json"#;
    args(&["template", "yq", file, FIELDS])
}

pub fn edit(name: &str, set: &str) -> Vec<String> {
    args(&["edit", name, "--tty=false", "--set", set])
}

pub fn validate(path: &str) -> Vec<String> {
    args(&["validate", path])
}

pub fn shell(name: &str) -> Vec<String> {
    args(&["shell", name])
}

/// Quotes `s` for a POSIX shell, leaving plain words alone.
pub fn shell_quote(s: &str) -> String {
    if !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_./:=@%+,".contains(c)) {
        s.to_string()
    } else {
        format!("'{}'", s.replace('\'', r"'\''"))
    }
}

/// `limactl edit default --set '.cpus = 6'`, as the user would type it.
pub fn display(args: &[String]) -> String {
    std::iter::once("limactl".to_string()).chain(args.iter().map(|a| shell_quote(a))).collect::<Vec<_>>().join(" ")
}

/// The command line a terminal runs for Open shell: the absolute `limactl`
/// path (a terminal's PATH may not have Homebrew in it) and `LIMA_HOME`
/// when the app runs with a non-default one.
pub fn shell_command_line(limactl: &str, lima_home: Option<&str>, name: &str) -> String {
    let mut parts = Vec::new();
    if let Some(home) = lima_home {
        parts.push(format!("LIMA_HOME={}", shell_quote(home)));
    }
    parts.push(shell_quote(limactl));
    parts.extend(shell(name).iter().map(|a| shell_quote(a)));
    parts.join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_lifecycle_args() {
        assert_eq!(start("fx"), ["start", "fx", "--tty=false", "--progress"]);
        assert_eq!(stop("fx", false), ["stop", "fx", "--tty=false"]);
        assert_eq!(stop("fx", true), ["stop", "fx", "--tty=false", "--force"]);
        assert_eq!(restart("fx"), ["restart", "fx", "--tty=false"]);
        assert_eq!(delete("fx", true), ["delete", "fx", "--tty=false", "--force"]);
    }

    #[test]
    fn builds_create_args() {
        assert_eq!(
            create("a", "template:alpine", Some(".cpus = 2")),
            ["create", "--tty=false", "--name", "a", "--set", ".cpus = 2", "template:alpine"]
        );
        assert_eq!(create("a", "/x/y.yaml", None), ["create", "--tty=false", "--name", "a", "/x/y.yaml"]);
    }

    #[test]
    fn quotes_for_display() {
        assert_eq!(shell_quote("fx"), "fx");
        assert_eq!(shell_quote(".cpus = 6"), "'.cpus = 6'");
        assert_eq!(shell_quote("it's"), r"'it'\''s'");
        assert_eq!(shell_quote(""), "''");
        assert_eq!(
            display(&edit("default", r#".cpus = 6 | .memory = "8GiB""#)),
            r#"limactl edit default --tty=false --set '.cpus = 6 | .memory = "8GiB"'"#
        );
    }

    #[test]
    fn shell_command_uses_absolute_path_and_lima_home() {
        assert_eq!(
            shell_command_line("/opt/homebrew/bin/limactl", None, "default"),
            "/opt/homebrew/bin/limactl shell default"
        );
        assert_eq!(
            shell_command_line("/usr/local/bin/limactl", Some("/tmp/my lima"), "fx"),
            "LIMA_HOME='/tmp/my lima' /usr/local/bin/limactl shell fx"
        );
    }

    #[test]
    fn labels() {
        assert_eq!(Action::Start.transient_label(), "Starting…");
        assert_eq!(Action::SaveAndRestart.transient_label(), "Restarting…");
        assert_eq!(Action::SaveAndStart.transient_label(), "Starting…");
        assert_eq!(Action::SaveAndStart.verb(), "start");
        assert_eq!(Action::ForceStop.verb(), "force stop");
    }
}

/// The line to show for one line of `limactl` output: Lima's logfmt
/// (`time=... level=info msg="..."`) becomes `INFO[0011] msg`, the way
/// limactl prints it on a terminal, with seconds since the action began.
/// Returns `(level, text)`; other lines come back as they are.
pub fn output_line(raw: &str, elapsed_secs: u64) -> (String, String) {
    let fields = crate::instance::logfmt(raw);
    match (fields.get("level"), fields.get("msg")) {
        (Some(level), Some(msg)) if fields.contains_key("time") => {
            let tag: String = level.chars().take(4).collect::<String>().to_uppercase();
            let mut text = format!("{tag}[{elapsed_secs:04}] {msg}");
            if let Some(errors) = fields.get("errors") {
                text.push_str(&format!(" errors={errors}"));
            }
            (level.clone(), text)
        }
        _ => (String::new(), raw.to_string()),
    }
}

/// Why a `limactl` run failed, from its output: the last fatal or error
/// message, else the last non-empty line.
pub fn failure_message(lines: &[String]) -> Option<String> {
    let mut last_error = None;
    let mut last_line = None;
    for line in lines {
        if line.trim().is_empty() {
            continue;
        }
        last_line = Some(line.trim().to_string());
        let fields = crate::instance::logfmt(line);
        if matches!(fields.get("level").map(String::as_str), Some("fatal" | "error"))
            && let Some(msg) = fields.get("msg")
        {
            last_error = Some(msg.clone());
        }
    }
    last_error.or(last_line)
}

#[cfg(test)]
mod output_tests {
    use super::*;

    #[test]
    fn formats_lima_log_lines() {
        let (level, text) = output_line(
            r#"time="2026-12-02T09:15:57Z" level=info msg="[hostagent] hostagent socket created at /x/ha.sock""#,
            11,
        );
        assert_eq!(level, "info");
        assert_eq!(text, "INFO[0011] [hostagent] hostagent socket created at /x/ha.sock");
        let (level, text) = output_line(r#"time="t" level=warning msg="careful""#, 0);
        assert_eq!((level.as_str(), text.as_str()), ("warning", "WARN[0000] careful"));
        assert_eq!(output_line("plain text", 3), (String::new(), "plain text".into()));
    }

    #[test]
    fn finds_the_failure() {
        let lines: Vec<String> = include_str!("../tests/fixtures/start-failed.txt").lines().map(String::from).collect();
        let msg = failure_message(&lines).unwrap();
        assert!(msg.starts_with("exiting, status="), "{msg}");
        let lines = vec!["something".to_string(), "".to_string()];
        assert_eq!(failure_message(&lines).unwrap(), "something");
        assert_eq!(failure_message(&[]), None);
    }
}
