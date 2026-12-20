//! The commands the page calls (`invoke`). Long actions return as soon as
//! their job starts; progress and the outcome arrive as events.

use std::path::PathBuf;

use limadeck_core::commands::{self as lc, Action};
use limadeck_core::edit::{self, FieldError, Fields};
use limadeck_core::terminal::Terminal;
use limadeck_core::{Instance, Status, names};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_autostart::ManagerExt;

use crate::actions::{self, Job, Origin, Step};
use crate::lima;
use crate::state::{self, AppState, Snapshot};

type Res<T> = Result<T, String>;

fn instance(app: &AppHandle, name: &str) -> Res<Instance> {
    app.state::<AppState>()
        .instances
        .read()
        .unwrap()
        .iter()
        .find(|i| i.name == name)
        .cloned()
        .ok_or_else(|| format!("There is no instance named {name}."))
}

fn job(name: &str, action: Action, steps: Vec<Step>, origin: Origin) -> Job {
    Job { name: name.to_string(), action, steps, origin }
}

pub fn start_job(app: &AppHandle, name: &str, origin: Origin) -> Res<()> {
    instance(app, name)?;
    actions::spawn(app, job(name, Action::Start, vec![Step::Limactl(lc::start(name))], origin))
}

pub fn stop_job(app: &AppHandle, name: &str, force: bool, origin: Origin) -> Res<()> {
    instance(app, name)?;
    let action = if force { Action::ForceStop } else { Action::Stop };
    // A force stop is how the user gets out of a stop that hangs, so it may
    // run while that stop still holds the lock.
    if force {
        app.state::<AppState>().busy.lock().unwrap().remove(name);
    }
    actions::spawn(app, job(name, action, vec![Step::Limactl(lc::stop(name, force))], origin))
}

pub fn restart_job(app: &AppHandle, name: &str, origin: Origin) -> Res<()> {
    let inst = instance(app, name)?;
    if inst.status != Status::Running {
        return start_job(app, name, origin);
    }
    actions::spawn(app, job(name, Action::Restart, vec![Step::Limactl(lc::restart(name))], origin))
}

