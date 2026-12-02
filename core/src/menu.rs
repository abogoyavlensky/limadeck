//! The menu bar (tray) menu as data. The app turns [`tray_menu`]'s items
//! into a native menu and routes clicks back through [`parse_id`], so what
//! the menu shows and does is tested here, without a menu bar.

use std::collections::HashMap;

use crate::commands::Action;
use crate::instance::{Instance, Status};

#[derive(Debug, Clone, PartialEq)]
pub enum Item {
    /// A plain clickable item.
    Action {
        id: String,
        label: String,
        enabled: bool,
    },
    /// A checkbox item.
    Check {
        id: String,
        label: String,
        checked: bool,
    },
    /// An instance row, `name — Status`, with its actions in a submenu.
    Instance {
        name: String,
        label: String,
        items: Vec<Item>,
    },
    /// Disabled text, e.g. "No instances".
    Note(String),
    Separator,
}

/// What a menu click asks for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Command {
    Start(String),
    Stop(String),
    Restart(String),
    Shell(String),
    Show(String),
    OpenWindow,
    ToggleOpenAtLogin,
    Quit,
}

pub const OPEN: &str = "open";
pub const OPEN_AT_LOGIN: &str = "open-at-login";
pub const QUIT: &str = "quit";

fn action(id: String, label: &str, enabled: bool) -> Item {
    Item::Action { id, label: label.into(), enabled }
}

pub fn status_label(status: Status) -> &'static str {
    match status {
        Status::Running => "Running",
        Status::Stopped => "Stopped",
        Status::Broken => "Broken",
        Status::Unknown => "Unknown",
    }
}

/// The whole tray menu. `busy` maps an instance name to the action running
/// on it; `lima_ok` is false when `limactl` is missing or too old.
pub fn tray_menu(
    instances: &[Instance],
    busy: &HashMap<String, Action>,
    lima_ok: bool,
    open_at_login: bool,
) -> Vec<Item> {
    let mut items = Vec::new();
    if !lima_ok {
        items.push(Item::Note("Lima is not installed".into()));
    } else if instances.is_empty() {
        items.push(Item::Note("No instances".into()));
    }
    for inst in instances.iter().filter(|_| lima_ok) {
        let name = &inst.name;
        let running_action = busy.get(name).copied();
        let status = match running_action {
            Some(a) => a.transient_label().to_string(),
            None => status_label(inst.status).to_string(),
        };
        let idle = running_action.is_none();
        let mut sub = Vec::new();
        match inst.status {
            Status::Running => {
                sub.push(action(format!("stop:{name}"), "Stop", idle));
                sub.push(action(format!("restart:{name}"), "Restart", idle));
                sub.push(action(format!("shell:{name}"), "Open Shell", idle));
            }
            Status::Stopped => {
                sub.push(action(format!("start:{name}"), "Start", idle));
            }
            Status::Broken | Status::Unknown => {
                sub.push(action(format!("start:{name}"), "Try Start", idle));
            }
        }
        sub.push(Item::Separator);
        sub.push(action(format!("show:{name}"), "Show in LimaDeck", true));
        items.push(Item::Instance { name: name.clone(), label: format!("{name} — {status}"), items: sub });
    }
    items.push(Item::Separator);
    items.push(action(OPEN.into(), "Open LimaDeck", true));
    items.push(Item::Check { id: OPEN_AT_LOGIN.into(), label: "Open at Login".into(), checked: open_at_login });
    items.push(Item::Separator);
    items.push(action(QUIT.into(), "Quit LimaDeck", true));
    items
}

