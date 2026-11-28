//! Magic-byte sniffing and header dimension parsing for the four supported
//! image formats. Mirrors `src/shared/imagecheck.ts`. Never decodes pixels;
//! the dimension cap guards against decompression bombs in the web view.

pub const MAX_DIMENSION: u32 = 8192;
pub const MAX_PIXELS: u64 = 40_000_000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ImageInfo {
    pub mime: &'static str,
    pub width: u32,
    pub height: u32,
}

fn be16(b: &[u8], i: usize) -> Option<u32> {
    Some(u32::from(*b.get(i)?) << 8 | u32::from(*b.get(i + 1)?))
}
fn le16(b: &[u8], i: usize) -> Option<u32> {
    Some(u32::from(*b.get(i)?) | u32::from(*b.get(i + 1)?) << 8)
}
fn le24(b: &[u8], i: usize) -> Option<u32> {
    Some(le16(b, i)? | u32::from(*b.get(i + 2)?) << 16)
}
fn be32(b: &[u8], i: usize) -> Option<u32> {
    Some(be16(b, i)? << 16 | be16(b, i + 2)?)
}

/// Identify the image format from its bytes and read its pixel dimensions.
/// Returns `None` for anything that is not a well-formed header of a
/// supported format (SVG, HTML, truncated files, ...).
pub fn sniff(b: &[u8]) -> Option<ImageInfo> {
    if b.starts_with(b"\x89PNG\r\n\x1a\n") {
        // IHDR must be the first chunk.
        if b.get(12..16)? != b"IHDR" {
            return None;
        }
        return Some(ImageInfo {
            mime: "image/png",
            width: be32(b, 16)?,
            height: be32(b, 20)?,
        });
    }
    if b.starts_with(b"GIF87a") || b.starts_with(b"GIF89a") {
        return Some(ImageInfo {
            mime: "image/gif",
            width: le16(b, 6)?,
            height: le16(b, 8)?,
        });
    }
    if b.len() >= 12 && &b[0..4] == b"RIFF" && &b[8..12] == b"WEBP" {
        let chunk = b.get(12..16)?;
        let (width, height) = match chunk {
            b"VP8 " => {
                // Frame tag (3 bytes) + start code 9d 01 2a, then 14-bit dims.
                if b.get(23..26)? != [0x9d, 0x01, 0x2a] {
                    return None;
                }
                (le16(b, 26)? & 0x3fff, le16(b, 28)? & 0x3fff)
            }
            b"VP8L" => {
                if *b.get(20)? != 0x2f {
                    return None;
                }
                let b0 = u32::from(*b.get(21)?);
                let b1 = u32::from(*b.get(22)?);
                let b2 = u32::from(*b.get(23)?);
                let b3 = u32::from(*b.get(24)?);
                let w = 1 + (((b1 & 0x3f) << 8) | b0);
                let h = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
                (w, h)
            }
            b"VP8X" => (1 + le24(b, 24)?, 1 + le24(b, 27)?),
            _ => return None,
        };
        return Some(ImageInfo {
            mime: "image/webp",
            width,
            height,
        });
    }
    if b.starts_with(&[0xff, 0xd8, 0xff]) {
        return jpeg_dims(b).map(|(width, height)| ImageInfo {
            mime: "image/jpeg",
            width,
            height,
        });
    }
    None
}

/// Walk JPEG markers until a start-of-frame marker. Bounded by the input
/// length; every step advances at least two bytes.
fn jpeg_dims(b: &[u8]) -> Option<(u32, u32)> {
    let mut i = 2usize;
    loop {
        // Skip fill bytes.
        while *b.get(i)? == 0xff && *b.get(i + 1)? == 0xff {
            i += 1;
        }
        if *b.get(i)? != 0xff {
            return None;
        }
        let marker = *b.get(i + 1)?;
        i += 2;
        match marker {
            // Standalone markers without a length.
            0x01 | 0xd0..=0xd7 => continue,
            0xd9 | 0xda => return None, // EOI / SOS before any frame header
            _ => {}
        }
        let len = be16(b, i)? as usize;
        if len < 2 {
            return None;
        }
        let is_sof = matches!(marker, 0xc0..=0xcf) && !matches!(marker, 0xc4 | 0xc8 | 0xcc);
        if is_sof {
            let h = be16(b, i + 3)?;
            let w = be16(b, i + 5)?;
            return Some((w, h));
        }
        i = i.checked_add(len)?;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn png_header() {
        let mut b = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
        b.extend_from_slice(&[0, 0, 0, 10, 0, 0, 0, 20]);
        let i = sniff(&b).unwrap();
        assert_eq!((i.mime, i.width, i.height), ("image/png", 10, 20));
    }

    #[test]
    fn gif_header() {
        let b = b"GIF89a\x05\x00\x07\x00";
        let i = sniff(b).unwrap();
        assert_eq!((i.mime, i.width, i.height), ("image/gif", 5, 7));
    }

    #[test]
    fn jpeg_header() {
        let b = [
            0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 30, 0, 40, 3,
        ];
        let i = sniff(&b).unwrap();
        assert_eq!((i.width, i.height), (40, 30));
    }

    #[test]
    fn rejects_svg_and_truncated() {
        assert!(sniff(b"<svg xmlns='http://www.w3.org/2000/svg'/>").is_none());
        assert!(sniff(b"\x89PNG\r\n\x1a\n").is_none());
        assert!(sniff(&[0xff, 0xd8, 0xff]).is_none());
        assert!(sniff(b"RIFF\0\0\0\0WEBPVP8 ").is_none());
        assert!(sniff(&[]).is_none());
    }

    #[test]
    fn jpeg_loop_terminates_on_garbage() {
        let mut b = vec![0xff, 0xd8];
        b.extend(std::iter::repeat_n(0xff, 10_000));
        assert!(sniff(&b).is_none());
    }
}
