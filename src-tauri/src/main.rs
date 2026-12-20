// No console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod actions;
#[cfg(target_os = "macos")]
mod appmenu;
mod commands;
mod lima;
mod pty;
mod refresh;
mod settings;
mod state;
mod terminal;
mod tray;
mod view;
mod watcher;

use std::sync::atomic::Ordering;
use std::sync::{Mutex, RwLock};

use tauri::{AppHandle, Emitter, Manager, RunEvent, WindowEvent};

use crate::state::AppState;

/// Shows, unminimises and focuses the main window, optionally opening it on
/// an instance. A failed menu action's instance wins when none is given.
pub fn show_main(app: &AppHandle, select: Option<String>) {
    let Some(w) = app.get_webview_window("main") else { return };
    let _ = w.show();
    let _ = w.unminimize();
    let _ = w.set_focus();
    let pending = app.state::<AppState>().pending_select.lock().unwrap().take();
    if let Some(name) = select.or(pending) {
        let _ = app.emit("select-instance", name);
    }
}

fn main() {
    let (refresh_tx, refresh_rx) = refresh::channel();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .manage(pty::Sessions::default())
        .manage(AppState {
            lima: RwLock::new(lima::LimaInfo::checking()),
            instances: RwLock::new(Vec::new()),
            busy: Mutex::new(Default::default()),
            settings: Mutex::new(Default::default()),
            refresh: refresh_tx,
            watcher: Mutex::new(None),
            tray_ok: Default::default(),
            pending_select: Mutex::new(None),
            list_error: Mutex::new(None),
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            *app.state::<AppState>().settings.lock().unwrap() = settings::load(&handle);
            view::restore(&handle);

            #[cfg(target_os = "macos")]
            {
                app.set_menu(appmenu::build(&handle)?)?;
                app.on_menu_event(|app, e| appmenu::handle(app, e.id().as_ref()));
            }

            // Without a menu bar icon (a Linux desktop with no tray host),
            // closing the window must quit, or the app becomes unreachable.
            match tray::init(&handle) {
                Ok(()) => app.state::<AppState>().tray_ok.store(true, Ordering::SeqCst),
                Err(e) => eprintln!("limadeck: no menu bar icon: {e}"),
            }

            refresh::spawn(handle.clone(), refresh_rx);
            if let Err(e) = watcher::start(&handle, lima::lima_home()) {
                eprintln!("limadeck: not watching {}: {e}", lima::lima_home().display());
            }
            tauri::async_runtime::spawn(async move {
                let info = lima::detect().await;
                *handle.state::<AppState>().lima.write().unwrap() = info;
                refresh::refresh_now(&handle).await;
                state::publish(&handle);
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                if window.label() == "main" && app.state::<AppState>().tray_ok.load(Ordering::SeqCst) {
                    // VMs and the menu bar menu keep running; Quit ends the app.
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::snapshot,
            commands::recheck_lima,
            commands::list_templates,
            commands::file_fields,
            commands::start,
            commands::stop,
            commands::restart,
            commands::delete,
            commands::check_create_form,
            commands::suggest_name,
            commands::create,
            commands::check_edit_form,
            commands::edit_fields,
            commands::save_edit,
            commands::read_yaml,
            commands::validate_yaml,
            commands::save_yaml,
            commands::open_shell,
            commands::shell_start,
            commands::shell_write,
            commands::shell_resize,
            commands::shell_end,
            commands::open_url,
            commands::read_log,
            commands::reveal,
            commands::set_terminal,
            commands::set_open_at_login,
            commands::zoom,
            commands::set_sidebar_width,
            commands::take_pending_select,
        ])
        .build(tauri::generate_context!())
        .expect("error while building LimaDeck");

    app.run(|app, event| {
        #[cfg(target_os = "macos")]
        if let RunEvent::Reopen { .. } = event {
            show_main(app, None);
        }
        let _ = (app, &event);
        if let RunEvent::Exit = event {
            // Quit means quit: shell sessions end, running VMs keep running.
            pty::end_all(app);
        }
    });
}
