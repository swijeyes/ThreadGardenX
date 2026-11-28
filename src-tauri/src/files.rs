//! File IO: size-capped reads, atomic writes, settings, recent files and
//! crash-recovery storage. Nothing in here ever returns a path to the UI.

use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::model::{self, Stack, MAX_STACK_FILE_BYTES};

pub const EXTENSION: &str = "threadgardenx";
pub const MAX_RECENT: usize = 10;
const MAX_SMALL_FILE_BYTES: u64 = 256 * 1024;

/// Read a file, refusing symlinks to special files, non-regular files and
/// anything larger than `cap` bytes (checked before reading, and enforced
/// again while reading in case the file grows).
pub fn read_capped(path: &Path, cap: u64) -> Result<Vec<u8>, AppError> {
    let meta = fs::metadata(path).map_err(|_| AppError::NotFound)?;
    if !meta.is_file() {
        return Err(AppError::NotAFile);
    }
    if meta.len() > cap {
        return Err(AppError::TooLarge);
    }
    let file = fs::File::open(path).map_err(|_| AppError::ReadFailed)?;
    let mut buf = Vec::with_capacity(usize::try_from(meta.len()).unwrap_or(0));
    file.take(cap.saturating_add(1))
        .read_to_end(&mut buf)
        .map_err(|_| AppError::ReadFailed)?;
    if buf.len() as u64 > cap {
        return Err(AppError::TooLarge);
    }
    Ok(buf)
}

/// Write `bytes` to `path` atomically: write a temp file in the same
/// directory, flush it to disk, then rename over the destination. A crash
/// mid-write leaves the old file intact.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), AppError> {
    let dir = path.parent().ok_or(AppError::WriteFailed)?;
    let mut tmp = tempfile::Builder::new()
        .prefix(".tgx-")
        .suffix(".tmp")
        .tempfile_in(dir)
        .map_err(|_| AppError::WriteFailed)?;
    tmp.write_all(bytes).map_err(|_| AppError::WriteFailed)?;
    tmp.as_file()
        .sync_all()
        .map_err(|_| AppError::WriteFailed)?;
    tmp.persist(path).map_err(|_| AppError::WriteFailed)?;
    Ok(())
}

/// Atomic write for user documents: keeps the permissions of the file being
/// replaced, or uses 0644 for a new file (the temp file starts as 0600).
pub fn write_document(path: &Path, bytes: &[u8]) -> Result<(), AppError> {
    let existing = fs::metadata(path).ok().map(|m| m.permissions());
    write_atomic(path, bytes)?;
    let perms = match existing {
        Some(p) => p,
        None => {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                fs::Permissions::from_mode(0o644)
            }
            #[cfg(not(unix))]
            {
                return Ok(());
            }
        }
    };
    let _ = fs::set_permissions(path, perms);
    Ok(())
}

pub fn read_stack(path: &Path) -> Result<Stack, AppError> {
    let bytes = read_capped(path, MAX_STACK_FILE_BYTES)?;
    model::parse_stack(&bytes).map_err(|e| AppError::Invalid(e.0))
}

pub fn serialize_stack(stack: &Stack) -> Result<Vec<u8>, AppError> {
    model::validate_stack(stack).map_err(|e| AppError::Invalid(e.0))?;
    // Always write the current format version (older files are upgraded on save).
    let mut current = stack.clone();
    current.schema_version = model::SCHEMA_VERSION;
    let bytes = serde_json::to_vec_pretty(&current).map_err(|_| AppError::WriteFailed)?;
    if bytes.len() as u64 > MAX_STACK_FILE_BYTES {
        return Err(AppError::TooLarge);
    }
    Ok(bytes)
}

pub fn write_stack(path: &Path, stack: &Stack) -> Result<(), AppError> {
    let bytes = serialize_stack(stack)?;
    write_document(path, &bytes)
}

