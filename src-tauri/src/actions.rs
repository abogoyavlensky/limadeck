//! Long-running actions on an instance (start, stop, create, edit, ...).
//! Each runs as a job: it takes the instance's lock, streams `limactl`
//! output to the window line by line, and reports how it ended. A failed
//! job keeps its output and adds the tail of `ha.stderr.log` when the host
//! agent was involved.

use std::path::{Path, PathBuf};
use std::time::Instant;

use limadeck_core::commands::{self, Action};
use limadeck_core::instance;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;
use tokio::io::{AsyncBufReadExt, BufReader};

use crate::lima;
use crate::state::{self, AppState};

/// Where an action was started from. Failures of actions started from the
/// menu bar post a notification, since the window may not be open.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Origin {
    Window,
    Menu,
}

pub enum Step {
    Limactl(Vec<String>),
    /// Validate `text` with `limactl validate` and write it as the
    /// instance's `lima.yaml` (the YAML editor; see docs/ROADMAP.md).
    WriteYaml {
        dir: PathBuf,
        text: String,
    },
}

pub struct Job {
    pub name: String,
    pub action: Action,
    pub steps: Vec<Step>,
    pub origin: Origin,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Started<'a> {
    name: &'a str,
    action: Action,
    command: String,
    origin: Origin,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OutputLine<'a> {
    name: &'a str,
    level: String,
    text: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Finished {
    pub name: String,
    pub action: Action,
    pub ok: bool,
    pub error: Option<String>,
    /// The last lines of `ha.stderr.log`, as (level, message), on failure.
    pub log: Vec<(String, String)>,
    pub origin: Origin,
}

fn step_display(step: &Step) -> String {
    match step {
        Step::Limactl(args) => commands::display(args),
        Step::WriteYaml { dir, .. } => format!("write {}", dir.join("lima.yaml").display()),
    }
}

/// Takes the instance's lock and runs the job in the background. Fails at
/// once if another action holds the lock or Lima is unusable.
pub fn spawn(app: &AppHandle, job: Job) -> Result<(), String> {
    let st = app.state::<AppState>();
    let limactl =
        st.lima.read().unwrap().usable_path().map(String::from).ok_or_else(|| "Lima is not available.".to_string())?;
    {
        let mut busy = st.busy.lock().unwrap();
        if let Some(current) = busy.get(&job.name) {
            return Err(format!(
                "{} is busy ({}). Wait for it to finish.",
                job.name,
                current.transient_label().trim_end_matches('…').to_lowercase()
            ));
        }
        busy.insert(job.name.clone(), job.action);
    }
    let _ = app.emit(
        "action-started",
        Started {
            name: &job.name,
            action: job.action,
            command: job.steps.first().map(step_display).unwrap_or_default(),
            origin: job.origin,
        },
    );
    state::publish(app);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let finished = run(&app, &limactl, &job).await;
        app.state::<AppState>().busy.lock().unwrap().remove(&job.name);
        if !finished.ok && job.origin == Origin::Menu {
            notify_failure(&app, &finished);
        }
        let _ = app.emit("action-finished", &finished);
        crate::refresh::refresh_now(&app).await;
        state::publish(&app);
    });
    Ok(())
}

async fn run(app: &AppHandle, limactl: &str, job: &Job) -> Finished {
    let began = Instant::now();
    let emit = |level: &str, text: String| {
        let _ = app.emit("action-output", OutputLine { name: &job.name, level: level.into(), text });
    };
    let mut error = None;
    for (i, step) in job.steps.iter().enumerate() {
        if i > 0 {
            emit("step", format!("$ {}", step_display(step)));
        }
        let result = match step {
            Step::Limactl(args) => run_limactl(limactl, args, began, &emit).await,
            Step::WriteYaml { dir, text } => write_yaml(limactl, dir, text).await,
        };
        if let Err(e) = result {
            error = Some(e);
            break;
        }
    }
    let ok = error.is_none();
    let log = if ok {
        Vec::new()
    } else {
        let dir = app
            .state::<AppState>()
            .instances
            .read()
            .unwrap()
            .iter()
            .find(|i| i.name == job.name)
            .map(|i| PathBuf::from(&i.dir));
        match (job.action, dir) {
            (Action::Start | Action::Restart | Action::SaveAndRestart | Action::SaveAndStart, Some(dir)) => {
                host_agent_log(&dir, error.as_deref().is_some_and(points_at_host_agent)).await
            }
            _ => Vec::new(),
        }
    };
    if let Some(e) = &error {
        emit("error", e.clone());
    }
    // limactl's own message for a host agent that died is generic
    // ("exiting, status=..."); the host agent's last fatal line says why.
    let error = match (&error, last_failure(&log)) {
        (Some(e), Some(cause)) if points_at_host_agent(e) => Some(cause.to_string()),
        _ => error,
    };
    Finished { name: job.name.clone(), action: job.action, ok, error, log, origin: job.origin }
}

