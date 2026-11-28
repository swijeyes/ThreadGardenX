//! Audio and video: format detection, the session media store, and the
//! `tgxmedia:` protocol that streams media to the web view.
//!
//! Media bytes never travel through IPC as text. Imported or unpacked media
//! files live in `<app data>/media-session/<id>`; the web view plays them via
//! `tgxmedia://localhost/<id>` (Windows: `http://tgxmedia.localhost/<id>`),
//! which serves only ids registered in this session, with HTTP range support
//! so long videos can be scrubbed without loading them into memory.

use std::collections::HashMap;
use std::fs;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::model::is_valid_id;

pub const MAX_MEDIA_BYTES: u64 = 512 * 1024 * 1024;
/// Drag-and-drop goes through the web view's memory, so it has a lower cap.
pub const MAX_DROP_BYTES: u64 = 200 * 1024 * 1024;
pub const MAX_MEDIA_FILES: usize = 64;
pub const MAX_PACKAGE_BYTES: u64 = 2 * 1024 * 1024 * 1024;
pub const MAX_MEDIA_NAME: usize = 200;
/// Largest response for an open-ended range request (players ask for more).
const CHUNK: u64 = 8 * 1024 * 1024;

pub const MEDIA_MIMES: [&str; 10] = [
    "video/mp4",
    "video/quicktime",
    "video/webm",
    "video/ogg",
    "audio/mpeg",
    "audio/mp4",
    "audio/aac",
    "audio/wav",
    "audio/webm",
    "audio/ogg",
];

/// File-name extensions offered in the import dialog.
pub const MEDIA_EXTENSIONS: [&str; 12] = [
    "mp4", "m4v", "mov", "qt", "webm", "ogv", "mp3", "m4a", "aac", "wav", "ogg", "oga",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MediaKind {
    Audio,
    Video,
}

pub fn kind_of_mime(mime: &str) -> Option<MediaKind> {
    if !MEDIA_MIMES.contains(&mime) {
        return None;
    }
    Some(if mime.starts_with("video/") {
        MediaKind::Video
    } else {
        MediaKind::Audio
    })
}

/// Identify a media file from its first bytes. Never trusts the file name.
pub fn sniff(b: &[u8]) -> Option<&'static str> {
    // ISO base media (MP4, M4A, MOV with an ftyp box).
    if b.len() >= 12 && &b[4..8] == b"ftyp" {
        return match &b[8..12] {
            b"qt  " => Some("video/quicktime"),
            b"M4A " | b"M4B " | b"F4A " | b"F4B " => Some("audio/mp4"),
            // Still images in the same container family are not media.
            b"heic" | b"heix" | b"hevc" | b"heim" | b"heis" | b"mif1" | b"msf1" | b"avif"
            | b"avis" | b"crx " => None,
            _ => Some("video/mp4"),
        };
    }
    // Older QuickTime files start with another top-level atom.
    if b.len() >= 8
        && matches!(
            &b[4..8],
            b"moov" | b"mdat" | b"wide" | b"free" | b"skip" | b"pnot"
        )
    {
        return Some("video/quicktime");
    }
    if b.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]) {
        // WebM/Matroska: treated as video (an audio-only file plays fine in a video player).
        return Some("video/webm");
    }
    if b.starts_with(b"OggS") {
        return Some(if contains(b, b"\x80theora") {
            "video/ogg"
        } else {
            "audio/ogg"
        });
    }
    if b.len() >= 12 && &b[0..4] == b"RIFF" && &b[8..12] == b"WAVE" {
        return Some("audio/wav");
    }
    if b.starts_with(b"ID3") {
        return Some("audio/mpeg");
    }
    if b.len() >= 2 && b[0] == 0xff && (b[1] & 0xe0) == 0xe0 {
        let layer = (b[1] >> 1) & 0x03;
        if layer == 0 && (b[1] & 0xf6) == 0xf0 {
            return Some("audio/aac"); // ADTS
        }
        if layer != 0 && (b[1] >> 3) & 0x03 != 0x01 {
            return Some("audio/mpeg");
        }
    }
    None
}

