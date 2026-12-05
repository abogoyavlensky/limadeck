//! The window's zoom and the sidebar's width: applied, saved and announced.
//! The macOS View menu and the page's shortcuts both go through `zoom`, so
//! the saved level has one owner.

use limadeck_core::view::{self, Zoom};
use tauri::{AppHandle, Emitter, Manager};

use crate::state::AppState;

fn set_webview_zoom(app: &AppHandle, level: f64) {
    if let Some(w) = app.get_webview_window("main")
        && let Err(e) = w.set_zoom(level)
    {
        eprintln!("limadeck: zoom: {e}");
    }
}

/// Applies the saved zoom level; called once at launch, before the page shows.
pub fn restore(app: &AppHandle) {
    let level = app.state::<AppState>().settings.lock().unwrap().zoom;
    set_webview_zoom(app, level);
}

/// Zooms in, out or back to the default. The new level applies and reaches
/// the page (a `zoom` event) even when saving it fails; the error is returned.
pub fn zoom(app: &AppHandle, z: Zoom) -> Result<f64, String> {
    let st = app.state::<AppState>();
    let (level, saved) = {
        let mut s = st.settings.lock().unwrap();
        let before = s.zoom;
        s.zoom = view::zoom(before, z);
        let saved = if s.zoom == before { Ok(()) } else { crate::settings::save(app, &s) };
        (s.zoom, saved)
    };
    set_webview_zoom(app, level);
    let _ = app.emit("zoom", level);
    saved.map(|()| level)
}

/// Saves the sidebar's width (CSS px), within its limits. Returns the width kept.
pub fn set_sidebar_width(app: &AppHandle, width: f64) -> Result<f64, String> {
    let st = app.state::<AppState>();
    let mut s = st.settings.lock().unwrap();
    s.sidebar_width = view::clamp_sidebar(width);
    crate::settings::save(app, &s).map(|()| s.sidebar_width)
}
