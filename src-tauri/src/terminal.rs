//! Open shell: LimaDeck's own terminal, or `limactl shell <name>` in the
//! user's terminal app.

use std::path::Path;

use limadeck_core::commands;
use limadeck_core::terminal::{self, Terminal};
use tauri::{AppHandle, Emitter, Manager};

use crate::lima;
use crate::state::AppState;

/// The Open shell choices on this machine, LimaDeck first.
pub fn installed() -> Vec<Terminal> {
    terminal::choices(cfg!(target_os = "macos"), |t| t.bundle_paths().iter().any(|p| Path::new(p).exists()))
}

/// Open shell: the built-in terminal (the page opens or focuses the
/// instance's session) or the chosen external terminal.
pub fn open_shell(app: &AppHandle, name: &str) -> Result<(), String> {
    let st = app.state::<AppState>();
    let chosen = terminal::effective(st.settings.lock().unwrap().terminal, &installed());
    if chosen == Terminal::Limadeck {
        crate::show_main(app, Some(name.to_string()));
        let _ = app.emit("open-terminal", name);
        return Ok(());
    }
    let limactl = st.lima.read().unwrap().usable_path().map(String::from).ok_or("Lima is not available.")?;
    let line = commands::shell_command_line(&limactl, lima::custom_lima_home().as_deref(), name);
    let (program, args) =
        if cfg!(target_os = "macos") { terminal::macos_launch(chosen, &line) } else { terminal::linux_launch(&line) };
    std::process::Command::new(&program)
        .args(&args)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Could not open a terminal ({program}): {e}"))
}
