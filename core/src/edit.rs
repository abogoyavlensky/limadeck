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

    /// The fields of the user's own YAML file, from the output of
    /// [`crate::commands::resolve`].
    pub fn from_resolved(stdout: &str) -> Result<Fields, String> {
        #[derive(Deserialize)]
        struct Resolved {
            cpus: u32,
            memory: String,
            disk: String,
            mounts: Vec<ResolvedMount>,
        }
        #[derive(Deserialize)]
        struct ResolvedMount {
            location: String,
            writable: Option<bool>,
        }
        let r: Resolved =
            serde_json::from_str(stdout.trim()).map_err(|e| format!("Unexpected output from limactl: {e}"))?;
        let gib = |field: &str, size: &str| {
            sizes::parse(size).map(sizes::bytes_to_gib).ok_or_else(|| format!("`{field}` is not a size: {size:?}"))
        };
        Ok(Fields {
            cpus: r.cpus,
            memory_gib: gib("memory", &r.memory)?,
            disk_gib: gib("disk", &r.disk)?,
            mounts: r
                .mounts
                .into_iter()
                .map(|m| MountField { location: m.location, writable: m.writable.unwrap_or(false) })
                .collect(),
        })
    }

    /// What a new VM starts with in the Create form: Lima's default sizes
    /// (4 CPUs, 4 GiB, 100 GiB) and no mounts, so the VM sees none of the
    /// host's folders until the user adds one. `CreateDialog.tsx` has the
    /// same values.
    pub fn new_vm() -> Fields {
        Fields { cpus: 4, memory_gib: 4.0, disk_gib: 100.0, mounts: vec![] }
    }
}

/// Trims stray spaces from typed paths, but never from one Lima already has
/// (`known`): a folder's name may end in a space.
fn mounts_json(mounts: &[MountField], known: &[MountField]) -> String {
    let items: Vec<String> = mounts
        .iter()
        .map(|m| {
            let as_is = known.iter().any(|k| k.location == m.location);
            let location = if as_is { m.location.as_str() } else { m.location.trim() };
            format!(
                "{{\"location\":{},\"writable\":{}}}",
                serde_json::to_string(location).expect("a string serialises"),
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
        parts.push(format!(".mounts = {}", mounts_json(&after.mounts, &before.mounts)));
    }
    if parts.is_empty() { None } else { Some(parts.join(" | ")) }
}

/// The `--set` expression for a new VM. From one of Lima's templates it sets
/// every field, always. From the user's own file, whose values are `file`, it
/// names only what the user changed, so the rest of the file is left as it is.
pub fn create_expression(file: Option<&Fields>, fields: &Fields) -> Option<String> {
    if let Some(file) = file {
        return expression(file, fields);
    }
    Some(format!(
        ".cpus = {} | .memory = \"{}\" | .disk = \"{}\" | .mounts = {}",
        fields.cpus,
        sizes::gib_string(fields.memory_gib),
        sizes::gib_string(fields.disk_gib),
        mounts_json(&fields.mounts, &[])
    ))
}

/// What is wrong with the Create form. With the user's own file, only what
/// they changed is checked: Lima accepts files this form wouldn't, such as
/// one with 256 MiB of memory or a folder mounted twice.
pub fn check_create(file: Option<&Fields>, after: &Fields) -> Vec<FieldError> {
    let mut errors = check(after, None);
    if let Some(file) = file {
        errors.retain(|e| match e.field.as_str() {
            "cpus" => file.cpus != after.cpus,
            "memoryGib" => file.memory_gib != after.memory_gib,
            "diskGib" => file.disk_gib != after.disk_gib,
            _ => file.mounts != after.mounts,
        });
    }
    errors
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
    fn only_typed_mount_paths_are_trimmed() {
        let mount = |l: &str| MountField { location: l.into(), writable: false };
        let before = Fields { mounts: vec![mount("/a "), mount("/b")], ..base() };
        let after = Fields { mounts: vec![mount("/a "), mount(" /c ")], ..base() };
        assert_eq!(
            expression(&before, &after).unwrap(),
            r#".mounts = [{"location":"/a ","writable":false},{"location":"/c","writable":false}]"#
        );
    }

    #[test]
    fn create_sets_everything() {
        assert_eq!(
            create_expression(None, &Fields::new_vm()).unwrap(),
            r#".cpus = 4 | .memory = "4GiB" | .disk = "100GiB" | .mounts = []"#
        );
        assert!(check_create(None, &Fields::new_vm()).is_empty(), "no mounts is a valid new VM");
    }

    #[test]
    fn reads_what_lima_resolved() {
        // From limactl 2.3.0, for a file with two mounts on `base: template:alpine`.
        let out = r#"{"cpus":1,"memory":"1536MiB","disk":"10GB","mounts":[{"location":"/home/dev/x","writable":true},{"location":"/home/dev","writable":false}]}"#;
        assert_eq!(
            Fields::from_resolved(&format!("{out}\n")).unwrap(),
            Fields {
                cpus: 1,
                memory_gib: 1.5,
                disk_gib: 10.0,
                mounts: vec![
                    MountField { location: "/home/dev/x".into(), writable: true },
                    MountField { location: "/home/dev".into(), writable: false },
                ],
            }
        );
        let bad = out.replace("1536MiB", "lots");
        assert_eq!(Fields::from_resolved(&bad).unwrap_err(), r#"`memory` is not a size: "lots""#);
        assert!(Fields::from_resolved("").is_err());
    }

    #[test]
    fn create_from_a_file_sets_only_what_changed() {
        let file = base();
        assert_eq!(create_expression(Some(&file), &file), None);
        let after = Fields { cpus: 6, ..base() };
        assert_eq!(create_expression(Some(&file), &after).unwrap(), ".cpus = 6");
        let after = Fields { mounts: vec![], ..base() };
        assert_eq!(create_expression(Some(&file), &after).unwrap(), ".mounts = []");
    }

    #[test]
    fn create_from_a_file_checks_only_what_changed() {
        let twice = MountField { location: "/a".into(), writable: false };
        let file = Fields { cpus: 2, memory_gib: 0.3, disk_gib: 0.5, mounts: vec![twice.clone(), twice] };
        assert!(check_create(Some(&file), &file).is_empty(), "Lima accepts it, so the form does");
        let fields =
            |after: &Fields| -> Vec<String> { check_create(Some(&file), after).into_iter().map(|e| e.field).collect() };
        assert_eq!(fields(&Fields { cpus: 0, ..file.clone() }), ["cpus"]);
        assert_eq!(fields(&Fields { memory_gib: 0.4, ..file.clone() }), ["memoryGib"]);
        assert_eq!(fields(&Fields { disk_gib: 0.6, ..file.clone() }), ["diskGib"]);
        let mut more = file.clone();
        more.mounts.push(MountField { location: "rel".into(), writable: false });
        assert_eq!(fields(&more), ["mounts.1", "mounts.2"]);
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
