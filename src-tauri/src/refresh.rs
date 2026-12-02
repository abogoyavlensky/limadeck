//! Keeps the instance list current: the watcher (and every action) asks
//! for a refresh, and this task runs `limactl list` once per burst of
//! requests and publishes the result if anything changed.

use std::time::Duration;

use tauri::{AppHandle, Manager};
use tokio::sync::mpsc::{UnboundedReceiver, unbounded_channel};

use crate::lima;
use crate::state::{self, AppState};

/// How long to wait for a burst of file events to settle.
const DEBOUNCE: Duration = Duration::from_millis(250);

pub fn channel() -> (tokio::sync::mpsc::UnboundedSender<()>, UnboundedReceiver<()>) {
    unbounded_channel()
}

pub fn spawn(app: AppHandle, mut rx: UnboundedReceiver<()>) {
    tauri::async_runtime::spawn(async move {
        while rx.recv().await.is_some() {
            tokio::time::sleep(DEBOUNCE).await;
            while rx.try_recv().is_ok() {}
            refresh_now(&app).await;
        }
    });
}

/// Runs `limactl list` and publishes the result if it differs.
pub async fn refresh_now(app: &AppHandle) {
    let st = app.state::<AppState>();
    let path = st.lima.read().unwrap().usable_path().map(String::from);
    let Some(path) = path else {
        let changed = {
            let mut list = st.instances.write().unwrap();
            let changed = !list.is_empty();
            list.clear();
            changed
        };
        if changed {
            state::publish(app);
        }
        return;
    };
    let result = lima::list(&path).await;
    let changed = match result {
        Ok(list) => {
            let mut err = st.list_error.lock().unwrap();
            let mut current = st.instances.write().unwrap();
            let changed = *current != list || err.is_some();
            *current = list;
            *err = None;
            changed
        }
        Err(e) => {
            let mut err = st.list_error.lock().unwrap();
            let changed = err.as_deref() != Some(e.as_str());
            *err = Some(e);
            changed
        }
    };
    if changed {
        state::publish(app);
    }
}
