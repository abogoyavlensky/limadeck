//! The built-in terminal: one `limactl shell <name>` per instance, in a PTY.
//! Output goes to the page as raw bytes ("shell-output"); the terminal there
//! decodes it, so a multibyte character split across reads stays whole.
//! "shell-exit" says why a session ended. Sessions end when the app quits;
//! VMs don't.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{Sender, channel};
use std::sync::{Arc, Mutex};

use limadeck_core::Status;
use limadeck_core::commands::Action;
use limadeck_core::shell::{self, Exit};
use portable_pty::{ChildKiller, CommandBuilder, MasterPty, PtySize, native_pty_system};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::lima;
use crate::state::AppState;

struct Session {
    id: u64,
    /// Input for the session's writer thread: a write can block (a paste
    /// into a shell that isn't reading), so it never happens on a command's
    /// thread or under the sessions lock.
    input: Sender<Vec<u8>>,
    master: Box<dyn MasterPty + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    ended_by_user: Arc<AtomicBool>,
}

#[derive(Default)]
pub struct Sessions {
    map: Mutex<HashMap<String, Session>>,
    next: AtomicU64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Output<'a> {
    name: &'a str,
    id: u64,
    data: &'a [u8],
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Ended<'a> {
    name: &'a str,
    id: u64,
    code: Option<u32>,
    reason: String,
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize { rows: rows.max(2), cols: cols.max(10), pixel_width: 0, pixel_height: 0 }
}

/// Starts the instance's session, or returns the one already running.
pub fn start(app: &AppHandle, name: &str, cols: u16, rows: u16) -> Result<u64, String> {
    let sessions = app.state::<Sessions>();
    if let Some(s) = sessions.map.lock().unwrap().get(name) {
        return Ok(s.id);
    }
    let st = app.state::<AppState>();
    let limactl = st.lima.read().unwrap().usable_path().map(String::from).ok_or("Lima is not available.")?;
    let running = st.instances.read().unwrap().iter().any(|i| i.name == name && i.status == Status::Running);
    if !running {
        return Err(format!("{name} is not running. Start it to open a shell."));
    }

    let pair = native_pty_system().openpty(size(cols, rows)).map_err(|e| format!("Could not open a terminal: {e}"))?;
    let mut cmd = CommandBuilder::new(&limactl);
    cmd.args(["shell", name]);
    cmd.env("PATH", lima::child_path(Path::new(&limactl)));
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    if let Ok(home) = std::env::var("HOME") {
        cmd.cwd(home);
    }
    let mut child = pair.slave.spawn_command(cmd).map_err(|e| format!("Could not run limactl shell {name}: {e}"))?;
    // The child holds the only slave end now, so the reader sees EOF when it exits.
    drop(pair.slave);
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let mut writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let (input, inbox) = channel::<Vec<u8>>();
    std::thread::spawn(move || {
        // Ends when the session is dropped (the sender goes) or the PTY closes.
        for bytes in inbox {
            if writer.write_all(&bytes).and_then(|_| writer.flush()).is_err() {
                break;
            }
        }
    });

    let id = sessions.next.fetch_add(1, Ordering::Relaxed) + 1;
    let ended_by_user = Arc::new(AtomicBool::new(false));
    sessions.map.lock().unwrap().insert(
        name.to_string(),
        Session { id, input, master: pair.master, killer: child.clone_killer(), ended_by_user: ended_by_user.clone() },
    );

    let app = app.clone();
    let name = name.to_string();
    std::thread::spawn(move || {
        let mut buf = [0u8; 16 * 1024];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let _ = app.emit("shell-output", Output { name: &name, id, data: &buf[..n] });
                }
            }
        }
        let code = child.wait().ok().filter(|s| !killed(s)).map(|s| s.exit_code());
        let exit =
            Exit { code, ended_by_user: ended_by_user.load(Ordering::Relaxed), vm_running: vm_running(&app, &name) };
        {
            let sessions = app.state::<Sessions>();
            let mut map = sessions.map.lock().unwrap();
            if map.get(&name).is_some_and(|s| s.id == id) {
                map.remove(&name);
            }
        }
        let _ = app.emit("shell-exit", Ended { name: &name, id, code, reason: shell::exit_reason(&name, exit) });
    });
    Ok(id)
}

fn killed(status: &portable_pty::ExitStatus) -> bool {
    status.signal().is_some()
}

fn vm_running(app: &AppHandle, name: &str) -> bool {
    let st = app.state::<AppState>();
    let stopping = matches!(
        st.busy.lock().unwrap().get(name),
        Some(Action::Stop | Action::ForceStop | Action::Restart | Action::SaveAndRestart | Action::Delete)
    );
    !stopping && st.instances.read().unwrap().iter().any(|i| i.name == name && i.status == Status::Running)
}

pub fn write(app: &AppHandle, name: &str, data: &str) -> Result<(), String> {
    let sessions = app.state::<Sessions>();
    let map = sessions.map.lock().unwrap();
    let s = map.get(name).ok_or("The session has ended.")?;
    s.input.send(data.as_bytes().to_vec()).map_err(|_| "The session has ended.".to_string())
}

pub fn resize(app: &AppHandle, name: &str, cols: u16, rows: u16) -> Result<(), String> {
    let sessions = app.state::<Sessions>();
    let map = sessions.map.lock().unwrap();
    match map.get(name) {
        Some(s) => s.master.resize(size(cols, rows)).map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

/// End session: kill `limactl shell`; "shell-exit" follows from the reader.
pub fn end(app: &AppHandle, name: &str) {
    let sessions = app.state::<Sessions>();
    let mut map = sessions.map.lock().unwrap();
    if let Some(s) = map.get_mut(name) {
        s.ended_by_user.store(true, Ordering::Relaxed);
        let _ = s.killer.kill();
    }
}

/// On quit: end every session (the VMs keep running).
pub fn end_all(app: &AppHandle) {
    let sessions = app.state::<Sessions>();
    for s in sessions.map.lock().unwrap().values_mut() {
        s.ended_by_user.store(true, Ordering::Relaxed);
        let _ = s.killer.kill();
    }
}
