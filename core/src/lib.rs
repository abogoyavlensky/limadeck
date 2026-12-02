//! LimaDeck's logic that needs no Tauri and no running process: parsing
//! `limactl` output, building `limactl` arguments and `--set` expressions,
//! the tray menu as data, and terminal launch commands. Everything here is
//! pure and unit-tested on any OS.

pub mod commands;
pub mod edit;
pub mod instance;
pub mod menu;
pub mod names;
pub mod sizes;
pub mod terminal;
pub mod version;

pub use instance::{Instance, Mount, PortForward, Status};
