//! Byte sizes as Lima reports them (bytes) and as people read them (GiB).

pub const GIB: u64 = 1024 * 1024 * 1024;

/// "4 GiB", "1.5 GiB", "512 MiB". Whole numbers drop the decimal.
pub fn format_bytes(bytes: u64) -> String {
    const MIB: u64 = 1024 * 1024;
    if bytes == 0 {
        return "0".into();
    }
    let (value, unit) = if bytes >= GIB {
        (bytes as f64 / GIB as f64, "GiB")
    } else {
        (bytes as f64 / MIB as f64, "MiB")
    };
    if (value - value.round()).abs() < 0.05 {
        format!("{} {unit}", value.round() as u64)
    } else {
        format!("{value:.1} {unit}")
    }
}

/// Whole GiB, rounded to the nearest, for form fields.
pub fn bytes_to_gib(bytes: u64) -> f64 {
    let gib = bytes as f64 / GIB as f64;
    (gib * 10.0).round() / 10.0
}

/// A Lima size string for `--set`: `"4GiB"`, `"1.5GiB"`.
pub fn gib_string(gib: f64) -> String {
    if (gib - gib.round()).abs() < f64::EPSILON {
        format!("{}GiB", gib.round() as u64)
    } else {
        format!("{gib}GiB")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats() {
        assert_eq!(format_bytes(4 * GIB), "4 GiB");
        assert_eq!(format_bytes(100 * GIB), "100 GiB");
        assert_eq!(format_bytes(GIB + GIB / 2), "1.5 GiB");
        assert_eq!(format_bytes(512 * 1024 * 1024), "512 MiB");
        assert_eq!(format_bytes(0), "0");
    }

    #[test]
    fn gib() {
        assert_eq!(bytes_to_gib(4 * GIB), 4.0);
        assert_eq!(gib_string(8.0), "8GiB");
        assert_eq!(gib_string(1.5), "1.5GiB");
    }
}
