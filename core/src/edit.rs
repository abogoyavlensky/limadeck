//! The Edit and Create forms: their fields, the checks Lima would otherwise
//! fail on, and the `limactl --set` expression they turn into.

use serde::{Deserialize, Serialize};

use crate::instance::Instance;
use crate::sizes;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MountField {
    pub location: String,
    pub writable: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Fields {
    pub cpus: u32,
    pub memory_gib: f64,
    pub disk_gib: f64,
    pub mounts: Vec<MountField>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldError {
    /// "cpus", "memoryGib", "diskGib", "mounts.0", ...
    pub field: String,
    pub message: String,
}

impl Fields {
    pub fn of(instance: &Instance) -> Fields {
        Fields {
            cpus: instance.cpus,
            memory_gib: sizes::bytes_to_gib(instance.memory),
            disk_gib: sizes::bytes_to_gib(instance.disk),
            mounts: instance
                .mounts
                .iter()
                .map(|m| MountField { location: m.location.clone(), writable: m.writable })
                .collect(),
        }
    }

    /// What a new VM starts with in the Create form: Lima's default sizes
    /// (4 CPUs, 4 GiB, 100 GiB) and no mounts, so the VM sees none of the
    /// host's folders until the user adds one. `CreateDialog.tsx` has the
    /// same values.
    pub fn new_vm() -> Fields {
        Fields { cpus: 4, memory_gib: 4.0, disk_gib: 100.0, mounts: vec![] }
    }
}

fn mounts_json(mounts: &[MountField]) -> String {
    let items: Vec<String> = mounts
        .iter()
        .map(|m| {
            format!(
                "{{\"location\":{},\"writable\":{}}}",
                serde_json::to_string(m.location.trim()).expect("a string serialises"),
                m.writable
            )
        })
        .collect();
    format!("[{}]", items.join(","))
}

/// The `--set` expression that turns `before` into `after`, naming only
/// what changed: `.cpus = 6 | .memory = "8GiB"`. `None` when nothing did.
pub fn expression(before: &Fields, after: &Fields) -> Option<String> {
    let mut parts = Vec::new();
    if before.cpus != after.cpus {
        parts.push(format!(".cpus = {}", after.cpus));
    }
    if (before.memory_gib - after.memory_gib).abs() > f64::EPSILON {
        parts.push(format!(".memory = \"{}\"", sizes::gib_string(after.memory_gib)));
    }
    if (before.disk_gib - after.disk_gib).abs() > f64::EPSILON {
        parts.push(format!(".disk = \"{}\"", sizes::gib_string(after.disk_gib)));
    }
    if before.mounts != after.mounts {
        parts.push(format!(".mounts = {}", mounts_json(&after.mounts)));
    }
    if parts.is_empty() { None } else { Some(parts.join(" | ")) }
}

/// The `--set` expression for a new VM: every field, always.
pub fn create_expression(fields: &Fields) -> String {
    format!(
        ".cpus = {} | .memory = \"{}\" | .disk = \"{}\" | .mounts = {}",
        fields.cpus,
        sizes::gib_string(fields.memory_gib),
        sizes::gib_string(fields.disk_gib),
        mounts_json(&fields.mounts)
    )
}

/// What is wrong with `after`. `min_disk_gib` is the current disk size when
/// editing (Lima grows disks but cannot shrink them), or `None` on create.
pub fn check(after: &Fields, min_disk_gib: Option<f64>) -> Vec<FieldError> {
    let mut errors = Vec::new();
    let mut err = |field: &str, message: String| errors.push(FieldError { field: field.into(), message });
    if after.cpus < 1 {
        err("cpus", "At least 1 CPU.".into());
    }
    if after.memory_gib < 0.5 {
        err("memoryGib", "At least 0.5 GiB.".into());
    }
    if after.disk_gib < 1.0 {
        err("diskGib", "At least 1 GiB.".into());
    }
    if let Some(min) = min_disk_gib
        && after.disk_gib + f64::EPSILON < min
    {
        err("diskGib", format!("Lima can grow a disk but not shrink it: at least {min} GiB."));
    }
    for (i, m) in after.mounts.iter().enumerate() {
        let loc = m.location.trim();
        let field = format!("mounts.{i}");
        if loc.is_empty() {
            err(&field, "Enter a folder.".into());
        } else if !(loc.starts_with('/') || loc == "~" || loc.starts_with("~/")) {
            err(&field, "Use an absolute path or one starting with ~.".into());
        } else if after.mounts[..i].iter().any(|o| o.location.trim() == loc) {
            err(&field, "This folder is already mounted.".into());
        }
    }
    errors
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base() -> Fields {
        Fields {
            cpus: 4,
            memory_gib: 4.0,
            disk_gib: 100.0,
            mounts: vec![MountField { location: "~".into(), writable: false }],
        }
    }

    #[test]
    fn names_only_what_changed() {
        let before = base();
        assert_eq!(expression(&before, &before), None);
        let after = Fields { cpus: 6, memory_gib: 8.0, ..base() };
        assert_eq!(expression(&before, &after).unwrap(), r#".cpus = 6 | .memory = "8GiB""#);
    }

    #[test]
    fn mounts_become_json() {
        let mut after = base();
        after.mounts.push(MountField { location: "/tmp/a \"b\"".into(), writable: true });
        assert_eq!(
            expression(&base(), &after).unwrap(),
            r#".mounts = [{"location":"~","writable":false},{"location":"/tmp/a \"b\"","writable":true}]"#
        );
        after.mounts.clear();
        assert_eq!(expression(&base(), &after).unwrap(), ".mounts = []");
    }

    #[test]
    fn create_sets_everything() {
        assert_eq!(
            create_expression(&Fields::new_vm()),
            r#".cpus = 4 | .memory = "4GiB" | .disk = "100GiB" | .mounts = []"#
        );
        assert!(check(&Fields::new_vm(), None).is_empty(), "no mounts is a valid new VM");
    }

    #[test]
    fn checks_fields() {
        assert!(check(&base(), Some(100.0)).is_empty());
        let shrink = Fields { disk_gib: 50.0, ..base() };
        let errors = check(&shrink, Some(100.0));
        assert_eq!(errors.len(), 1);
        assert_eq!(errors[0].field, "diskGib");
        assert!(check(&shrink, None).is_empty(), "any size is fine on create");
        let bad = Fields {
            cpus: 0,
            memory_gib: 0.0,
            disk_gib: 100.0,
            mounts: vec![
                MountField { location: "rel/path".into(), writable: false },
                MountField { location: "".into(), writable: false },
                MountField { location: "/a".into(), writable: false },
                MountField { location: "/a".into(), writable: true },
            ],
        };
        let fields: Vec<_> = check(&bad, None).into_iter().map(|e| e.field).collect();
        assert_eq!(fields, ["cpus", "memoryGib", "mounts.0", "mounts.1", "mounts.3"]);
    }
}