/// Ensure the path ends with `.threadgardenx`.
pub fn with_extension(path: PathBuf) -> PathBuf {
    let has = path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case(EXTENSION));
    if has {
        path
    } else {
        let mut s = path.into_os_string();
        s.push(".");
        s.push(EXTENSION);
        PathBuf::from(s)
    }
}

pub fn has_stack_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case(EXTENSION))
}

/// A short, path-free name for the UI (file stem, control chars removed).
pub fn display_name(path: &Path) -> String {
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default();
    let clean: String = stem
        .chars()
        .filter(|c| !c.is_control() && !is_bidi_control(*c))
        .take(120)
        .collect();
    if clean.trim().is_empty() {
        "Untitled".into()
    } else {
        clean
    }
}

/// Unicode bidi embedding/override/isolate marks, which can make a name
/// display differently from what it is (e.g. a spoofed extension).
fn is_bidi_control(c: char) -> bool {
    matches!(c, '\u{200E}' | '\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}')
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Theme {
    Light,
    Dracula,
    Midnight,
    Dusk,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Layout {
    Classic,
    CardMap,
}

/// Look of the app's own buttons (not elements on pages).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ButtonStyle {
    #[default]
    Native,
    Gel,
    Glass,
}

/// Height of buttons and fields: 28, 34 or 44 px.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ControlSize {
    #[default]
    Compact,
    Roomy,
    Touch,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Settings {
    pub theme: Theme,
    pub layout: Layout,
    /// Added after the first 1.0.0 build; older settings files load with the default.
    #[serde(default)]
    pub button_style: ButtonStyle,
    #[serde(default)]
    pub control_size: ControlSize,
}

/// Rejects symlinks for files the app owns in its data directory, so a
/// planted link cannot redirect reads.
fn read_owned_file(path: &Path, cap: u64) -> Option<Vec<u8>> {
    let meta = fs::symlink_metadata(path).ok()?;
    if !meta.file_type().is_file() {
        return None;
    }
    read_capped(path, cap).ok()
}

pub fn load_settings(data_dir: &Path) -> Option<Settings> {
    let bytes = read_owned_file(&data_dir.join("settings.json"), MAX_SMALL_FILE_BYTES)?;
    serde_json::from_slice(&bytes).ok()
}

pub fn save_settings(data_dir: &Path, s: &Settings) -> Result<(), AppError> {
    fs::create_dir_all(data_dir).map_err(|_| AppError::WriteFailed)?;
    let bytes = serde_json::to_vec_pretty(s).map_err(|_| AppError::WriteFailed)?;
    write_atomic(&data_dir.join("settings.json"), &bytes)
}

// ---------------------------------------------------------------------------
// Recent files (paths stay in Rust; the UI gets opaque ids + display names)
// ---------------------------------------------------------------------------

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct RecentFile {
    paths: Vec<PathBuf>,
}

pub fn load_recent(data_dir: &Path) -> Vec<PathBuf> {
    read_owned_file(&data_dir.join("recent.json"), MAX_SMALL_FILE_BYTES)
        .and_then(|b| serde_json::from_slice::<RecentFile>(&b).ok())
        .map(|r| {
            r.paths
                .into_iter()
                .filter(|p| p.is_absolute() && has_stack_extension(p))
                .take(MAX_RECENT)
                .collect()
        })
        .unwrap_or_default()
}

pub fn push_recent(data_dir: &Path, path: &Path) -> Result<(), AppError> {
    let canonical = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let mut paths = load_recent(data_dir);
    paths.retain(|p| p != &canonical);
    paths.insert(0, canonical);
    paths.truncate(MAX_RECENT);
    fs::create_dir_all(data_dir).map_err(|_| AppError::WriteFailed)?;
    let bytes =
        serde_json::to_vec_pretty(&RecentFile { paths }).map_err(|_| AppError::WriteFailed)?;
    write_atomic(&data_dir.join("recent.json"), &bytes)
}

// ---------------------------------------------------------------------------
// Crash recovery
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct RecoveryMeta {
    pub saved_at: String,
    pub display_name: String,
}

fn recovery_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("recovery")
}

