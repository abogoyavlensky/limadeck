//! The macOS app menu: About, Settings, Check for Updates, the standard
//! Edit items (without them Cmd+C/V do nothing in the webview's fields),
//! View (zoom) and Window. Other platforms get no menu bar in the window;
//! there the page handles the zoom shortcuts itself.

use limadeck_core::view::Zoom;
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Wry};

pub fn build(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let sep = || PredefinedMenuItem::separator(app);
    let about = AboutMetadata {
        name: Some("LimaDeck".into()),
        version: Some(app.package_info().version.to_string()),
        comments: Some("A desktop app for Lima virtual machines".into()),
        website: Some("https://github.com/abogoyavlensky/limadeck".into()),
        website_label: Some("github.com/abogoyavlensky/limadeck".into()),
        ..Default::default()
    };
    let app_menu = Submenu::with_items(
        app,
        "LimaDeck",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("About LimaDeck"), Some(about))?,
            &MenuItem::with_id(app, "check-updates", "Check for Updates…", true, None::<&str>)?,
            &sep()?,
            &MenuItem::with_id(app, "settings", "Settings…", true, Some("CmdOrCtrl+,"))?,
            &sep()?,
            &PredefinedMenuItem::services(app, None)?,
            &sep()?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &sep()?,
            &PredefinedMenuItem::quit(app, None)?,
        ],
    )?;
    let file = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &MenuItem::with_id(app, "new-vm", "New VM…", true, Some("CmdOrCtrl+N"))?,
            &sep()?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &sep()?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;
    // Cmd++ (Shift+=) also zooms in; the page catches it, since one item
    // carries one accelerator.
    let view = Submenu::with_items(
        app,
        "View",
        true,
        &[
            &MenuItem::with_id(app, "zoom-in", "Zoom In", true, Some("CmdOrCtrl+Equal"))?,
            &MenuItem::with_id(app, "zoom-out", "Zoom Out", true, Some("CmdOrCtrl+Minus"))?,
            &MenuItem::with_id(app, "zoom-reset", "Reset Zoom", true, Some("CmdOrCtrl+0"))?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        "Window",
        true,
        &[&PredefinedMenuItem::minimize(app, None)?, &PredefinedMenuItem::maximize(app, None)?],
    )?;
    Menu::with_items(app, &[&app_menu, &file, &edit, &view, &window])
}

/// Menu clicks. Zoom is applied here; the page handles the rest, which
/// arrive as `menu` events.
pub fn handle(app: &AppHandle, id: &str) {
    let zoom = match id {
        "zoom-in" => Some(Zoom::In),
        "zoom-out" => Some(Zoom::Out),
        "zoom-reset" => Some(Zoom::Reset),
        _ => None,
    };
    if let Some(z) = zoom {
        if let Err(e) = crate::view::zoom(app, z) {
            eprintln!("limadeck: the zoom level wasn't saved: {e}");
        }
        return;
    }
    if matches!(id, "settings" | "new-vm" | "check-updates") {
        crate::show_main(app, None);
        let _ = app.emit("menu", id);
    }
}
