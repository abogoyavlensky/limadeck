//! Finding and running `limactl`. Every change to an instance goes through
//! it; the app reads Lima's directory only to watch it and to read logs.

use std::path::{Path, PathBuf};
use std::process::Stdio;

use limadeck_core::edit::Fields;
use limadeck_core::{Instance, commands, instance, version};
use serde::Serialize;
use tokio::process::Command;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LimaState {
    /// Not checked yet (first paint).
    Checking,
    Ok,
    Missing,
    TooOld,
    /// Found, but `limactl --version` failed or printed nonsense.
    Unusable,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LimaInfo {
    pub state: LimaState,
    pub path: Option<String>,
    pub version: Option<String>,
    pub min_version: String,
    pub lima_home: String,
    pub detail: Option<String>,
}

impl LimaInfo {
    pub fn checking() -> LimaInfo {
        LimaInfo {
            state: LimaState::Checking,
            path: None,
            version: None,
            min_version: version::MIN_LIMA.to_string(),
            lima_home: lima_home().display().to_string(),
            detail: None,
        }
    }

    pub fn usable_path(&self) -> Option<&str> {
        (self.state == LimaState::Ok).then_some(self.path.as_deref()).flatten()
    }
}

fn home() -> PathBuf {
    std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/"))
}

/// Lima's data directory: `$LIMA_HOME`, else `~/.lima`.
pub fn lima_home() -> PathBuf {
    match std::env::var_os("LIMA_HOME") {
        Some(h) if !h.is_empty() => PathBuf::from(h),
        _ => home().join(".lima"),
    }
}

/// `$LIMA_HOME` when the app was started with one (passed on to terminals).
pub fn custom_lima_home() -> Option<String> {
    std::env::var("LIMA_HOME").ok().filter(|h| !h.is_empty())
}

/// Directories searched for `limactl`, after `$PATH`. Apps started from
/// Finder get a minimal PATH without Homebrew in it.
fn extra_dirs() -> Vec<PathBuf> {
    let h = home();
    vec![
        PathBuf::from("/opt/homebrew/bin"),
        PathBuf::from("/usr/local/bin"),
        PathBuf::from("/opt/local/bin"),
        h.join(".local/bin"),
        h.join(".nix-profile/bin"),
        PathBuf::from("/run/current-system/sw/bin"),
    ]
}

fn is_executable(p: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        p.metadata().map(|m| m.is_file() && m.permissions().mode() & 0o111 != 0).unwrap_or(false)
    }
    #[cfg(not(unix))]
    {
        p.is_file()
    }
}

/// `$LIMACTL` if set, else the first `limactl` on PATH or in the usual
/// install locations.
pub fn find_limactl() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("LIMACTL").filter(|p| !p.is_empty()) {
        let p = PathBuf::from(p);
        return is_executable(&p).then_some(p);
    }
    let path_dirs = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect::<Vec<_>>()).unwrap_or_default();
    path_dirs.into_iter().chain(extra_dirs()).map(|d| d.join("limactl")).find(|p| is_executable(p))
}

/// The PATH `limactl` runs with: its own directory and the usual install
/// locations first, so it finds `qemu-img`, `ssh` and friends from a GUI
/// launch too.
pub fn child_path(limactl: &Path) -> std::ffi::OsString {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(parent) = limactl.parent() {
        dirs.push(parent.to_path_buf());
    }
    if let Some(p) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&p));
    }
    dirs.extend(extra_dirs());
    dirs.extend(["/usr/bin", "/bin", "/usr/sbin", "/sbin"].map(PathBuf::from));
    let mut seen = std::collections::HashSet::new();
    dirs.retain(|d| seen.insert(d.clone()));
    std::env::join_paths(dirs).unwrap_or_default()
}

pub fn command(limactl: &str, args: &[String]) -> Command {
    let mut cmd = Command::new(limactl);
    cmd.args(args)
        .env("PATH", child_path(Path::new(limactl)))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    cmd
}

pub struct Output {
    pub ok: bool,
    pub stdout: String,
    pub stderr: String,
}

pub async fn run(limactl: &str, args: &[String]) -> Result<Output, String> {
    let out = command(limactl, args).output().await.map_err(|e| format!("could not run {limactl}: {e}"))?;
    Ok(Output {
        ok: out.status.success(),
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
    })
}

pub async fn detect() -> LimaInfo {
    let mut info = LimaInfo::checking();
    let Some(path) = find_limactl() else {
        info.state = LimaState::Missing;
        return info;
    };
    let path_str = path.display().to_string();
    info.path = Some(path_str.clone());
    match run(&path_str, &commands::version()).await {
        Ok(out) if out.ok => match version::parse(&out.stdout) {
            Some(v) => {
                info.version = Some(v.to_string());
                info.state = if version::supported(v) { LimaState::Ok } else { LimaState::TooOld };
            }
            None => {
                info.state = LimaState::Unusable;
                info.detail = Some(format!("Unexpected version output: {}", out.stdout.trim()));
            }
        },
        Ok(out) => {
            info.state = LimaState::Unusable;
            info.detail = Some(out.stderr.trim().to_string());
        }
        Err(e) => {
            info.state = LimaState::Unusable;
            info.detail = Some(e);
        }
    }
    info
}

pub async fn list(limactl: &str) -> Result<Vec<Instance>, String> {
    let out = run(limactl, &commands::list()).await?;
    if !out.ok {
        let lines: Vec<String> = out.stderr.lines().map(String::from).collect();
        return Err(commands::failure_message(&lines).unwrap_or_else(|| "limactl list failed".into()));
    }
    instance::parse_list(&out.stdout, &out.stderr).map_err(|e| e.to_string())
}

/// What a YAML file asks for, or Lima's message when it can't load the file.
pub async fn file_fields(limactl: &str, file: &str) -> Result<Fields, String> {
    let out = run(limactl, &commands::resolve(file)).await?;
    if !out.ok {
        let lines: Vec<String> = out.stderr.lines().map(String::from).collect();
        return Err(commands::failure_message(&lines).unwrap_or_else(|| "limactl could not read the file.".into()));
    }
    Fields::from_resolved(&out.stdout)
}

pub async fn templates(limactl: &str) -> Result<Vec<String>, String> {
    let out = run(limactl, &commands::templates()).await?;
    if !out.ok {
        return Err(out.stderr.trim().to_string());
    }
    Ok(out.stdout.lines().map(str::trim).filter(|l| !l.is_empty()).map(String::from).collect())
}
