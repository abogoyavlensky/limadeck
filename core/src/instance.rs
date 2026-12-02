//! Instances as `limactl list --json` reports them, reduced to what the app
//! shows.
//!
//! What real Lima (2.3) prints, captured in `tests/fixtures/`:
//! - one JSON object per line, not an array;
//! - an instance whose `lima.yaml` does not load has `"status": ""` and
//!   `"errors": [{}]` or `[]`: Go errors marshal to empty objects. The error
//!   text only appears on stderr, as a logfmt warning
//!   `msg="instance `bad` has errors" errors="[...]"` (the JSON log format
//!   loses it too), so [`list_errors`] reads it from there;
//! - `config` is the fully resolved config: mounts have absolute
//!   `location`s and port forwards have their defaults filled in.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::sizes;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Status {
    Running,
    Stopped,
    Broken,
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Mount {
    pub location: String,
    pub mount_point: Option<String>,
    pub writable: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortForward {
    /// "guest :8080" or "guest :8000-8010", or a socket path.
    pub guest: String,
    /// "127.0.0.1:8080", or "ignored".
    pub host: String,
}

/// One instance, as the UI and the tray menu see it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Instance {
    pub name: String,
    pub status: Status,
    pub dir: String,
    pub vm_type: String,
    pub arch: String,
    pub cpus: u32,
    pub memory: u64,
    pub disk: u64,
    pub memory_label: String,
    pub disk_label: String,
    /// "127.0.0.1:60022" while running, empty otherwise.
    pub ssh: String,
    /// The guest image's file name, e.g. `alpine-3.24.4-x86_64-cloudinit-r0.qcow2`.
    pub image: String,
    pub mounts: Vec<Mount>,
    pub port_forwards: Vec<PortForward>,
    pub protected: bool,
    pub lima_version: String,
    /// Why Lima cannot load this instance (Broken only).
    pub errors: Vec<String>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct RawInstance {
    name: String,
    status: String,
    dir: String,
    vm_type: String,
    arch: String,
    cpus: u32,
    memory: u64,
    disk: u64,
    ssh_local_port: u32,
    ssh_address: String,
    errors: Vec<serde_json::Value>,
    config: Option<RawConfig>,
    protected: bool,
    lima_version: String,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct RawConfig {
    arch: String,
    images: Vec<RawImage>,
    mounts: Vec<RawMount>,
    port_forwards: Vec<RawPortForward>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct RawImage {
    location: String,
    arch: String,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct RawMount {
    location: String,
    mount_point: Option<String>,
    writable: bool,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct RawPortForward {
    guest_port: u32,
    guest_port_range: Vec<u32>,
    guest_socket: String,
    host_ip: String,
    host_port: u32,
    host_port_range: Vec<u32>,
    host_socket: String,
    ignore: bool,
}

fn range_label(single: u32, range: &[u32]) -> String {
    match range {
        [a, b] if a != b => format!("{a}-{b}"),
        [a, _] => a.to_string(),
        _ => single.to_string(),
    }
}

impl RawPortForward {
    fn into_port_forward(self) -> PortForward {
        let guest = if !self.guest_socket.is_empty() {
            format!("guest {}", self.guest_socket)
        } else {
            format!("guest :{}", range_label(self.guest_port, &self.guest_port_range))
        };
        let host = if self.ignore {
            "ignored".to_string()
        } else if !self.host_socket.is_empty() {
            self.host_socket
        } else {
            let ip = if self.host_ip.is_empty() { "127.0.0.1" } else { &self.host_ip };
            format!("{ip}:{}", range_label(self.host_port, &self.host_port_range))
        };
        PortForward { guest, host }
    }
}

fn error_text(v: &serde_json::Value) -> Option<String> {
    match v {
        serde_json::Value::String(s) if !s.is_empty() => Some(s.clone()),
        serde_json::Value::Object(o) if o.is_empty() => None,
        serde_json::Value::Null => None,
        other => Some(other.to_string()),
    }
}

impl RawInstance {
    fn into_instance(self, stderr_errors: Option<&Vec<String>>) -> Instance {
        let mut errors: Vec<String> = self.errors.iter().filter_map(error_text).collect();
        let had_errors = !self.errors.is_empty();
        if let Some(extra) = stderr_errors {
            for e in extra {
                if !errors.contains(e) {
                    errors.push(e.clone());
                }
            }
        }
        let status = match self.status.as_str() {
            _ if had_errors || !errors.is_empty() => Status::Broken,
            "Running" => Status::Running,
            "Stopped" => Status::Stopped,
            "Broken" | "" => Status::Broken,
            _ => Status::Unknown,
        };
        if status == Status::Broken && errors.is_empty() {
            errors.push("Lima could not load this instance.".into());
        }
        let config = self.config.unwrap_or_default();
        let arch = if self.arch.is_empty() { config.arch.clone() } else { self.arch };
        let image = config
            .images
            .iter()
            .find(|i| i.arch == arch)
            .or(config.images.first())
            .map(|i| i.location.rsplit('/').next().unwrap_or(&i.location).to_string())
            .unwrap_or_default();
        let ssh = if status == Status::Running && self.ssh_local_port > 0 {
            let addr = if self.ssh_address.is_empty() { "127.0.0.1" } else { &self.ssh_address };
            format!("{addr}:{}", self.ssh_local_port)
        } else {
            String::new()
        };
        Instance {
            name: self.name,
            status,
            dir: self.dir,
            vm_type: self.vm_type,
            arch,
            cpus: self.cpus,
            memory: self.memory,
            disk: self.disk,
            memory_label: sizes::format_bytes(self.memory),
            disk_label: sizes::format_bytes(self.disk),
            ssh,
            image,
            mounts: config
                .mounts
                .into_iter()
                .map(|m| Mount { location: m.location, mount_point: m.mount_point, writable: m.writable })
                .collect(),
            port_forwards: config
                .port_forwards
                .into_iter()
                // Lima's default rules that ignore ports are noise in the UI.
                .filter(|p| !p.ignore)
                .map(RawPortForward::into_port_forward)
                .collect(),
            protected: self.protected,
            lima_version: self.lima_version.trim_start_matches('v').to_string(),
            errors,
        }
    }
}

#[derive(Debug, PartialEq)]
pub struct ParseError(pub String);

impl std::fmt::Display for ParseError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for ParseError {}

/// Parses `limactl list --json` stdout (one object per line, or an array),
/// using the warnings on its stderr for the error text of broken instances.
/// The result is sorted by name.
pub fn parse_list(stdout: &str, stderr: &str) -> Result<Vec<Instance>, ParseError> {
    let errors = list_errors(stderr);
    let trimmed = stdout.trim();
    let raws: Vec<RawInstance> = if trimmed.starts_with('[') {
        serde_json::from_str(trimmed).map_err(|e| ParseError(format!("limactl list: {e}")))?
    } else {
        trimmed
            .lines()
            .filter(|l| !l.trim().is_empty())
            .map(|l| serde_json::from_str(l).map_err(|e| ParseError(format!("limactl list: {e}"))))
            .collect::<Result<_, _>>()?
    };
    let mut list: Vec<Instance> = raws
        .into_iter()
        .map(|r| {
            let e = errors.get(&r.name);
            r.into_instance(e)
        })
        .collect();
    list.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(list)
}

/// The per-instance errors in `limactl list` stderr, from lines like
/// `level=warning msg="instance `bad` has errors" errors="[first\nsecond]"`.
pub fn list_errors(stderr: &str) -> HashMap<String, Vec<String>> {
    let mut out = HashMap::new();
    for line in stderr.lines() {
        let fields = logfmt(line);
        let Some(msg) = fields.get("msg") else { continue };
        let Some(name) = msg.strip_prefix("instance `").and_then(|r| r.strip_suffix("` has errors")) else {
            continue;
        };
        let raw = fields.get("errors").cloned().unwrap_or_default();
        let inner = raw.strip_prefix('[').and_then(|r| r.strip_suffix(']')).unwrap_or(&raw);
        let text = inner.trim_end().to_string();
        if !text.is_empty() {
            out.entry(name.to_string()).or_insert_with(Vec::new).push(text);
        }
    }
    out
}

/// A minimal logfmt reader: `key=value key="quoted \"value\"\n"`.
pub fn logfmt(line: &str) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let mut chars = line.chars().peekable();
    loop {
        while chars.peek() == Some(&' ') {
            chars.next();
        }
        let mut key = String::new();
        while let Some(&c) = chars.peek() {
            if c == '=' || c == ' ' {
                break;
            }
            key.push(c);
            chars.next();
        }
        if key.is_empty() {
            break;
        }
        if chars.peek() != Some(&'=') {
            out.insert(key, String::new());
            continue;
        }
        chars.next();
        let mut value = String::new();
        if chars.peek() == Some(&'"') {
            chars.next();
            while let Some(c) = chars.next() {
                match c {
                    '\\' => match chars.next() {
                        Some('n') => value.push('\n'),
                        Some('t') => value.push('\t'),
                        Some(other) => value.push(other),
                        None => break,
                    },
                    '"' => break,
                    c => value.push(c),
                }
            }
        } else {
            while let Some(&c) = chars.peek() {
                if c == ' ' {
                    break;
                }
                value.push(c);
                chars.next();
            }
        }
        out.insert(key, value);
    }
    out
}

/// The message of each line of a host agent log (`ha.stderr.log` is JSON
/// lines: `{"level":"info","msg":"...","time":"..."}`), as
/// `(level, message)`. Lines that are not JSON come back as they are.
pub fn host_agent_log(text: &str) -> Vec<(String, String)> {
    #[derive(Deserialize)]
    struct Line {
        #[serde(default)]
        level: String,
        #[serde(default)]
        msg: String,
    }
    text.lines()
        .filter(|l| !l.trim().is_empty())
        .map(|l| match serde_json::from_str::<Line>(l) {
            Ok(line) => (line.level, line.msg),
            Err(_) => (String::new(), l.to_string()),
        })
        .collect()
}

/// The last `n` lines of a log worth showing: debug lines are dropped.
pub fn log_tail(text: &str, n: usize) -> Vec<(String, String)> {
    let lines: Vec<_> =
        host_agent_log(text).into_iter().filter(|(level, _)| level != "debug" && level != "trace").collect();
    let skip = lines.len().saturating_sub(n);
    lines.into_iter().skip(skip).collect()
}
