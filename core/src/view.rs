//! How big the window's contents are drawn: the zoom level and the sidebar's
//! width. Both are saved in the settings and applied at launch.

use serde::Deserialize;

/// The zoom levels, smallest first. Zoom In and Zoom Out move between them.
pub const ZOOM_STEPS: [f64; 7] = [0.75, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75];

/// The level a new install starts at, and the one Reset Zoom returns to.
pub const DEFAULT_ZOOM: f64 = 1.25;

/// The sidebar's width in CSS px (before zoom).
pub const SIDEBAR_DEFAULT: f64 = 232.0;
pub const SIDEBAR_MIN: f64 = 180.0;
pub const SIDEBAR_MAX: f64 = 400.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Zoom {
    In,
    Out,
    Reset,
}

/// The step nearest to `level`, so a hand-edited settings file still zooms
/// along the steps.
fn nearest(level: f64) -> usize {
    let mut best = 0;
    for (i, s) in ZOOM_STEPS.iter().enumerate() {
        if (s - level).abs() < (ZOOM_STEPS[best] - level).abs() {
            best = i;
        }
    }
    best
}

/// The level after a zoom command. At either end, In or Out keeps the level.
pub fn zoom(level: f64, z: Zoom) -> f64 {
    let i = nearest(level);
    match z {
        Zoom::In => ZOOM_STEPS[(i + 1).min(ZOOM_STEPS.len() - 1)],
        Zoom::Out => ZOOM_STEPS[i.saturating_sub(1)],
        Zoom::Reset => DEFAULT_ZOOM,
    }
}

/// A saved level as one of the steps (the default if it is not a number).
pub fn normalize_zoom(level: f64) -> f64 {
    if level.is_finite() { ZOOM_STEPS[nearest(level)] } else { DEFAULT_ZOOM }
}

/// Whether Zoom In and Zoom Out can still change `level`.
pub fn can_zoom(level: f64) -> (bool, bool) {
    let i = nearest(level);
    (i + 1 < ZOOM_STEPS.len(), i > 0)
}

/// A sidebar width inside its limits, in whole CSS px.
pub fn clamp_sidebar(width: f64) -> f64 {
    if width.is_finite() { width.round().clamp(SIDEBAR_MIN, SIDEBAR_MAX) } else { SIDEBAR_DEFAULT }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zooms_along_the_steps() {
        assert_eq!(zoom(1.25, Zoom::In), 1.5);
        assert_eq!(zoom(1.25, Zoom::Out), 1.1);
        assert_eq!(zoom(1.0, Zoom::Out), 0.9);
        assert_eq!(zoom(0.9, Zoom::In), 1.0);
    }

    #[test]
    fn stops_at_the_ends() {
        assert_eq!(zoom(1.75, Zoom::In), 1.75);
        assert_eq!(zoom(0.75, Zoom::Out), 0.75);
        assert_eq!(can_zoom(1.75), (false, true));
        assert_eq!(can_zoom(0.75), (true, false));
        assert_eq!(can_zoom(1.25), (true, true));
    }

    #[test]
    fn reset_returns_to_the_default_not_100() {
        assert_eq!(zoom(0.75, Zoom::Reset), 1.25);
        assert_eq!(zoom(1.75, Zoom::Reset), 1.25);
    }

    #[test]
    fn odd_levels_snap_to_a_step() {
        assert_eq!(normalize_zoom(1.3), 1.25);
        assert_eq!(normalize_zoom(9.0), 1.75);
        assert_eq!(normalize_zoom(0.1), 0.75);
        assert_eq!(normalize_zoom(f64::NAN), 1.25);
        assert_eq!(zoom(1.3, Zoom::In), 1.5);
    }

    #[test]
    fn sidebar_width_stays_in_its_limits() {
        assert_eq!(clamp_sidebar(100.0), 180.0);
        assert_eq!(clamp_sidebar(1000.0), 400.0);
        assert_eq!(clamp_sidebar(250.4), 250.0);
        assert_eq!(clamp_sidebar(f64::INFINITY), 232.0);
    }
}
