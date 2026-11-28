//! Remember the main window's size, position and maximized state between
//! launches. Stored in `window-state.json` in the app data dir. Values are
//! validated on load: sizes are clamped and a position that is no longer on
//! any connected display is dropped (the window is then centred).

use std::path::Path;

use serde::{Deserialize, Serialize};
use tauri::{Runtime, WebviewWindow};

use crate::error::AppError;
use crate::files;

pub const DEFAULT_W: f64 = 1280.0;
pub const DEFAULT_H: f64 = 820.0;
pub const MIN_W: f64 = 900.0;
pub const MIN_H: f64 = 600.0;
const MAX_DIM: f64 = 16_384.0;
/// How much of the title bar must be on a display for a position to count.
const GRAB_W: f64 = 120.0;
const GRAB_H: f64 = 24.0;
const FILE: &str = "window-state.json";

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct WindowState {
    pub width: f64,
    pub height: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub x: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub y: Option<f64>,
    #[serde(default)]
    pub maximized: bool,
}

impl Default for WindowState {
    fn default() -> Self {
        WindowState {
            width: DEFAULT_W,
            height: DEFAULT_H,
            x: None,
            y: None,
            maximized: false,
        }
    }
}

/// A display's work area in logical pixels: (x, y, width, height).
pub type Rect = (f64, f64, f64, f64);

fn finite_or(v: f64, d: f64) -> f64 {
    if v.is_finite() {
        v
    } else {
        d
    }
}

/// Make a loaded (untrusted, possibly stale) state safe to apply.
pub fn sanitize(s: WindowState, displays: &[Rect]) -> WindowState {
    let width = finite_or(s.width, DEFAULT_W).clamp(MIN_W, MAX_DIM);
    let height = finite_or(s.height, DEFAULT_H).clamp(MIN_H, MAX_DIM);
    let (x, y) = match (s.x, s.y) {
        (Some(x), Some(y)) if x.is_finite() && y.is_finite() => {
            // Keep the position only if part of the title bar is on a display.
            let visible = displays.iter().any(|&(dx, dy, dw, dh)| {
                x + GRAB_W > dx
                    && x < dx + dw - GRAB_W.min(dw) / 4.0
                    && y >= dy - 1.0
                    && y + GRAB_H <= dy + dh
            });
            if visible {
                (Some(x), Some(y))
            } else {
                (None, None)
            }
        }
        _ => (None, None),
    };
    // If the window would not fit on any display, fall back to the default size.
    let fits = displays.is_empty()
        || displays
            .iter()
            .any(|&(_, _, dw, dh)| width <= dw && height <= dh);
    let (width, height) = if fits {
        (width, height)
    } else {
        let (dw, dh) = displays
            .iter()
            .fold((0.0f64, 0.0f64), |(a, b), &(_, _, w, h)| {
                (a.max(w), b.max(h))
            });
        (width.min(dw).max(MIN_W), height.min(dh).max(MIN_H))
    };
    WindowState {
        width,
        height,
        x,
        y,
        maximized: s.maximized,
    }
}

pub fn load(data_dir: &Path) -> Option<WindowState> {
    let p = data_dir.join(FILE);
    let meta = std::fs::symlink_metadata(&p).ok()?;
    if !meta.file_type().is_file() {
        return None;
    }
    let bytes = files::read_capped(&p, 4096).ok()?;
    serde_json::from_slice(&bytes).ok()
}

pub fn save(data_dir: &Path, s: &WindowState) -> Result<(), AppError> {
    std::fs::create_dir_all(data_dir).map_err(|_| AppError::WriteFailed)?;
    let bytes = serde_json::to_vec_pretty(s).map_err(|_| AppError::WriteFailed)?;
    files::write_atomic(&data_dir.join(FILE), &bytes)
}

/// Logical work areas of all connected displays.
pub fn displays<R: Runtime>(app: &tauri::AppHandle<R>) -> Vec<Rect> {
    app.available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|m| {
            let f = m.scale_factor();
            let p = m.position().to_logical::<f64>(f);
            let s = m.size().to_logical::<f64>(f);
            (p.x, p.y, s.width, s.height)
        })
        .collect()
}

/// Read the window's current geometry. While maximized, the previously saved
/// normal size/position is kept so un-maximizing after relaunch restores it.
pub fn capture<R: Runtime>(
    w: &WebviewWindow<R>,
    previous: Option<WindowState>,
) -> Option<WindowState> {
    let maximized = w.is_maximized().unwrap_or(false);
    if w.is_minimized().unwrap_or(false) || w.is_fullscreen().unwrap_or(false) || maximized {
        let base = previous.unwrap_or_default();
        return Some(WindowState { maximized, ..base });
    }
    let f = w.scale_factor().ok()?;
    let size = w.inner_size().ok()?.to_logical::<f64>(f);
    let pos = w.outer_position().ok()?.to_logical::<f64>(f);
    Some(WindowState {
        width: size.width.round(),
        height: size.height.round(),
        x: Some(pos.x.round()),
        y: Some(pos.y.round()),
        maximized: false,
    })
}

/// Save the main window's geometry (best effort; errors are ignored).
pub fn persist<R: Runtime>(w: &WebviewWindow<R>, data_dir: &Path) {
    if let Some(s) = capture(w, load(data_dir)) {
        let _ = save(data_dir, &s);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Rect = (0.0, 0.0, 1728.0, 1117.0);

    #[test]
    fn keeps_a_valid_state() {
        let s = WindowState {
            width: 1400.0,
            height: 900.0,
            x: Some(100.0),
            y: Some(50.0),
            maximized: false,
        };
        assert_eq!(sanitize(s, &[SCREEN]), s);
    }

    #[test]
    fn clamps_tiny_huge_and_non_finite_sizes() {
        let s = sanitize(
            WindowState {
                width: 10.0,
                height: f64::NAN,
                ..Default::default()
            },
            &[SCREEN],
        );
        assert_eq!((s.width, s.height), (MIN_W, DEFAULT_H));
        let s = sanitize(
            WindowState {
                width: 1e9,
                height: 5000.0,
                ..Default::default()
            },
            &[SCREEN],
        );
        assert_eq!((s.width, s.height), (1728.0, 1117.0));
    }

    #[test]
    fn drops_positions_off_every_display() {
        let off = WindowState {
            x: Some(5000.0),
            y: Some(100.0),
            ..Default::default()
        };
        let s = sanitize(off, &[SCREEN]);
        assert_eq!((s.x, s.y), (None, None));
        // Still valid on a second display to the right.
        let s = sanitize(off, &[SCREEN, (1728.0, 0.0, 3840.0, 2160.0)]);
        assert_eq!((s.x, s.y), (Some(5000.0), Some(100.0)));
        // Title bar above the top of the screen is not reachable.
        let above = WindowState {
            x: Some(100.0),
            y: Some(-300.0),
            ..Default::default()
        };
        assert_eq!(sanitize(above, &[SCREEN]).y, None);
    }

    #[test]
    fn round_trips_through_disk_and_rejects_garbage() {
        let dir = tempfile::tempdir().unwrap();
        assert!(load(dir.path()).is_none());
        let s = WindowState {
            width: 1000.0,
            height: 700.0,
            x: Some(1.0),
            y: Some(2.0),
            maximized: true,
        };
        save(dir.path(), &s).unwrap();
        assert_eq!(load(dir.path()), Some(s));
        std::fs::write(dir.path().join(FILE), br#"{"width":1,"height":1,"evil":1}"#).unwrap();
        assert!(load(dir.path()).is_none());
    }
}
