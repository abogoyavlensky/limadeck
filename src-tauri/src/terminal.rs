//! Open shell: run `limactl shell <name>` in the user's terminal.

use std::path::Path;

use limadeck_core::commands;
use limadeck_core::terminal::{self, Terminal};
use tauri::{AppHandle, Manager};

use crate::lima;
use crate::state::AppState;

/// The terminals installed on this Mac, in menu order. Terminal.app is
/// always there on macOS; elsewhere the list is empty.
pub fn installed() -> Vec<Terminal> {
    if !cfg!(target_os = "macos") {
        return Vec::new();
    }
    Terminal::ALL
        .into_iter()
        .filter(|t| *t == Terminal::Terminal || t.bundle_paths().iter().any(|p| Path::new(p).exists()))
        .collect()
}

pub fn open_shell(app: &AppHandle, name: &str) -> Result<(), String> {
    let st = app.state::<AppState>();
    let limactl = st.lima.read().unwrap().usable_path().map(String::from).ok_or("Lima is not available.")?;
    let line = commands::shell_command_line(&limactl, lima::custom_lima_home().as_deref(), name);
    let (program, args) = if cfg!(target_os = "macos") {
        let chosen = st.settings.lock().unwrap().terminal;
        let term = if installed().contains(&chosen) { chosen } else { Terminal::Terminal };
        terminal::macos_launch(term, &line)
    } else {
        terminal::linux_launch(&line)
    };
    std::process::Command::new(&program)
        .args(&args)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Could not open a terminal ({program}): {e}"))
}
