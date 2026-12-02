//! Instance names, checked the way Lima checks them before `limactl create`
//! is even run, so the form can say what is wrong as the user types.

/// `None` when `name` is a valid new instance name, otherwise why not.
pub fn check_new_name(name: &str, existing: &[&str]) -> Option<String> {
    if name.is_empty() {
        return Some("Enter a name.".into());
    }
    if name.len() > 50 {
        return Some("Use at most 50 characters.".into());
    }
    if !valid(name) {
        return Some(
            "Use letters, digits, and single '-', '_' or '.' between them.".into(),
        );
    }
    if existing.iter().any(|e| *e == name) {
        return Some(format!("An instance named {name} already exists."));
    }
    None
}

/// Lima's identifier rule: alphanumeric runs joined by single `.`, `_`, `-`.
fn valid(name: &str) -> bool {
    let mut prev_sep = true;
    for c in name.chars() {
        if c.is_ascii_alphanumeric() {
            prev_sep = false;
        } else if matches!(c, '.' | '_' | '-') {
            if prev_sep {
                return false;
            }
            prev_sep = true;
        } else {
            return false;
        }
    }
    !prev_sep
}

/// A free name based on `base`: `default`, then `default-2`, `default-3`, ...
pub fn suggest(base: &str, existing: &[&str]) -> String {
    if !existing.contains(&base) {
        return base.to_string();
    }
    (2..)
        .map(|n| format!("{base}-{n}"))
        .find(|candidate| !existing.contains(&candidate.as_str()))
        .expect("an unbounded range always yields a free name")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_lima_names() {
        for ok in ["default", "docker", "ubuntu-lts", "a.b_c-d", "x1"] {
            assert_eq!(check_new_name(ok, &[]), None, "{ok}");
        }
    }

    #[test]
    fn rejects_bad_names() {
        for bad in ["", "-a", "a-", "a--b", "a b", "a/b", "ä", ".x", "_x"] {
            assert!(check_new_name(bad, &[]).is_some(), "{bad}");
        }
        assert!(check_new_name(&"a".repeat(51), &[]).is_some());
    }

    #[test]
    fn rejects_existing() {
        let msg = check_new_name("default", &["default"]).unwrap();
        assert!(msg.contains("already exists"));
    }

    #[test]
    fn suggests_free_names() {
        assert_eq!(suggest("alpine", &[]), "alpine");
        assert_eq!(suggest("alpine", &["alpine"]), "alpine-2");
        assert_eq!(suggest("alpine", &["alpine", "alpine-2"]), "alpine-3");
    }
}
