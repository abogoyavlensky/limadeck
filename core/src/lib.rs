//! LimaDeck's logic that needs no Tauri and no running process: parsing
//! `limactl` output, building `limactl` arguments and `--set` expressions,
//! the tray menu as data, terminal launch commands, and how a built-in shell
//! session ended, and the zoom and sidebar sizes. Everything here is
//! pure and unit-tested on any OS.

pub mod commands;
pub mod edit;
pub mod instance;
pub mod menu;
pub mod names;
pub mod shell;
pub mod sizes;
pub mod terminal;
pub mod version;
pub mod view;

pub use instance::{Instance, Mount, PortForward, Status};