fn contains(hay: &[u8], needle: &[u8]) -> bool {
    hay.windows(needle.len()).any(|w| w == needle)
}

/// Metadata the UI stores in the garden (bytes stay in the store/package).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct MediaInfo {
    pub mime: String,
    pub kind: MediaKind,
    pub name: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedMedia {
    pub id: String,
    #[serde(flatten)]
    pub info: MediaInfo,
}

#[derive(Debug, Clone)]
pub struct MediaEntry {
    pub mime: String,
    pub path: PathBuf,
    pub size: u64,
}

/// Media available to the current document.
#[derive(Debug, Default)]
pub struct MediaStore {
    dir: Option<PathBuf>,
    entries: HashMap<String, MediaEntry>,
}

pub fn clean_name(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or("");
    let s: String = base
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '\u{200E}' | '\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}'))
        .take(MAX_MEDIA_NAME)
        .collect();
    if s.trim().is_empty() {
        "Media".into()
    } else {
        s
    }
}

fn read_head(path: &Path) -> Result<Vec<u8>, AppError> {
    let mut f = fs::File::open(path).map_err(|_| AppError::ReadFailed)?;
    let mut head = vec![0u8; 4096];
    let mut n = 0;
    while n < head.len() {
        match f.read(&mut head[n..]) {
            Ok(0) => break,
            Ok(k) => n += k,
            Err(_) => return Err(AppError::ReadFailed),
        }
    }
    head.truncate(n);
    Ok(head)
}

impl MediaStore {
    pub fn dir(&self) -> Option<&Path> {
        self.dir.as_deref()
    }

    /// Use `dir` without deleting it (crash recovery keeps the old session's files).
    pub fn use_dir(&mut self, dir: &Path) {
        self.dir = Some(dir.to_path_buf());
        self.entries.clear();
    }

    /// Use `dir` for this session's media, deleting anything already there.
    pub fn reset(&mut self, dir: &Path) -> Result<(), AppError> {
        if fs::symlink_metadata(dir).is_ok() {
            fs::remove_dir_all(dir).map_err(|_| AppError::WriteFailed)?;
        }
        fs::create_dir_all(dir).map_err(|_| AppError::WriteFailed)?;
        self.dir = Some(dir.to_path_buf());
        self.entries.clear();
        Ok(())
    }

    /// Forget all media and delete the session folder.
    pub fn wipe(&mut self) {
        if let Some(d) = &self.dir {
            let _ = fs::remove_dir_all(d);
        }
        self.entries.clear();
    }

    /// Replace the store with a fully prepared staging folder (atomic swap,
    /// so a failed open never destroys the current document's media).
    pub fn commit(
        &mut self,
        staging: &Path,
        dir: &Path,
        entries: HashMap<String, MediaEntry>,
    ) -> Result<(), AppError> {
        if fs::symlink_metadata(dir).is_ok() {
            fs::remove_dir_all(dir).map_err(|_| AppError::WriteFailed)?;
        }
        fs::rename(staging, dir).map_err(|_| AppError::WriteFailed)?;
        self.dir = Some(dir.to_path_buf());
        self.entries = entries
            .into_iter()
            .map(|(id, e)| {
                let path = dir.join(&id);
                (id, MediaEntry { path, ..e })
            })
            .collect();
        Ok(())
    }

