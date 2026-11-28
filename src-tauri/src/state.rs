//! Managed application state. The current document path lives only here.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, TryLockError};

use tauri::menu::CheckMenuItem;
use tauri::Wry;

use crate::error::AppError;
use crate::media::MediaStore;

#[derive(Debug, Default)]
pub struct DocState {
    pub path: Option<PathBuf>,
    pub dirty: bool,
}

#[derive(Default)]
pub struct AppState {
    pub doc: Mutex<DocState>,
    /// A file the OS asked us to open (double-click, argv, single-instance
    /// forward). Consumed by `stack_open_pending`.
    pub pending_open: Mutex<Option<PathBuf>>,
    /// Serializes file operations (open / save / save-as / new) so they can
    /// never interleave, e.g. a save racing a save-as.
    pub file_op: Mutex<()>,
    pub layout_items: Mutex<Option<(CheckMenuItem<Wry>, CheckMenuItem<Wry>)>>,
    /// Audio/video available to the current document (see media.rs).
    pub media: Mutex<MediaStore>,
    /// Set while an "open external link?" prompt is showing (single flight).
    pub url_prompt: PromptGuard,
}

/// Allows one prompt at a time; extra requests are refused, not queued.
#[derive(Default)]
pub struct PromptGuard(AtomicBool);

pub struct PromptTicket<'a>(&'a AtomicBool);

impl PromptGuard {
    pub fn try_begin(&self) -> Option<PromptTicket<'_>> {
        self.0
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .ok()
            .map(|_| PromptTicket(&self.0))
    }
}

impl Drop for PromptTicket<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

/// Lock a mutex, recovering from poisoning (the protected data is plain
/// state that stays consistent even if a holder panicked).
pub fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Take the file-operation lock without waiting.
pub fn try_file_op(m: &Mutex<()>) -> Result<MutexGuard<'_, ()>, AppError> {
    match m.try_lock() {
        Ok(g) => Ok(g),
        Err(TryLockError::Poisoned(e)) => Ok(e.into_inner()),
        Err(TryLockError::WouldBlock) => Err(AppError::Busy),
    }
}

#[cfg(test)]
mod tests {
    use super::PromptGuard;

    #[test]
    fn prompt_guard_is_single_flight() {
        let g = PromptGuard::default();
        let t = g.try_begin();
        assert!(t.is_some());
        assert!(g.try_begin().is_none());
        drop(t);
        assert!(g.try_begin().is_some());
    }
}
