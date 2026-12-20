//! Byte sizes as Lima reports them (bytes) and as people read them (GiB).

pub const GIB: u64 = 1024 * 1024 * 1024;

/// "4 GiB", "1.5 GiB", "512 MiB". Whole numbers drop the decimal.
pub fn format_bytes(bytes: u64) -> String {
    const MIB: u64 = 1024 * 1024;
    if bytes == 0 {
        return "0".into();
    }
    let (value, unit) =
        if bytes >= GIB { (bytes as f64 / GIB as f64, "GiB") } else { (bytes as f64 / MIB as f64, "MiB") };
    if (value - value.round()).abs() < 0.05 {
        format!("{} {unit}", value.round() as u64)
    } else {
        format!("{value:.1} {unit}")
    }
}

/// Bytes in a size from a Lima YAML file, read the way Lima reads it: every
/// unit is binary (`10GB`, `10G` and `10GiB` are the same), in any case, with
/// an optional space, and a bare number is bytes.
pub fn parse(size: &str) -> Option<u64> {
    let size = size.trim();
    let unit_at = size.find(|c: char| !(c.is_ascii_digit() || c == '.')).unwrap_or(size.len());
    let (number, unit) = size.split_at(unit_at);
    let power = match unit.trim_start().to_ascii_lowercase().as_str() {
        "" | "b" => 0,
        "k" | "kb" | "kib" => 1,
        "m" | "mb" | "mib" => 2,
        "g" | "gb" | "gib" => 3,
        "t" | "tb" | "tib" => 4,
        "p" | "pb" | "pib" => 5,
        _ => return None,
    };
    Some((number.parse::<f64>().ok()? * 1024f64.powi(power)) as u64)
}

/// Whole GiB, rounded to the nearest, for form fields.
pub fn bytes_to_gib(bytes: u64) -> f64 {
    let gib = bytes as f64 / GIB as f64;
    (gib * 10.0).round() / 10.0
}

/// A Lima size string for `--set`: `"4GiB"`, `"1.5GiB"`.
pub fn gib_string(gib: f64) -> String {
    if (gib - gib.round()).abs() < f64::EPSILON { format!("{}GiB", gib.round() as u64) } else { format!("{gib}GiB") }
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

    /// The sizes are what `limactl list` reported for VMs made with these strings.
    #[test]
    fn parses_sizes_as_lima_does() {
        for (text, bytes) in [
            ("4GiB", 4 * GIB),
            ("1536MiB", 1_610_612_736),
            ("1.5G", 1_610_612_736),
            ("10GB", 10_737_418_240),
            ("10 gib", 10_737_418_240),
            ("3g", 3_221_225_472),
            ("256MiB", 268_435_456),
            ("1073741824", 1_073_741_824),
        ] {
            assert_eq!(parse(text), Some(bytes), "{text}");
        }
        for text in ["", "GiB", "lots", "4XB", "1.2.3G"] {
            assert_eq!(parse(text), None, "{text}");
        }
    }

    #[test]
    fn gib() {
        assert_eq!(bytes_to_gib(4 * GIB), 4.0);
        assert_eq!(gib_string(8.0), "8GiB");
        assert_eq!(gib_string(1.5), "1.5GiB");
    }
}