    pub fn get(&self, id: &str) -> Option<&MediaEntry> {
        self.entries.get(id)
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    fn ensure_dir(&self) -> Result<&Path, AppError> {
        let d = self.dir.as_deref().ok_or(AppError::Internal)?;
        fs::create_dir_all(d).map_err(|_| AppError::WriteFailed)?;
        Ok(d)
    }

    fn check_room(&self) -> Result<(), AppError> {
        if self.entries.len() >= MAX_MEDIA_FILES {
            return Err(AppError::Invalid(
                "a garden can hold at most 64 media files".into(),
            ));
        }
        Ok(())
    }

    /// Copy a media file chosen in the native dialog into the store.
    pub fn import_file(&mut self, src: &Path) -> Result<ImportedMedia, AppError> {
        self.check_room()?;
        let meta = fs::metadata(src).map_err(|_| AppError::NotFound)?;
        if !meta.is_file() {
            return Err(AppError::NotAFile);
        }
        if meta.len() > MAX_MEDIA_BYTES {
            return Err(AppError::MediaTooLarge);
        }
        let mime = sniff(&read_head(src)?).ok_or(AppError::UnsupportedMedia)?;
        let id = crate::timeutil::new_id_with("med");
        let dest = self.ensure_dir()?.join(&id);
        let mut input = fs::File::open(src)
            .map_err(|_| AppError::ReadFailed)?
            .take(MAX_MEDIA_BYTES + 1);
        let mut out = fs::File::create(&dest).map_err(|_| AppError::WriteFailed)?;
        let copied = std::io::copy(&mut input, &mut out).map_err(|_| AppError::WriteFailed)?;
        if copied > MAX_MEDIA_BYTES {
            let _ = fs::remove_file(&dest);
            return Err(AppError::MediaTooLarge);
        }
        let name = clean_name(
            &src.file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default(),
        );
        Ok(self.add(id, mime, dest, copied, name))
    }

    /// Store media bytes dropped onto a page.
    pub fn import_bytes(&mut self, bytes: &[u8], name: &str) -> Result<ImportedMedia, AppError> {
        self.check_room()?;
        if bytes.len() as u64 > MAX_DROP_BYTES {
            return Err(AppError::MediaTooLarge);
        }
        let mime = sniff(&bytes[..bytes.len().min(4096)]).ok_or(AppError::UnsupportedMedia)?;
        let id = crate::timeutil::new_id_with("med");
        let dest = self.ensure_dir()?.join(&id);
        let mut out = fs::File::create(&dest).map_err(|_| AppError::WriteFailed)?;
        out.write_all(bytes).map_err(|_| AppError::WriteFailed)?;
        Ok(self.add(id, mime, dest, bytes.len() as u64, clean_name(name)))
    }

    fn add(
        &mut self,
        id: String,
        mime: &str,
        path: PathBuf,
        size: u64,
        name: String,
    ) -> ImportedMedia {
        self.entries.insert(
            id.clone(),
            MediaEntry {
                mime: mime.to_string(),
                path,
                size,
            },
        );
        let kind = kind_of_mime(mime).unwrap_or(MediaKind::Video);
        ImportedMedia {
            id,
            info: MediaInfo {
                mime: mime.to_string(),
                kind,
                name,
                size,
            },
        }
    }

    /// Re-register media already in the session folder (crash recovery).
    /// Each file must exist, match its recorded size and sniff as its type.
    pub fn adopt_existing(&mut self, media: &std::collections::BTreeMap<String, MediaInfo>) {
        let Some(dir) = self.dir.clone() else { return };
        for (id, info) in media {
            if !is_valid_id(id) {
                continue;
            }
            let path = dir.join(id);
            let ok = fs::symlink_metadata(&path)
                .is_ok_and(|m| m.file_type().is_file() && m.len() == info.size)
                && read_head(&path).ok().and_then(|h| sniff(&h)) == Some(info.mime.as_str());
            if ok {
                self.entries.insert(
                    id.clone(),
                    MediaEntry {
                        mime: info.mime.clone(),
                        path,
                        size: info.size,
                    },
                );
            }
        }
    }
}

// ---------------------------------------------------------------------------
// tgxmedia: protocol
// ---------------------------------------------------------------------------

/// Parse `bytes=start-end` (single range only).
pub fn parse_range(h: &str, size: u64) -> Option<(u64, u64)> {
    let spec = h.trim().strip_prefix("bytes=")?;
    if spec.contains(',') || size == 0 {
        return None;
    }
    let (a, b) = spec.split_once('-')?;
    let (start, end) = if a.is_empty() {
        let n: u64 = b.parse().ok()?;
        (size.saturating_sub(n), size - 1)
    } else {
        let start: u64 = a.parse().ok()?;
        let end = if b.is_empty() {
            start.saturating_add(CHUNK - 1)
        } else {
            b.parse().ok()?
        };
        (start, end.min(size - 1))
    };
    (start <= end && start < size).then_some((start, end))
}

pub struct MediaResponse {
    pub status: u16,
    pub mime: String,
    pub body: Vec<u8>,
    pub content_range: Option<String>,
    pub total: u64,
}

/// The store entry for a request path `/<id>`, if it is a known id.
pub fn lookup(store: &MediaStore, path: &str) -> Option<MediaEntry> {
    let id = path.trim_start_matches('/');
    if !is_valid_id(id) {
        return None;
    }
    store.get(id).cloned()
}

/// Serve `/<id>` with optional range. Only ids in the store are served.
pub fn serve(store: &MediaStore, path: &str, range: Option<&str>) -> MediaResponse {
    serve_entry(lookup(store, path).as_ref(), range)
}

pub fn serve_entry(entry: Option<&MediaEntry>, range: Option<&str>) -> MediaResponse {
    let not_found = || MediaResponse {
        status: 404,
        mime: "text/plain".into(),
        body: Vec::new(),
        content_range: None,
        total: 0,
    };
    let Some(entry) = entry else {
        return not_found();
    };
    let size = entry.size;
    let (status, start, end, content_range) = match range {
        Some(r) => match parse_range(r, size) {
            Some((s, e)) => (206, s, e, Some(format!("bytes {s}-{e}/{size}"))),
            None => {
                return MediaResponse {
                    status: 416,
                    mime: entry.mime.clone(),
                    body: Vec::new(),
                    content_range: Some(format!("bytes */{size}")),
                    total: size,
                }
            }
        },
        // No range: send the start of the file as a partial response so a
        // huge file is never read into memory at once.
        None if size > CHUNK => (
            206,
            0,
            CHUNK - 1,
            Some(format!("bytes 0-{}/{size}", CHUNK - 1)),
        ),
        None => (200, 0, size.saturating_sub(1), None),
    };
    let len = if size == 0 { 0 } else { end - start + 1 };
    let mut body = vec![0u8; usize::try_from(len).unwrap_or(0)];
    let read = fs::File::open(&entry.path).and_then(|mut f| {
        f.seek(SeekFrom::Start(start))?;
        f.read_exact(&mut body)
    });
    if read.is_err() {
        return not_found();
    }
    MediaResponse {
        status,
        mime: entry.mime.clone(),
        body,
        content_range,
        total: size,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sniffs_formats() {
        let ftyp = |brand: &[u8]| {
            let mut v = vec![0, 0, 0, 0x18];
            v.extend_from_slice(b"ftyp");
            v.extend_from_slice(brand);
            v.extend_from_slice(&[0; 8]);
            v
        };
        assert_eq!(sniff(&ftyp(b"isom")), Some("video/mp4"));
        assert_eq!(sniff(&ftyp(b"qt  ")), Some("video/quicktime"));
        assert_eq!(sniff(&ftyp(b"M4A ")), Some("audio/mp4"));
        assert_eq!(sniff(&ftyp(b"heic")), None);
        assert_eq!(sniff(b"\0\0\0\x08moov...."), Some("video/quicktime"));
        assert_eq!(sniff(&[0x1a, 0x45, 0xdf, 0xa3, 0, 0]), Some("video/webm"));
        assert_eq!(sniff(b"OggS\0\x02....\x01vorbis"), Some("audio/ogg"));
        assert_eq!(sniff(b"OggS\0\x02....\x80theora"), Some("video/ogg"));
        assert_eq!(sniff(b"RIFF\0\0\0\0WAVEfmt "), Some("audio/wav"));
        assert_eq!(sniff(b"ID3\x04\0"), Some("audio/mpeg"));
        assert_eq!(sniff(&[0xff, 0xfb, 0x90, 0x00]), Some("audio/mpeg"));
        assert_eq!(sniff(&[0xff, 0xf1, 0x50, 0x80]), Some("audio/aac"));
        for bad in [
            &b"<html>"[..],
            b"%PDF-1.7",
            b"\x89PNG\r\n\x1a\n",
            b"GIF89a",
            b"RIFF\0\0\0\0WEBPVP8 ",
            b"",
            b"PK\x03\x04",
        ] {
            assert_eq!(sniff(bad), None);
        }
    }

    #[test]
    fn ranges() {
        assert_eq!(parse_range("bytes=0-99", 1000), Some((0, 99)));
        assert_eq!(parse_range("bytes=900-", 1000), Some((900, 999)));
        assert_eq!(parse_range("bytes=-100", 1000), Some((900, 999)));
        assert_eq!(
            parse_range("bytes=0-", 100 * 1024 * 1024),
            Some((0, CHUNK - 1))
        );
        assert_eq!(parse_range("bytes=0-5000", 1000), Some((0, 999)));
        for bad in [
            "bytes=1000-",
            "bytes=5-1",
            "bytes=0-1,4-5",
            "items=0-1",
            "bytes=a-b",
            "",
        ] {
            assert_eq!(parse_range(bad, 1000), None, "{bad}");
        }
    }

    #[test]
    fn store_imports_serves_and_rejects() {
        let tmp = tempfile::tempdir().unwrap();
        let mut store = MediaStore::default();
        store.reset(&tmp.path().join("session")).unwrap();
        let mut wav = b"RIFF\0\0\0\0WAVEfmt ".to_vec();
        wav.extend(std::iter::repeat_n(7u8, 5000));
        let m = store
            .import_bytes(&wav, "../../evil/\u{202E}song.wav")
            .unwrap();
        assert_eq!(
            (m.info.mime.as_str(), m.info.kind, m.info.size),
            ("audio/wav", MediaKind::Audio, wav.len() as u64)
        );
        assert_eq!(m.info.name, "song.wav");
        let r = serve(&store, &format!("/{}", m.id), Some("bytes=4-11"));
        assert_eq!(
            (r.status, &r.body[..]),
            (206, &b"\0\0\0\0WAVE"[..] /* bytes 4..=11 */)
        );
        assert_eq!(
            r.content_range.as_deref(),
            Some(format!("bytes 4-11/{}", wav.len()).as_str())
        );
        assert_eq!(serve(&store, &format!("/{}", m.id), None).status, 200);
        assert_eq!(serve(&store, "/../etc/passwd", None).status, 404);
        assert_eq!(serve(&store, "/med-unknown", None).status, 404);
        assert_eq!(
            serve(&store, &format!("/{}", m.id), Some("bytes=99999-")).status,
            416
        );
        assert!(matches!(
            store.import_bytes(b"<svg onload=alert(1)>", "x.mp4"),
            Err(AppError::UnsupportedMedia)
        ));
        // Files picked in the dialog are checked the same way.
        let src = tmp.path().join("movie.mp4");
        fs::write(&src, b"definitely not a video").unwrap();
        assert!(matches!(
            store.import_file(&src),
            Err(AppError::UnsupportedMedia)
        ));
        assert!(matches!(
            store.import_file(tmp.path()),
            Err(AppError::NotAFile)
        ));
        store.wipe();
        assert!(store.is_empty());
    }
}
