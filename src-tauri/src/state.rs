//! The app's shared state and the snapshot the window and tray render from.

use std::collections::HashMap;
use std::sync::atomic::AtomicBool;
use std::sync::{Mutex, RwLock};

use limadeck_core::Instance;
use limadeck_core::commands::Action;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::mpsc::UnboundedSender;

use crate::lima::LimaInfo;
use crate::settings::Settings;

pub struct AppState {
    pub lima: RwLock<LimaInfo>,
    pub instances: RwLock<Vec<Instance>>,
    /// The action running on each busy instance (the per-instance lock).
    pub busy: Mutex<HashMap<String, Action>>,
    pub settings: Mutex<Settings>,
    /// Asks the refresher to re-run `limactl list` (debounced).
    pub refresh: UnboundedSender<()>,
    /// Kept alive for as long as the app runs.
    pub watcher: Mutex<Option<notify::RecommendedWatcher>>,
    /// Whether the menu bar icon is up; without it, closing the window quits.
    pub tray_ok: AtomicBool,
    /// An instance whose menu-started action failed: the next time the
    /// window is shown, it opens on that instance.
    pub pending_select: Mutex<Option<String>>,
    /// The error of the last `limactl list` that failed, shown in the UI.
    pub list_error: Mutex<Option<String>>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub lima: LimaInfo,
    pub instances: Vec<Instance>,
    pub busy: HashMap<String, Action>,
    pub list_error: Option<String>,
}

pub fn snapshot(app: &AppHandle) -> Snapshot {
    let st = app.state::<AppState>();
    Snapshot {
        lima: st.lima.read().unwrap().clone(),
        instances: st.instances.read().unwrap().clone(),
        busy: st.busy.lock().unwrap().clone(),
        list_error: st.list_error.lock().unwrap().clone(),
    }
}

/// Sends the current snapshot to the window and rebuilds the tray menu.
pub fn publish(app: &AppHandle) {
    let snap = snapshot(app);
    let _ = app.emit("snapshot", &snap);
    crate::tray::rebuild(app);
}

pub fn request_refresh(app: &AppHandle) {
    let _ = app.state::<AppState>().refresh.send(());
}