pub fn parse_id(id: &str) -> Option<Command> {
    match id {
        OPEN => return Some(Command::OpenWindow),
        OPEN_AT_LOGIN => return Some(Command::ToggleOpenAtLogin),
        QUIT => return Some(Command::Quit),
        _ => {}
    }
    let (verb, name) = id.split_once(':')?;
    if name.is_empty() {
        return None;
    }
    let name = name.to_string();
    Some(match verb {
        "start" => Command::Start(name),
        "stop" => Command::Stop(name),
        "restart" => Command::Restart(name),
        "shell" => Command::Shell(name),
        "show" => Command::Show(name),
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::instance::Instance;

    fn inst(name: &str, status: Status) -> Instance {
        Instance {
            name: name.into(),
            status,
            dir: String::new(),
            vm_type: String::new(),
            arch: String::new(),
            cpus: 1,
            memory: 0,
            disk: 0,
            memory_label: String::new(),
            disk_label: String::new(),
            ssh: String::new(),
            image: String::new(),
            mounts: vec![],
            port_forwards: vec![],
            protected: false,
            lima_version: String::new(),
            errors: vec![],
        }
    }

    fn labels(items: &[Item]) -> Vec<String> {
        items
            .iter()
            .map(|i| match i {
                Item::Action { label, enabled, .. } => {
                    if *enabled {
                        label.clone()
                    } else {
                        format!("({label})")
                    }
                }
                Item::Check { label, checked, .. } => format!("[{}] {label}", if *checked { "x" } else { " " }),
                Item::Instance { label, .. } => format!("> {label}"),
                Item::Note(t) => format!("~{t}"),
                Item::Separator => "---".into(),
            })
            .collect()
    }

    #[test]
    fn lists_instances_with_their_actions() {
        let list = [inst("default", Status::Running), inst("fx", Status::Stopped), inst("bad", Status::Broken)];
        let menu = tray_menu(&list, &HashMap::new(), true, false);
        assert_eq!(
            labels(&menu),
            [
                "> default — Running",
                "> fx — Stopped",
                "> bad — Broken",
                "---",
                "Open LimaDeck",
                "[ ] Open at Login",
                "---",
                "Quit LimaDeck"
            ]
        );
        let Item::Instance { items, .. } = &menu[0] else { panic!() };
        assert_eq!(labels(items), ["Stop", "Restart", "Open Shell", "---", "Show in LimaDeck"]);
        let Item::Instance { items, .. } = &menu[1] else { panic!() };
        assert_eq!(labels(items), ["Start", "---", "Show in LimaDeck"]);
        let Item::Instance { items, .. } = &menu[2] else { panic!() };
        assert_eq!(labels(items), ["Try Start", "---", "Show in LimaDeck"]);
    }

    #[test]
    fn busy_instances_show_progress_and_disable_actions() {
        let list = [inst("fx", Status::Stopped)];
        let busy = HashMap::from([("fx".to_string(), Action::Start)]);
        let menu = tray_menu(&list, &busy, true, true);
        let Item::Instance { label, items, .. } = &menu[0] else { panic!() };
        assert_eq!(label, "fx — Starting…");
        assert_eq!(labels(items), ["(Start)", "---", "Show in LimaDeck"]);
        assert!(labels(&menu).contains(&"[x] Open at Login".to_string()));
    }

    #[test]
    fn empty_and_missing_lima() {
        assert_eq!(labels(&tray_menu(&[], &HashMap::new(), true, false))[0], "~No instances");
        let list = [inst("fx", Status::Stopped)];
        let menu = tray_menu(&list, &HashMap::new(), false, false);
        assert_eq!(labels(&menu)[0], "~Lima is not installed");
        assert!(!labels(&menu).iter().any(|l| l.contains("fx")));
    }

    #[test]
    fn ids_round_trip() {
        let list = [inst("a-b.c", Status::Running)];
        let menu = tray_menu(&list, &HashMap::new(), true, false);
        let Item::Instance { items, .. } = &menu[0] else { panic!() };
        let ids: Vec<_> = items
            .iter()
            .filter_map(|i| match i {
                Item::Action { id, .. } => parse_id(id),
                _ => None,
            })
            .collect();
        assert_eq!(
            ids,
            [
                Command::Stop("a-b.c".into()),
                Command::Restart("a-b.c".into()),
                Command::Shell("a-b.c".into()),
                Command::Show("a-b.c".into())
            ]
        );
        assert_eq!(parse_id(QUIT), Some(Command::Quit));
        assert_eq!(parse_id(OPEN), Some(Command::OpenWindow));
        assert_eq!(parse_id(OPEN_AT_LOGIN), Some(Command::ToggleOpenAtLogin));
        assert_eq!(parse_id("start:"), None);
        assert_eq!(parse_id("nope:x"), None);
        assert_eq!(parse_id("garbage"), None);
    }
}
