//! Packaged gardens: a garden that contains audio or video is saved as a zip
//! with the same `.threadgardenx` extension:
//!
//! ```text
//! garden.json          the stack (same JSON as a plain garden), deflated
//! media/<media id>     each media file, stored uncompressed
//! ```
//!
//! Gardens without media stay plain JSON. Files are told apart by their
//! first bytes. Zip input is untrusted: only `garden.json` and
//! `media/<id>` for ids declared in the garden are read, never by path;
//! sizes must match what the garden declares and every copy is capped, so a
//! compression bomb or a lying header cannot exhaust disk or memory.

use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::path::Path;

use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::error::AppError;
use crate::media::{
    self, MediaEntry, MediaStore, MAX_MEDIA_BYTES, MAX_MEDIA_FILES, MAX_PACKAGE_BYTES,
};
use crate::model::{self, Stack, MAX_STACK_FILE_BYTES};

const GARDEN: &str = "garden.json";
const MAX_ENTRIES: usize = MAX_MEDIA_FILES + 16;

/// True if the file starts with a zip local-file header.
pub fn is_package(path: &Path) -> bool {
    let mut head = [0u8; 4];
    fs::File::open(path)
        .and_then(|mut f| f.read_exact(&mut head))
        .is_ok()
        && head == *b"PK\x03\x04"
}

fn invalid(msg: &str) -> AppError {
    AppError::Invalid(msg.into())
}

/// Read a packaged garden. Media are unpacked into `staging` and the result
/// is returned for the caller to commit to the media store.
pub fn read(path: &Path, staging: &Path) -> Result<(Stack, HashMap<String, MediaEntry>), AppError> {
    let meta = fs::metadata(path).map_err(|_| AppError::NotFound)?;
    if !meta.is_file() {
        return Err(AppError::NotAFile);
    }
    if meta.len() > MAX_PACKAGE_BYTES {
        return Err(AppError::TooLarge);
    }
    let file = fs::File::open(path).map_err(|_| AppError::ReadFailed)?;
    let mut zip = ZipArchive::new(file).map_err(|_| invalid("the package is damaged"))?;
    if zip.len() > MAX_ENTRIES {
        return Err(invalid("the package has too many entries"));
    }

    let stack = {
        let mut entry = zip
            .by_name(GARDEN)
            .map_err(|_| invalid("the package has no garden"))?;
        if entry.encrypted() || entry.size() > MAX_STACK_FILE_BYTES {
            return Err(invalid("the garden in the package is too large"));
        }
        let mut buf = Vec::new();
        (&mut entry)
            .take(MAX_STACK_FILE_BYTES + 1)
            .read_to_end(&mut buf)
            .map_err(|_| invalid("the package is damaged"))?;
        if buf.len() as u64 > MAX_STACK_FILE_BYTES {
            return Err(invalid("the garden in the package is too large"));
        }
        model::parse_stack(&buf).map_err(|e| AppError::Invalid(e.0))?
    };

    if fs::symlink_metadata(staging).is_ok() {
        fs::remove_dir_all(staging).map_err(|_| AppError::WriteFailed)?;
    }
    fs::create_dir_all(staging).map_err(|_| AppError::WriteFailed)?;

    let mut entries = HashMap::new();
    let mut total: u64 = 0;
    for (id, info) in &stack.media {
        // ids were validated by parse_stack; they are plain [A-Za-z0-9_-].
        let mut entry = zip
            .by_name(&format!("media/{id}"))
            .map_err(|_| invalid("a media file is missing from the package"))?;
        if entry.encrypted() {
            return Err(invalid("encrypted packages are not supported"));
        }
        if entry.size() != info.size || info.size > MAX_MEDIA_BYTES {
            return Err(invalid("a media file in the package has the wrong size"));
        }
        total = total.saturating_add(info.size);
        if total > MAX_PACKAGE_BYTES {
            return Err(AppError::TooLarge);
        }
        let dest = staging.join(id);
        let mut out = fs::File::create(&dest).map_err(|_| AppError::WriteFailed)?;
        let copied = std::io::copy(&mut (&mut entry).take(info.size + 1), &mut out)
            .map_err(|_| invalid("the package is damaged"))?;
        if copied != info.size {
            return Err(invalid("a media file in the package has the wrong size"));
        }
        drop(out);
        let mut head = vec![0u8; 4096.min(info.size as usize)];
        fs::File::open(&dest)
            .and_then(|mut f| f.read_exact(&mut head))
            .map_err(|_| AppError::ReadFailed)?;
        if media::sniff(&head) != Some(info.mime.as_str()) {
            return Err(invalid(
                "a media file in the package is not what it claims to be",
            ));
        }
        entries.insert(
            id.clone(),
            MediaEntry {
                mime: info.mime.clone(),
                path: dest,
                size: info.size,
            },
        );
    }
    Ok((stack, entries))
}

