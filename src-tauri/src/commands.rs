//! IPC commands. Contract: docs/IPC.md and src/shared/ipc.ts.
//!
//! Rules enforced here:
//! - The web view never supplies or receives a file path. Paths come from
//!   native dialogs or OS file-open events and are kept in `AppState`.
//! - Every argument is deserialized with `deny_unknown_fields` and validated.
//! - Errors are short, safe strings (see `error.rs`).
//! - File operations are serialized by `AppState::file_op`.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

use crate::error::AppError;
use crate::files::{self, Layout, RecoveryMeta, Settings};
use crate::media::{self, ImportedMedia};
use crate::model::{self, Stack};
use crate::state::{lock, try_file_op, AppState};
use crate::{menu, package, timeutil, urlcheck};

type CmdResult<T> = Result<T, String>;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedStack {
    pub stack: Stack,
    pub display_name: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedInfo {
    pub display_name: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentEntry {
    pub id: String,
    pub display_name: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryInfo {
    pub stack: Stack,
    pub display_name: String,
    pub saved_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct DocStateArgs {
    pub dirty: bool,
}

fn data_dir(app: &AppHandle) -> Result<PathBuf, AppError> {
    app.path().app_data_dir().map_err(|_| AppError::Internal)
}

pub fn update_title(app: &AppHandle) {
    let state = app.state::<AppState>();
    let doc = lock(&state.doc);
    let name = doc
        .path
        .as_deref()
        .map(files::display_name)
        .unwrap_or_else(|| "Untitled".into());
    let title = format!(
        "{}{} — ThreadGardenX",
        name,
        if doc.dirty { " •" } else { "" }
    );
    drop(doc);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_title(&title);
    }
}

/// Ask before discarding unsaved changes. Returns true to proceed.
pub fn confirm_discard(app: &AppHandle) -> bool {
    let dirty = lock(&app.state::<AppState>().doc).dirty;
    if !dirty {
        return true;
    }
    let mut d = app
        .dialog()
        .message("You have unsaved changes. Discard them?")
        .title("Unsaved changes")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Discard".into(),
            "Cancel".into(),
        ));
    if let Some(w) = app.get_webview_window("main") {
        d = d.parent(&w);
    }
    d.blocking_show()
}

/// Where the current document's media live, and the staging folder used
/// while opening a packaged garden.
pub fn media_dirs(app: &AppHandle) -> Result<(PathBuf, PathBuf), AppError> {
    let d = data_dir(app)?;
    Ok((d.join("media-session"), d.join("media-staging")))
}

fn open_path(app: &AppHandle, path: &Path) -> Result<OpenedStack, AppError> {
    let (session, staging) = media_dirs(app)?;
    let state = app.state::<AppState>();
    let stack = if package::is_package(path) {
        let result = package::read(path, &staging);
        let (stack, entries) = match result {
            Ok(r) => r,
            Err(e) => {
                let _ = std::fs::remove_dir_all(&staging);
                return Err(e);
            }
        };
        lock(&state.media).commit(&staging, &session, entries)?;
        stack
    } else {
        let stack = files::read_stack(path)?;
        lock(&state.media).reset(&session)?;
        stack
    };
    let display_name = files::display_name(path);
    {
        let state = app.state::<AppState>();
        let mut doc = lock(&state.doc);
        doc.path = Some(path.to_path_buf());
        doc.dirty = false;
    }
    if let Ok(dir) = data_dir(app) {
        let _ = files::push_recent(&dir, path);
    }
    update_title(app);
    Ok(OpenedStack {
        stack,
        display_name,
    })
}

fn pick_save_path(app: &AppHandle, suggested: &str) -> Option<PathBuf> {
    let safe: String = suggested
        .chars()
        .filter(|c| {
            !c.is_control() && !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        })
        .take(100)
        .collect();
    let name = if safe.trim().is_empty() {
        "Untitled".to_string()
    } else {
        safe
    };
    let mut d = app
        .dialog()
        .file()
        .add_filter("ThreadGardenX Garden", &[files::EXTENSION])
        .set_file_name(format!("{name}.{}", files::EXTENSION));
    if let Some(w) = app.get_webview_window("main") {
        d = d.set_parent(&w);
    }
    d.blocking_save_file()
        .and_then(|p| p.into_path().ok())
        .map(files::with_extension)
}

fn save_to(app: &AppHandle, path: PathBuf, stack: &Stack) -> Result<SavedInfo, AppError> {
    // Gardens with audio/video are saved as a package (zip); others as JSON.
    if stack.media.is_empty() {
        files::write_stack(&path, stack)?;
    } else {
        let state = app.state::<AppState>();
        let store = lock(&state.media);
        package::write(&path, stack, &store)?;
    }
    let display_name = files::display_name(&path);
    {
        let state = app.state::<AppState>();
        let mut doc = lock(&state.doc);
        doc.path = Some(path.clone());
        doc.dirty = false;
    }
    if let Ok(dir) = data_dir(app) {
        let _ = files::push_recent(&dir, &path);
        files::clear_recovery(&dir);
    }
    update_title(app);
    Ok(SavedInfo { display_name })
}

fn validated(stack: Stack) -> Result<Stack, AppError> {
    model::validate_stack(&stack).map_err(|e| AppError::Invalid(e.0))?;
    Ok(stack)
}

#[tauri::command]
pub async fn stack_new(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CmdResult<Option<OpenedStack>> {
    let _op = try_file_op(&state.file_op)?;
    if !confirm_discard(&app) {
        return Ok(None);
    }
    {
        let mut doc = lock(&state.doc);
        doc.path = None;
        doc.dirty = false;
    }
    let (session, _) = media_dirs(&app)?;
    lock(&state.media).reset(&session)?;
    update_title(&app);
    Ok(Some(OpenedStack {
        stack: model::new_stack(timeutil::new_id(), timeutil::now_iso()),
        display_name: "Untitled".into(),
    }))
}

#[tauri::command]
pub async fn stack_open(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CmdResult<Option<OpenedStack>> {
    let _op = try_file_op(&state.file_op)?;
    if !confirm_discard(&app) {
        return Ok(None);
    }
    let mut d = app
        .dialog()
        .file()
        .add_filter("ThreadGardenX Garden", &[files::EXTENSION]);
    if let Some(w) = app.get_webview_window("main") {
        d = d.set_parent(&w);
    }
    let Some(path) = d.blocking_pick_file().and_then(|p| p.into_path().ok()) else {
        return Ok(None);
    };
    Ok(Some(open_path(&app, &path)?))
}

#[tauri::command]
pub async fn stack_open_recent(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> CmdResult<Option<OpenedStack>> {
    let _op = try_file_op(&state.file_op)?;
    let index: usize = id
        .strip_prefix('r')
        .and_then(|n| n.parse().ok())
        .filter(|n| *n < files::MAX_RECENT)
        .ok_or(AppError::NotFound)?;
    let dir = data_dir(&app)?;
    let path = files::load_recent(&dir)
        .get(index)
        .cloned()
        .ok_or(AppError::NotFound)?;
    if !confirm_discard(&app) {
        return Ok(None);
    }
    Ok(Some(open_path(&app, &path)?))
}

#[tauri::command]
pub async fn stack_open_pending(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CmdResult<Option<OpenedStack>> {
    let _op = try_file_op(&state.file_op)?;
    let Some(path) = lock(&state.pending_open).take() else {
        return Ok(None);
    };
    if !confirm_discard(&app) {
        return Ok(None);
    }
    Ok(Some(open_path(&app, &path)?))
}

#[tauri::command]
pub async fn stack_save(
    app: AppHandle,
    state: State<'_, AppState>,
    stack: Stack,
) -> CmdResult<Option<SavedInfo>> {
    let _op = try_file_op(&state.file_op)?;
    let stack = validated(stack)?;
    let current = lock(&state.doc).path.clone();
    let path = match current {
        Some(p) => p,
        None => match pick_save_path(&app, &stack.name) {
            Some(p) => p,
            None => return Ok(None),
        },
    };
    Ok(Some(save_to(&app, path, &stack)?))
}

#[tauri::command]
pub async fn stack_save_as(
    app: AppHandle,
    state: State<'_, AppState>,
    stack: Stack,
) -> CmdResult<Option<SavedInfo>> {
    let _op = try_file_op(&state.file_op)?;
    let stack = validated(stack)?;
    let Some(path) = pick_save_path(&app, &stack.name) else {
        return Ok(None);
    };
    Ok(Some(save_to(&app, path, &stack)?))
}

#[tauri::command]
pub async fn recent_list(app: AppHandle) -> CmdResult<Vec<RecentEntry>> {
    let dir = data_dir(&app)?;
    Ok(files::load_recent(&dir)
        .iter()
        .enumerate()
        .map(|(i, p)| RecentEntry {
            id: format!("r{i}"),
            display_name: files::display_name(p),
        })
        .collect())
}

#[tauri::command]
pub async fn recovery_check(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CmdResult<Option<RecoveryInfo>> {
    let dir = data_dir(&app)?;
    Ok(files::load_recovery(&dir).map(|(stack, meta)| {
        // Media of the crashed session are still in the session folder.
        lock(&state.media).adopt_existing(&stack.media);
        RecoveryInfo {
            stack,
            display_name: meta.display_name,
            saved_at: meta.saved_at,
        }
    }))
}

/// Import a video or audio file chosen in a native open dialog.
#[tauri::command]
pub async fn media_import(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CmdResult<Option<ImportedMedia>> {
    let mut d = app
        .dialog()
        .file()
        .set_title("Choose a video or audio file")
        .add_filter("Video and audio", &media::MEDIA_EXTENSIONS);
    if let Some(w) = app.get_webview_window("main") {
        d = d.set_parent(&w);
    }
    let Some(path) = d.blocking_pick_file().and_then(|p| p.into_path().ok()) else {
        return Ok(None);
    };
    Ok(Some(lock(&state.media).import_file(&path)?))
}

/// Import media bytes dropped onto a page (raw IPC body, name in a header).
#[tauri::command]
pub async fn media_import_bytes(
    state: State<'_, AppState>,
    request: tauri::ipc::Request<'_>,
) -> CmdResult<ImportedMedia> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::UnsupportedMedia.into());
    };
    let name = request
        .headers()
        .get("x-tgx-name")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .unwrap_or_default();
    Ok(lock(&state.media).import_bytes(bytes, &name)?)
}

/// Decode `%XX` escapes (from encodeURIComponent); invalid input is kept as-is.
pub fn percent_decode(s: &str) -> String {
    fn hex(c: u8) -> Option<u8> {
        (c as char).to_digit(16).and_then(|d| u8::try_from(d).ok())
    }
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let (Some(h), Some(l)) = (hex(b[i + 1]), hex(b[i + 2])) {
                out.push(h << 4 | l);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[tauri::command]
pub async fn recovery_save(app: AppHandle, stack: Stack) -> CmdResult<()> {
    let stack = validated(stack)?;
    let dir = data_dir(&app)?;
    let display_name = {
        let state = app.state::<AppState>();
        let doc = lock(&state.doc);
        doc.path
            .as_deref()
            .map(files::display_name)
            .unwrap_or_else(|| "Untitled".into())
    };
    let meta = RecoveryMeta {
        saved_at: timeutil::now_iso(),
        display_name,
    };
    files::save_recovery(&dir, &stack, &meta)?;
    Ok(())
}

#[tauri::command]
pub async fn recovery_clear(app: AppHandle) -> CmdResult<()> {
    let dir = data_dir(&app)?;
    files::clear_recovery(&dir);
    Ok(())
}

#[tauri::command]
pub async fn settings_get(app: AppHandle) -> CmdResult<Option<Settings>> {
    let dir = data_dir(&app)?;
    let s = files::load_settings(&dir);
    if let Some(s) = s {
        menu::set_layout_checks(&app, s.layout);
    }
    Ok(s)
}

#[tauri::command]
pub async fn settings_set(app: AppHandle, settings: Settings) -> CmdResult<Settings> {
    let dir = data_dir(&app)?;
    files::save_settings(&dir, &settings)?;
    menu::set_layout_checks(&app, settings.layout);
    Ok(settings)
}

/// Open an external link after validating it and asking the user in a
/// native dialog that shows the full URL. Returns whether it was opened.
#[tauri::command]
pub async fn url_open(app: AppHandle, state: State<'_, AppState>, url: String) -> CmdResult<bool> {
    let parsed = urlcheck::parse_web_url(&url).ok_or(AppError::InvalidUrl)?;
    // One prompt at a time; further requests while it is open are dropped.
    let Some(_ticket) = state.url_prompt.try_begin() else {
        return Ok(false);
    };
    let shown = parsed.as_str().to_string();
    let mut d = app
        .dialog()
        .message(format!(
            "This garden wants to open a web page:\n\n{shown}\n\nOpen it in your browser?"
        ))
        .title("Open external link?")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Open".into(),
            "Cancel".into(),
        ));
    if let Some(w) = app.get_webview_window("main") {
        d = d.parent(&w);
    }
    if !d.blocking_show() {
        return Ok(false);
    }
    tauri_plugin_opener::open_url(shown, None::<&str>).map_err(|_| AppError::Internal)?;
    Ok(true)
}

#[tauri::command]
pub async fn doc_set_state(
    app: AppHandle,
    state: State<'_, AppState>,
    args: DocStateArgs,
) -> CmdResult<()> {
    lock(&state.doc).dirty = args.dirty;
    update_title(&app);
    Ok(())
}

pub fn layout_from_menu_id(id: &str) -> Option<Layout> {
    match id {
        "view.layout.classic" => Some(Layout::Classic),
        "view.layout.cardMap" => Some(Layout::CardMap),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn percent_decoding() {
        assert_eq!(
            super::percent_decode("my%20song%E2%9C%93.mp3"),
            "my song\u{2713}.mp3"
        );
        assert_eq!(super::percent_decode("100%"), "100%");
        assert_eq!(super::percent_decode("%zz%4"), "%zz%4");
        assert_eq!(super::percent_decode("é%41"), "éA");
    }
}