pub fn save_recovery(data_dir: &Path, stack: &Stack, meta: &RecoveryMeta) -> Result<(), AppError> {
    let dir = recovery_dir(data_dir);
    fs::create_dir_all(&dir).map_err(|_| AppError::WriteFailed)?;
    let bytes = serialize_stack(stack)?;
    write_atomic(&dir.join("recovery.threadgardenx"), &bytes)?;
    let meta = serde_json::to_vec(meta).map_err(|_| AppError::WriteFailed)?;
    write_atomic(&dir.join("recovery.json"), &meta)
}

pub fn load_recovery(data_dir: &Path) -> Option<(Stack, RecoveryMeta)> {
    let dir = recovery_dir(data_dir);
    let meta_bytes = read_owned_file(&dir.join("recovery.json"), MAX_SMALL_FILE_BYTES)?;
    let meta: RecoveryMeta = serde_json::from_slice(&meta_bytes).ok()?;
    let stack_bytes = read_owned_file(&dir.join("recovery.threadgardenx"), MAX_STACK_FILE_BYTES)?;
    let stack = model::parse_stack(&stack_bytes).ok()?;
    Some((stack, meta))
}

pub fn clear_recovery(data_dir: &Path) {
    let dir = recovery_dir(data_dir);
    let _ = fs::remove_file(dir.join("recovery.json"));
    let _ = fs::remove_file(dir.join("recovery.threadgardenx"));
}

// ---------------------------------------------------------------------------
// OS file-open arguments
// ---------------------------------------------------------------------------

