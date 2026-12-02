//! Live status without polling: watch Lima's directory and refresh when an
//! instance appears, disappears, starts or stops. The host agent writes
//! `ha.pid`/`ha.sock` on start, appends its JSON events to `ha.stdout.log`
//! while booting, and removes the pid file on stop.

use std::path::{Path, PathBuf};

use notify::{EventKind, RecursiveMode, Watcher};
use tauri::{AppHandle, Manager};

use crate::state::{AppState, request_refresh};

/// Files whose changes can change what `limactl list` reports.
const RELEVANT: &[&str] =
    &["ha.pid", "ha.sock", "ha.stdout.log", "lima.yaml", "lima-version", "protected", "ssh.config"];

fn relevant(home: &Path, path: &Path) -> bool {
    // An instance directory itself, created or removed.
    if path.parent() == Some(home) {
        return true;
    }
    path.file_name().and_then(|n| n.to_str()).is_some_and(|n| RELEVANT.contains(&n))
}

pub fn start(app: &AppHandle, home: PathBuf) -> Result<(), String> {
    // Lima creates this on first use; creating it early lets the watcher
    // see the first instance appear.
    std::fs::create_dir_all(&home).map_err(|e| format!("{}: {e}", home.display()))?;
    let handle = app.clone();
    let watch_home = home.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        let Ok(event) = res else { return };
        if matches!(event.kind, EventKind::Access(_)) {
            return;
        }
        if event.paths.iter().any(|p| relevant(&watch_home, p)) {
            request_refresh(&handle);
        }
    })
    .map_err(|e| e.to_string())?;
    watcher.watch(&home, RecursiveMode::Recursive).map_err(|e| e.to_string())?;
    *app.state::<AppState>().watcher.lock().unwrap() = Some(watcher);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_status_files() {
        let home = Path::new("/h/.lima");
        assert!(relevant(home, Path::new("/h/.lima/fx")));
        assert!(relevant(home, Path::new("/h/.lima/fx/ha.pid")));
        assert!(relevant(home, Path::new("/h/.lima/fx/lima.yaml")));
        assert!(!relevant(home, Path::new("/h/.lima/fx/diffdisk")));
        assert!(!relevant(home, Path::new("/h/.lima/fx/serial.log")));
        assert!(!relevant(home, Path::new("/h/.lima/_config/user")));
    }
}
