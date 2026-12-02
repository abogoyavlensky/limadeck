//! The `limactl --version` check.

use std::fmt;

/// The oldest Lima LimaDeck supports. `limactl list --json` and
/// `limactl edit --set` behave as the app expects from 2.0 on.
pub const MIN_LIMA: Version = Version { major: 2, minor: 0, patch: 0 };

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Version {
    pub major: u32,
    pub minor: u32,
    pub patch: u32,
}

impl fmt::Display for Version {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}.{}.{}", self.major, self.minor, self.patch)
    }
}

/// Parses `limactl version 2.3.0` (or a bare `2.3.0`, `v2.3.0-beta.1`,
/// `2.3.0-12-gabcdef`). Pre-release and build suffixes are ignored.
pub fn parse(output: &str) -> Option<Version> {
    let word = output
        .split_whitespace()
        .find(|w| w.trim_start_matches('v').starts_with(|c: char| c.is_ascii_digit()))?;
    let core = word.trim_start_matches('v');
    let core = core.split(['-', '+']).next()?;
    let mut parts = core.split('.').map(|p| p.parse::<u32>());
    let major = parts.next()?.ok()?;
    let minor = parts.next().unwrap_or(Ok(0)).ok()?;
    let patch = parts.next().unwrap_or(Ok(0)).ok()?;
    Some(Version { major, minor, patch })
}

pub fn supported(v: Version) -> bool {
    v >= MIN_LIMA
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_limactl_output() {
        let v = parse("limactl version 2.3.0\n").unwrap();
        assert_eq!(v, Version { major: 2, minor: 3, patch: 0 });
        assert_eq!(v.to_string(), "2.3.0");
    }

    #[test]
    fn parses_suffixes() {
        assert_eq!(parse("limactl version v2.1.0-beta.1").unwrap().minor, 1);
        assert_eq!(parse("limactl version 2.0.1-12-gabc").unwrap().patch, 1);
        assert_eq!(parse("1.2").unwrap(), Version { major: 1, minor: 2, patch: 0 });
        assert!(parse("limactl version").is_none());
        assert!(parse("").is_none());
    }

    #[test]
    fn minimum() {
        assert!(supported(parse("2.0.0").unwrap()));
        assert!(supported(parse("2.3.0").unwrap()));
        assert!(!supported(parse("1.2.1").unwrap()));
    }
}