/// Pick the first stack file from command-line arguments (Windows/Linux
/// double-click, or forwarded by the single-instance plugin). Arguments are
/// untrusted: only absolute-resolvable paths with our extension are kept;
/// the file itself is then validated like any other open.
pub fn stack_path_from_args<I: IntoIterator<Item = String>>(
    args: I,
    cwd: Option<&Path>,
) -> Option<PathBuf> {
    args.into_iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        // Never touch network paths from arguments: on Windows, reading a UNC
        // path can leak NTLM credentials to a remote server.
        .filter(|a| !a.starts_with("\\\\") && !a.starts_with("//"))
        .map(PathBuf::from)
        .find(|p| has_stack_extension(p))
        .map(|p| match (p.is_absolute(), cwd) {
            (false, Some(cwd)) => cwd.join(p),
            _ => p,
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extension_is_added_once() {
        assert_eq!(
            with_extension(PathBuf::from("/a/b")),
            PathBuf::from("/a/b.threadgardenx")
        );
        assert_eq!(
            with_extension(PathBuf::from("/a/b.ThreadGardenX")),
            PathBuf::from("/a/b.ThreadGardenX")
        );
    }

    #[test]
    fn display_name_hides_directories() {
        assert_eq!(
            display_name(Path::new("/secret/dir/My Stack.threadgardenx")),
            "My Stack"
        );
        assert_eq!(
            display_name(Path::new("/x/\u{7}.threadgardenx")),
            "Untitled"
        );
    }

    #[test]
    fn args_parsing() {
        let args = vec![
            "app".into(),
            "--flag".into(),
            "a.txt".into(),
            "s.threadgardenx".into(),
        ];
        assert_eq!(
            stack_path_from_args(args, Some(Path::new("/cwd"))),
            Some(PathBuf::from("/cwd/s.threadgardenx"))
        );
        assert_eq!(stack_path_from_args(vec!["app".to_string()], None), None);
        let unc = vec!["app".into(), r"\\evil\share\x.threadgardenx".into()];
        assert_eq!(stack_path_from_args(unc, None), None);
        let unc2 = vec!["app".into(), "//evil/share/x.threadgardenx".into()];
        assert_eq!(stack_path_from_args(unc2, None), None);
    }

    #[test]
    fn atomic_write_and_capped_read() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("x.bin");
        write_atomic(&p, b"hello").unwrap();
        write_atomic(&p, b"world!").unwrap();
        assert_eq!(read_capped(&p, 100).unwrap(), b"world!");
        assert_eq!(read_capped(&p, 3), Err(AppError::TooLarge));
        assert_eq!(read_capped(dir.path(), 100), Err(AppError::NotAFile));
        assert_eq!(
            read_capped(&dir.path().join("missing"), 100),
            Err(AppError::NotFound)
        );
        // No temp files are left behind.
        let leftovers = fs::read_dir(dir.path()).unwrap().count();
        assert_eq!(leftovers, 1);
    }

    #[test]
    fn settings_round_trip_and_reject_garbage() {
        let dir = tempfile::tempdir().unwrap();
        assert!(load_settings(dir.path()).is_none());
        let s = Settings {
            theme: Theme::Dusk,
            layout: Layout::CardMap,
            button_style: ButtonStyle::Gel,
            control_size: ControlSize::Touch,
        };
        save_settings(dir.path(), &s).unwrap();
        assert_eq!(load_settings(dir.path()), Some(s));
        fs::write(
            dir.path().join("settings.json"),
            br#"{"theme":"dusk","layout":"classic","x":1}"#,
        )
        .unwrap();
        assert!(load_settings(dir.path()).is_none());
        // Settings written by 1.0.0 (no button/size fields) still load, with defaults.
        fs::write(
            dir.path().join("settings.json"),
            br#"{"theme":"dusk","layout":"classic"}"#,
        )
        .unwrap();
        let old = load_settings(dir.path()).unwrap();
        assert_eq!(
            (old.button_style, old.control_size),
            (ButtonStyle::Native, ControlSize::Compact)
        );
        fs::write(
            dir.path().join("settings.json"),
            br#"{"theme":"dusk","layout":"classic","buttonStyle":"aqua"}"#,
        )
        .unwrap();
        assert!(load_settings(dir.path()).is_none());
    }

    #[cfg(unix)]
    #[test]
    fn documents_keep_or_get_readable_permissions() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("doc.threadgardenx");
        write_document(&p, b"a").unwrap();
        assert_eq!(
            fs::metadata(&p).unwrap().permissions().mode() & 0o777,
            0o644
        );
        fs::set_permissions(&p, fs::Permissions::from_mode(0o640)).unwrap();
        write_document(&p, b"b").unwrap();
        assert_eq!(
            fs::metadata(&p).unwrap().permissions().mode() & 0o777,
            0o640
        );
        // App-private files stay owner-only.
        let q = dir.path().join("settings.json");
        write_atomic(&q, b"{}").unwrap();
        assert_eq!(
            fs::metadata(&q).unwrap().permissions().mode() & 0o777,
            0o600
        );
    }

    #[cfg(unix)]
    #[test]
    fn owned_files_reject_symlinks() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("elsewhere.json");
        fs::write(&target, br#"{"theme":"dusk","layout":"classic"}"#).unwrap();
        std::os::unix::fs::symlink(&target, dir.path().join("settings.json")).unwrap();
        assert!(load_settings(dir.path()).is_none());
    }

    #[test]
    fn recent_list_dedupes_and_caps() {
        let dir = tempfile::tempdir().unwrap();
        for i in 0..15 {
            let p = dir.path().join(format!("s{i}.threadgardenx"));
            fs::write(&p, b"{}").unwrap();
            push_recent(dir.path(), &p).unwrap();
        }
        let p0 = dir.path().join("s3.threadgardenx");
        push_recent(dir.path(), &p0).unwrap();
        let list = load_recent(dir.path());
        assert_eq!(list.len(), MAX_RECENT);
        assert_eq!(display_name(&list[0]), "s3");
    }
}