async fn run_limactl(
    limactl: &str,
    args: &[String],
    began: Instant,
    emit: &impl Fn(&str, String),
) -> Result<(), String> {
    let mut child = lima::command(limactl, args).spawn().map_err(|e| format!("could not run limactl: {e}"))?;
    let stdout = child.stdout.take().expect("stdout is piped");
    let stderr = child.stderr.take().expect("stderr is piped");
    let mut out = BufReader::new(stdout).lines();
    let mut err = BufReader::new(stderr).lines();
    let mut raw: Vec<String> = Vec::new();
    let (mut out_done, mut err_done) = (false, false);
    while !(out_done && err_done) {
        let line = tokio::select! {
            l = out.next_line(), if !out_done => match l { Ok(Some(l)) => Some(l), _ => { out_done = true; None } },
            l = err.next_line(), if !err_done => match l { Ok(Some(l)) => Some(l), _ => { err_done = true; None } },
        };
        if let Some(line) = line {
            let (level, text) = commands::output_line(&line, began.elapsed().as_secs());
            emit(&level, text);
            raw.push(line);
        }
    }
    let status = child.wait().await.map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err(commands::failure_message(&raw).unwrap_or_else(|| format!("limactl exited with {status}")))
    }
}

/// Checks `text` with `limactl validate`; `Err` holds Lima's message.
pub async fn validate_yaml(limactl: &str, text: &str) -> Result<(), String> {
    let dir = std::env::temp_dir().join("limadeck");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("check-{}.yaml", std::process::id()));
    std::fs::write(&path, text).map_err(|e| e.to_string())?;
    let out = lima::run(limactl, &commands::validate(&path.display().to_string())).await;
    let _ = std::fs::remove_file(&path);
    let out = out?;
    if out.ok {
        return Ok(());
    }
    let lines: Vec<String> = out.stderr.lines().map(String::from).collect();
    let msg = commands::failure_message(&lines).unwrap_or_else(|| "The YAML is not valid.".into());
    // Lima names the temporary file; the user knows it as lima.yaml.
    Err(msg.replace(&path.display().to_string(), "lima.yaml"))
}

/// Validates, then replaces `lima.yaml` atomically (write a sibling, rename).
async fn write_yaml(limactl: &str, dir: &Path, text: &str) -> Result<(), String> {
    validate_yaml(limactl, text).await?;
    let target = dir.join("lima.yaml");
    let tmp = dir.join(".lima.yaml.limadeck");
    std::fs::write(&tmp, text).map_err(|e| format!("could not write {}: {e}", tmp.display()))?;
    std::fs::rename(&tmp, &target).map_err(|e| format!("could not replace {}: {e}", target.display()))
}

/// The last `n` non-debug lines of the instance's `ha.stderr.log`.
fn points_at_host_agent(error: &str) -> bool {
    error.starts_with("exiting") || error.contains("ha.stderr.log")
}

fn last_failure(log: &[(String, String)]) -> Option<&str> {
    log.iter().rev().find(|(level, _)| level == "fatal" || level == "error").map(|(_, msg)| msg.as_str())
}

/// The tail of `ha.stderr.log` after a failed start. The host agent reports
/// "exiting" (which ends `limactl start`) before it writes its fatal line, so
/// when limactl's error points at the log, wait briefly for the cause to land.
/// Lima truncates the log at each start, so a cause found here is this run's.
async fn host_agent_log(dir: &Path, wait_for_cause: bool) -> Vec<(String, String)> {
    let mut log = read_log_tail(dir, 40);
    for _ in 0..20 {
        if !wait_for_cause || last_failure(&log).is_some() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        log = read_log_tail(dir, 40);
    }
    log
}

pub fn read_log_tail(dir: &Path, n: usize) -> Vec<(String, String)> {
    std::fs::read_to_string(dir.join("ha.stderr.log")).map(|t| instance::log_tail(&t, n)).unwrap_or_default()
}

fn notify_failure(app: &AppHandle, f: &Finished) {
    *app.state::<AppState>().pending_select.lock().unwrap() = Some(f.name.clone());
    let body = f.error.clone().unwrap_or_else(|| "See LimaDeck for the output.".into());
    let _ = app.notification().builder().title(format!("Couldn't {} {}", f.action.verb(), f.name)).body(body).show();
}
