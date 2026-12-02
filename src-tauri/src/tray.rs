//! The menu bar menu: a native menu (no webview popover), rebuilt from the
//! same snapshot as the window whenever it changes. Its contents come from
//! `limadeck_core::menu`, where they are tested.

use limadeck_core::menu::{self, Command, Item};
use tauri::image::Image;
use tauri::menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, Wry};
use tauri_plugin_autostart::ManagerExt;

use crate::actions::Origin;
use crate::lima::LimaState;
use crate::state::AppState;

const TRAY_ID: &str = "main";

/// A monochrome template image: macOS tints it for light and dark menu bars.
const ICON: &[u8] = include_bytes!("../icons/tray-template@2x.png");

pub fn init(app: &AppHandle) -> tauri::Result<()> {
    let menu = build(app)?;
    TrayIconBuilder::with_id(TRAY_ID)
        .icon_templated(Image::from_bytes(ICON)?)
        .tooltip("LimaDeck")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| handle(app, event.id().as_ref()))
        .build(app)?;
    Ok(())
}

pub fn rebuild(app: &AppHandle) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else { return };
    match build(app) {
        Ok(menu) => {
            let _ = tray.set_menu(Some(menu));
        }
        Err(e) => eprintln!("limadeck: could not rebuild the menu bar menu: {e}"),
    }
}

fn build(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let st = app.state::<AppState>();
    let lima_ok = st.lima.read().unwrap().state == LimaState::Ok;
    let items = menu::tray_menu(
        &st.instances.read().unwrap(),
        &st.busy.lock().unwrap(),
        lima_ok,
        app.autolaunch().is_enabled().unwrap_or(false),
    );
    let built = to_native(app, &items)?;
    let refs: Vec<&dyn IsMenuItem<Wry>> = built.iter().map(|b| b.as_ref()).collect();
    Menu::with_items(app, &refs)
}

fn to_native(app: &AppHandle, items: &[Item]) -> tauri::Result<Vec<Box<dyn IsMenuItem<Wry>>>> {
    let mut out: Vec<Box<dyn IsMenuItem<Wry>>> = Vec::new();
    for item in items {
        match item {
            Item::Action { id, label, enabled } => {
                out.push(Box::new(MenuItem::with_id(app, id, label, *enabled, None::<&str>)?))
            }
            Item::Check { id, label, checked } => {
                out.push(Box::new(CheckMenuItem::with_id(app, id, label, true, *checked, None::<&str>)?))
            }
            Item::Instance { name, label, items } => {
                let children = to_native(app, items)?;
                let refs: Vec<&dyn IsMenuItem<Wry>> = children.iter().map(|b| b.as_ref()).collect();
                out.push(Box::new(Submenu::with_id_and_items(app, format!("instance:{name}"), label, true, &refs)?))
            }
            Item::Note(text) => out.push(Box::new(MenuItem::new(app, text, false, None::<&str>)?)),
            Item::Separator => out.push(Box::new(PredefinedMenuItem::separator(app)?)),
        }
    }
    Ok(out)
}

fn handle(app: &AppHandle, id: &str) {
    let Some(cmd) = menu::parse_id(id) else { return };
    let result = match cmd {
        Command::Start(name) => crate::commands::start_job(app, &name, Origin::Menu),
        Command::Stop(name) => crate::commands::stop_job(app, &name, false, Origin::Menu),
        Command::Restart(name) => crate::commands::restart_job(app, &name, Origin::Menu),
        Command::Shell(name) => crate::terminal::open_shell(app, &name),
        Command::Show(name) => {
            crate::show_main(app, Some(name));
            Ok(())
        }
        Command::OpenWindow => {
            crate::show_main(app, None);
            Ok(())
        }
        Command::ToggleOpenAtLogin => crate::commands::toggle_open_at_login(app),
        Command::Quit => {
            app.exit(0);
            Ok(())
        }
    };
    if let Err(e) = result {
        use tauri_plugin_notification::NotificationExt;
        let _ = app.notification().builder().title("LimaDeck").body(e).show();
    }
    rebuild(app);
}
