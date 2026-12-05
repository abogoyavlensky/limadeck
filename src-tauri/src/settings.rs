//! Preferences, kept as JSON in the app's config directory. Open at login
//! is not stored here: the OS login item is the source of truth.

use std::path::PathBuf;

use limadeck_core::terminal::Terminal;
use limadeck_core::view;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub terminal: Terminal,
    /// The webview's zoom level, one of `view::ZOOM_STEPS`.
    pub zoom: f64,
    /// The sidebar's width in CSS px, before zoom.
    pub sidebar_width: f64,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { terminal: Terminal::Limadeck, zoom: view::DEFAULT_ZOOM, sidebar_width: view::SIDEBAR_DEFAULT }
    }
}

/// Settings from the file's text. Missing fields (an older file) take their
/// defaults; sizes outside their limits are brought back inside them.
fn parse(text: &str) -> Option<Settings> {
    let mut s: Settings = serde_json::from_str(text).ok()?;
    s.zoom = view::normalize_zoom(s.zoom);
    s.sidebar_width = view::clamp_sidebar(s.sidebar_width);
    Some(s)
}

fn path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("settings.json"))
}

pub fn load(app: &AppHandle) -> Settings {
    path(app).and_then(|p| std::fs::read_to_string(p).ok()).and_then(|t| parse(&t)).unwrap_or_default()
}

pub fn save(app: &AppHandle, s: &Settings) -> Result<(), String> {
    let p = path(app).ok_or("no config directory")?;
    if let Some(dir) = p.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string_pretty(s).map_err(|e| e.to_string())?;
    std::fs::write(&p, text).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_older_file_gets_the_new_defaults() {
        let s = parse(r#"{ "terminal": "iterm" }"#).unwrap();
        assert_eq!(s.terminal, Terminal::Iterm);
        assert_eq!(s.zoom, 1.25);
        assert_eq!(s.sidebar_width, 232.0);
    }

    #[test]
    fn sizes_round_trip_and_stay_in_limits() {
        let saved = Settings { terminal: Terminal::Limadeck, zoom: 1.5, sidebar_width: 300.0 };
        let s = parse(&serde_json::to_string(&saved).unwrap()).unwrap();
        assert_eq!((s.zoom, s.sidebar_width), (1.5, 300.0));
        let s = parse(r#"{ "zoom": 7, "sidebarWidth": 20 }"#).unwrap();
        assert_eq!((s.zoom, s.sidebar_width), (1.75, 180.0));
    }
}