/// Write a packaged garden atomically (temp file in the same folder, then rename).
pub fn write(path: &Path, stack: &Stack, store: &MediaStore) -> Result<(), AppError> {
    let json = crate::files::serialize_stack(stack)?;
    let dir = path.parent().ok_or(AppError::WriteFailed)?;
    let tmp = tempfile::Builder::new()
        .prefix(".tgx-")
        .suffix(".tmp")
        .tempfile_in(dir)
        .map_err(|_| AppError::WriteFailed)?;
    {
        let mut zip = ZipWriter::new(tmp.as_file());
        let deflated = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        zip.start_file(GARDEN, deflated)
            .map_err(|_| AppError::WriteFailed)?;
        zip.write_all(&json).map_err(|_| AppError::WriteFailed)?;
        let stored = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Stored)
            .large_file(true);
        for id in stack.media.keys() {
            let entry = store.get(id).ok_or(AppError::MediaMissing)?;
            zip.start_file(format!("media/{id}"), stored)
                .map_err(|_| AppError::WriteFailed)?;
            let mut src = fs::File::open(&entry.path).map_err(|_| AppError::MediaMissing)?;
            std::io::copy(&mut src, &mut zip).map_err(|_| AppError::WriteFailed)?;
        }
        zip.finish().map_err(|_| AppError::WriteFailed)?;
    }
    tmp.as_file()
        .sync_all()
        .map_err(|_| AppError::WriteFailed)?;
    let existing = fs::metadata(path).ok().map(|m| m.permissions());
    tmp.persist(path).map_err(|_| AppError::WriteFailed)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let perms = existing.unwrap_or_else(|| fs::Permissions::from_mode(0o644));
        let _ = fs::set_permissions(path, perms);
    }
    #[cfg(not(unix))]
    let _ = existing;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::media::{MediaInfo, MediaKind};

    fn wav(n: usize) -> Vec<u8> {
        let mut v = b"RIFF\0\0\0\0WAVEfmt ".to_vec();
        v.extend(std::iter::repeat_n(1u8, n));
        v
    }

    fn base_stack() -> Stack {
        let bytes = std::fs::read(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../fixtures/valid/minimal.threadgardenx"
        ))
        .unwrap();
        model::parse_stack(&bytes).unwrap()
    }

    fn setup() -> (tempfile::TempDir, MediaStore, Stack) {
        let tmp = tempfile::tempdir().unwrap();
        let mut store = MediaStore::default();
        store.reset(&tmp.path().join("session")).unwrap();
        let m = store.import_bytes(&wav(3000), "song.wav").unwrap();
        let mut stack = base_stack();
        stack.media.insert(m.id.clone(), m.info);
        (tmp, store, stack)
    }

    #[test]
    fn round_trip() {
        let (tmp, store, stack) = setup();
        let p = tmp.path().join("g.threadgardenx");
        write(&p, &stack, &store).unwrap();
        assert!(is_package(&p));
        let (back, entries) = read(&p, &tmp.path().join("staging")).unwrap();
        // Saving always writes the current format version.
        let mut expected = stack.clone();
        expected.schema_version = model::SCHEMA_VERSION;
        assert_eq!(back, expected);
        let (id, e) = entries.iter().next().unwrap();
        assert_eq!(std::fs::read(&e.path).unwrap(), wav(3000));
        assert_eq!(&back.media[id].mime, "audio/wav");
    }

    fn hostile(build: impl FnOnce(&mut ZipWriter<&std::fs::File>, &Stack)) -> Result<(), AppError> {
        let tmp = tempfile::tempdir().unwrap();
        let mut stack = base_stack();
        stack.media.insert(
            "med-a".into(),
            MediaInfo {
                mime: "audio/wav".into(),
                kind: MediaKind::Audio,
                name: "a".into(),
                size: 3016,
            },
        );
        let p = tmp.path().join("h.threadgardenx");
        let f = std::fs::File::create(&p).unwrap();
        {
            let mut z = ZipWriter::new(&f);
            build(&mut z, &stack);
            z.finish().unwrap();
        }
        read(&p, &tmp.path().join("staging")).map(|_| ())
    }

    fn put(z: &mut ZipWriter<&std::fs::File>, name: &str, data: &[u8], method: CompressionMethod) {
        z.start_file(
            name,
            SimpleFileOptions::default().compression_method(method),
        )
        .unwrap();
        z.write_all(data).unwrap();
    }

    #[test]
    fn rejects_hostile_packages() {
        let json = |s: &Stack| serde_json::to_vec(s).unwrap();
        // Missing media entry.
        assert!(hostile(|z, s| put(z, GARDEN, &json(s), CompressionMethod::Stored)).is_err());
        // Media size differs from the declared size (a compression bomb looks like this).
        assert!(hostile(|z, s| {
            put(z, GARDEN, &json(s), CompressionMethod::Stored);
            put(
                z,
                "media/med-a",
                &vec![0u8; 2_000_000],
                CompressionMethod::Deflated,
            );
        })
        .is_err());
        // Media that is not really audio.
        assert!(hostile(|z, s| {
            put(z, GARDEN, &json(s), CompressionMethod::Stored);
            let mut fake = b"<html><script>".to_vec();
            fake.resize(3016, b' ');
            put(z, "media/med-a", &fake, CompressionMethod::Stored);
        })
        .is_err());
        // Path traversal names are never used: the right entry is missing.
        assert!(hostile(|z, s| {
            put(z, GARDEN, &json(s), CompressionMethod::Stored);
            put(z, "../med-a", &wav(3000), CompressionMethod::Stored);
        })
        .is_err());
        // Invalid garden JSON.
        assert!(hostile(|z, _| put(
            z,
            GARDEN,
            b"{\"schemaVersion\":1,\"x\":1}",
            CompressionMethod::Stored
        ))
        .is_err());
        // No garden at all.
        assert!(hostile(|z, _| put(z, "readme.txt", b"hi", CompressionMethod::Stored)).is_err());
        // And the honest version is accepted.
        assert!(hostile(|z, s| {
            put(z, GARDEN, &json(s), CompressionMethod::Deflated);
            put(z, "media/med-a", &wav(3000), CompressionMethod::Stored);
        })
        .is_ok());
    }

    #[test]
    fn garbage_is_not_a_package() {
        let tmp = tempfile::tempdir().unwrap();
        let p = tmp.path().join("x.threadgardenx");
        std::fs::write(&p, b"PK\x03\x04 this is not a zip").unwrap();
        assert!(is_package(&p));
        assert!(read(&p, &tmp.path().join("s")).is_err());
    }
}