pub fn toggle_open_at_login(app: &AppHandle) -> Res<()> {
    let auto = app.autolaunch();
    let on = auto.is_enabled().map_err(|e| e.to_string())?;
    if on { auto.disable() } else { auto.enable() }.map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalChoice {
    id: Terminal,
    label: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: String,
    home: String,
    platform: &'static str,
    updates_enabled: bool,
    terminals: Vec<TerminalChoice>,
    terminal: Terminal,
    open_at_login: bool,
    zoom: f64,
    sidebar_width: f64,
}

#[tauri::command]
pub fn app_info(app: AppHandle, st: State<'_, AppState>) -> AppInfo {
    let updates_off = std::env::var("LIMADECK_UPDATES").is_ok_and(|v| v == "off");
    let s = st.settings.lock().unwrap().clone();
    AppInfo {
        version: app.package_info().version.to_string(),
        home: std::env::var("HOME").unwrap_or_default(),
        platform: std::env::consts::OS,
        updates_enabled: !updates_off && !cfg!(debug_assertions) && cfg!(target_os = "macos"),
        terminals: crate::terminal::installed()
            .into_iter()
            .map(|t| TerminalChoice { id: t, label: t.label() })
            .collect(),
        terminal: s.terminal,
        open_at_login: app.autolaunch().is_enabled().unwrap_or(false),
        zoom: s.zoom,
        sidebar_width: s.sidebar_width,
    }
}

#[tauri::command]
pub fn snapshot(app: AppHandle) -> Snapshot {
    state::snapshot(&app)
}

#[tauri::command]
pub async fn recheck_lima(app: AppHandle) -> Snapshot {
    let info = lima::detect().await;
    *app.state::<AppState>().lima.write().unwrap() = info;
    crate::refresh::refresh_now(&app).await;
    state::publish(&app);
    state::snapshot(&app)
}

#[tauri::command]
pub async fn list_templates(app: AppHandle) -> Res<Vec<String>> {
    let path = app.state::<AppState>().lima.read().unwrap().usable_path().map(String::from);
    lima::templates(&path.ok_or("Lima is not available.")?).await
}

/// The Create form's fields for the user's own YAML file.
#[tauri::command]
pub async fn file_fields(app: AppHandle, path: String) -> Res<Fields> {
    let limactl = app.state::<AppState>().lima.read().unwrap().usable_path().map(String::from);
    lima::file_fields(&limactl.ok_or("Lima is not available.")?, &path).await
}

#[tauri::command]
pub fn start(app: AppHandle, name: String) -> Res<()> {
    start_job(&app, &name, Origin::Window)
}

#[tauri::command]
pub fn stop(app: AppHandle, name: String, force: bool) -> Res<()> {
    stop_job(&app, &name, force, Origin::Window)
}

#[tauri::command]
pub fn restart(app: AppHandle, name: String) -> Res<()> {
    restart_job(&app, &name, Origin::Window)
}

#[tauri::command]
pub fn delete(app: AppHandle, name: String) -> Res<()> {
    let inst = instance(&app, &name)?;
    if inst.protected {
        return Err(format!("{name} is protected. Run `limactl unprotect {name}` to allow deleting it."));
    }
    let force = inst.status == Status::Running;
    actions::spawn(&app, job(&name, Action::Delete, vec![Step::Limactl(lc::delete(&name, force))], Origin::Window))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateRequest {
    name: String,
    /// `template:NAME`, or a path to a YAML file.
    template: String,
    /// What the YAML file asks for, as `file_fields` returned it; `None` for
    /// a template.
    file_fields: Option<Fields>,
    fields: Fields,
    start_after: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FormCheck {
    errors: Vec<FieldError>,
    /// What will run, as a command line; `None` when nothing would change.
    command: Option<String>,
}

fn existing_names(app: &AppHandle) -> Vec<String> {
    app.state::<AppState>().instances.read().unwrap().iter().map(|i| i.name.clone()).collect()
}

fn check_create(app: &AppHandle, req: &CreateRequest) -> FormCheck {
    let existing = existing_names(app);
    let refs: Vec<&str> = existing.iter().map(String::as_str).collect();
    let mut errors = edit::check_create(req.file_fields.as_ref(), &req.fields);
    if let Some(msg) = names::check_new_name(req.name.trim(), &refs) {
        errors.insert(0, FieldError { field: "name".into(), message: msg });
    }
    if req.template.trim().is_empty() {
        errors.insert(0, FieldError { field: "template".into(), message: "Choose a template.".into() });
    } else if !req.template.starts_with("template:") && req.file_fields.is_none() {
        // Without the file's own values, the form's would silently replace them.
        errors
            .insert(0, FieldError { field: "template".into(), message: "The YAML file has not been read yet.".into() });
    }
    FormCheck { errors, command: Some(lc::display(&create_args(req))) }
}

fn create_args(req: &CreateRequest) -> Vec<String> {
    let expr = edit::create_expression(req.file_fields.as_ref(), &req.fields);
    lc::create(req.name.trim(), &req.template, expr.as_deref())
}

#[tauri::command]
pub fn check_create_form(app: AppHandle, req: CreateRequest) -> FormCheck {
    check_create(&app, &req)
}

#[tauri::command]
pub fn suggest_name(app: AppHandle, base: String) -> String {
    let existing = existing_names(&app);
    let refs: Vec<&str> = existing.iter().map(String::as_str).collect();
    names::suggest(&base, &refs)
}

#[tauri::command]
pub fn create(app: AppHandle, req: CreateRequest) -> Res<()> {
    let check = check_create(&app, &req);
    if let Some(e) = check.errors.first() {
        return Err(e.message.clone());
    }
    let name = req.name.trim();
    let mut steps = vec![Step::Limactl(create_args(&req))];
    if req.start_after {
        steps.push(Step::Limactl(lc::start(name)));
    }
    actions::spawn(&app, job(name, Action::Create, steps, Origin::Window))
}

fn check_edit(inst: &Instance, fields: &Fields) -> (Vec<FieldError>, Option<String>) {
    let before = Fields::of(inst);
    let errors = edit::check(fields, Some(before.disk_gib));
    let expr = edit::expression(&before, fields);
    (errors, expr)
}

#[tauri::command]
pub fn check_edit_form(app: AppHandle, name: String, fields: Fields) -> Res<FormCheck> {
    let inst = instance(&app, &name)?;
    let (errors, expr) = check_edit(&inst, &fields);
    Ok(FormCheck { errors, command: expr.map(|e| lc::display(&lc::edit(&name, &e))) })
}

#[tauri::command]
pub fn edit_fields(app: AppHandle, name: String) -> Res<Fields> {
    Ok(Fields::of(&instance(&app, &name)?))
}

/// Saves the form. `limactl edit` refuses a running instance, so on a
/// running one this stops, edits and starts again (Save & restart).
#[tauri::command]
/// Saves the form. A running VM is stopped and started again around the
/// edit; a stopped one is started after it when `start` is set.
pub fn save_edit(app: AppHandle, name: String, fields: Fields, start: bool) -> Res<()> {
    let inst = instance(&app, &name)?;
    let (errors, expr) = check_edit(&inst, &fields);
    if let Some(e) = errors.first() {
        return Err(e.message.clone());
    }
    let expr = expr.ok_or("Nothing changed.")?;
    let edit_step = Step::Limactl(lc::edit(&name, &expr));
    let (action, steps) = if inst.status == Status::Running {
        (
            Action::SaveAndRestart,
            vec![Step::Limactl(lc::stop(&name, false)), edit_step, Step::Limactl(lc::start(&name))],
        )
    } else if start && inst.status == Status::Stopped {
        (Action::SaveAndStart, vec![edit_step, Step::Limactl(lc::start(&name))])
    } else {
        (Action::Edit, vec![edit_step])
    };
    actions::spawn(&app, job(&name, action, steps, Origin::Window))
}

#[tauri::command]
pub fn read_yaml(app: AppHandle, name: String) -> Res<String> {
    let inst = instance(&app, &name)?;
    let path = PathBuf::from(&inst.dir).join("lima.yaml");
    std::fs::read_to_string(&path).map_err(|e| format!("Could not read {}: {e}", path.display()))
}

/// `None` when Lima accepts the YAML, else Lima's message.
#[tauri::command]
pub async fn validate_yaml(app: AppHandle, text: String) -> Res<Option<String>> {
    let path = app.state::<AppState>().lima.read().unwrap().usable_path().map(String::from);
    let path = path.ok_or("Lima is not available.")?;
    Ok(actions::validate_yaml(&path, &text).await.err())
}

/// Writes the YAML editor's text as `lima.yaml` after `limactl validate`
/// accepts it. A running instance is stopped first and started after.
#[tauri::command]
/// Writes the YAML, with the same restart or `start` as [`save_edit`].
pub fn save_yaml(app: AppHandle, name: String, text: String, start: bool) -> Res<()> {
    let inst = instance(&app, &name)?;
    let write = Step::WriteYaml { dir: PathBuf::from(&inst.dir), text };
    let (action, steps) = if inst.status == Status::Running {
        (Action::SaveAndRestart, vec![Step::Limactl(lc::stop(&name, false)), write, Step::Limactl(lc::start(&name))])
    } else if start && inst.status == Status::Stopped {
        (Action::SaveAndStart, vec![write, Step::Limactl(lc::start(&name))])
    } else {
        (Action::SaveYaml, vec![write])
    };
    actions::spawn(&app, job(&name, action, steps, Origin::Window))
}

#[tauri::command]
pub fn open_shell(app: AppHandle, name: String) -> Res<()> {
    crate::terminal::open_shell(&app, &name)
}

#[tauri::command]
pub fn shell_start(app: AppHandle, name: String, cols: u16, rows: u16) -> Res<u64> {
    crate::pty::start(&app, &name, cols, rows)
}

#[tauri::command]
pub fn shell_write(app: AppHandle, name: String, data: String) -> Res<()> {
    crate::pty::write(&app, &name, &data)
}

#[tauri::command]
pub fn shell_resize(app: AppHandle, name: String, cols: u16, rows: u16) -> Res<()> {
    crate::pty::resize(&app, &name, cols, rows)
}

/// A web link from the terminal, opened in the default browser.
#[tauri::command]
pub fn open_url(url: String) -> Res<()> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only web links can be opened.".into());
    }
    let opener = if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
    std::process::Command::new(opener).arg(&url).spawn().map(|_| ()).map_err(|e| format!("Could not open {url}: {e}"))
}

#[tauri::command]
pub fn shell_end(app: AppHandle, name: String) {
    crate::pty::end(&app, &name)
}

#[tauri::command]
pub fn read_log(app: AppHandle, name: String) -> Res<Vec<(String, String)>> {
    let inst = instance(&app, &name)?;
    Ok(actions::read_log_tail(&PathBuf::from(inst.dir), 60))
}

/// Shows the instance's folder (and its log) in Finder.
#[tauri::command]
pub fn reveal(app: AppHandle, name: String) -> Res<()> {
    let inst = instance(&app, &name)?;
    let dir = PathBuf::from(&inst.dir);
    let log = dir.join("ha.stderr.log");
    let mut cmd = if cfg!(target_os = "macos") {
        let mut c = std::process::Command::new("open");
        if log.exists() {
            c.arg("-R").arg(&log)
        } else {
            c.arg(&dir)
        };
        c
    } else {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(&dir);
        c
    };
    cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_terminal(app: AppHandle, st: State<'_, AppState>, terminal: Terminal) -> Res<()> {
    let mut s = st.settings.lock().unwrap();
    s.terminal = terminal;
    crate::settings::save(&app, &s)
}

/// Zooms the window in, out or back to the default; returns the new level.
#[tauri::command]
pub fn zoom(app: AppHandle, direction: limadeck_core::view::Zoom) -> Res<f64> {
    crate::view::zoom(&app, direction)
}

#[tauri::command]
pub fn set_sidebar_width(app: AppHandle, width: f64) -> Res<f64> {
    crate::view::set_sidebar_width(&app, width)
}

#[tauri::command]
pub fn set_open_at_login(app: AppHandle, enabled: bool) -> Res<bool> {
    let auto = app.autolaunch();
    if enabled { auto.enable() } else { auto.disable() }.map_err(|e| e.to_string())?;
    crate::tray::rebuild(&app);
    auto.is_enabled().map_err(|e| e.to_string())
}

/// The instance a failed menu action left for the window to open, once.
#[tauri::command]
pub fn take_pending_select(st: State<'_, AppState>) -> Option<String> {
    st.pending_select.lock().unwrap().take()
}
