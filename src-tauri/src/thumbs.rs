//! Thumbnails for the photo grid. They are cached in the app's cache
//! folder, never next to the photos, so browsing an album writes nothing
//! into it. A cache entry is keyed by the file's path, size and modified
//! time, so an edited file gets a fresh thumbnail.

use std::path::{Path, PathBuf};

use image::{DynamicImage, ImageDecoder, ImageReader};

/// Long edge of a thumbnail in pixels: sharp on a Retina grid tile.
pub const SIZE: u32 = 640;
/// Long edge of a preview for the large review view: sharp on a Retina
/// screen at fit size, and quick to switch between.
pub const PREVIEW: u32 = 2560;
/// Full resolution. Formats the web view can show directly are not copied.
pub const FULL: u32 = 0;

#[derive(Debug, thiserror::Error)]
pub enum ThumbError {
    #[error("could not read the photo: {0}")]
    Io(#[from] std::io::Error),
    #[error("could not decode the photo: {0}")]
    Decode(#[from] image::ImageError),
    #[error("no preview available for this file type")]
    Unsupported,
}

/// Returns a cached JPEG of `src` with a long edge of `size` pixels
/// (`FULL` for full resolution), making it first if needed.
pub fn thumbnail(src: &Path, cache_dir: &Path, size: u32) -> Result<PathBuf, ThumbError> {
    let meta = std::fs::metadata(src)?;
    if size == FULL && decodable_here(src) {
        // The web view shows these as they are.
        return Ok(src.to_path_buf());
    }
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let key = format!("{}|{}|{}|{}", src.display(), meta.len(), modified, size);
    let out = cache_dir.join(format!("{:016x}.jpg", crate::hash::fnv1a(key.as_bytes())));
    if out.is_file() {
        return Ok(out);
    }
    std::fs::create_dir_all(cache_dir)?;
    // Write to a temporary name first so a half-written file is never served.
    let tmp = out.with_extension(format!("{}.tmp", std::process::id()));
    let result = if decodable_here(src) {
        render(src, &tmp, size)
    } else {
        render_with_system(src, &tmp, size)
    };
    match result {
        Ok(()) => {
            std::fs::rename(&tmp, &out)?;
            Ok(out)
        }
        Err(e) => {
            let _ = std::fs::remove_file(&tmp);
            Err(e)
        }
    }
}

fn decodable_here(src: &Path) -> bool {
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    matches!(ext.as_str(), "jpg" | "jpeg" | "png" | "tif" | "tiff")
}

/// Decodes with the `image` crate, honouring the EXIF orientation.
fn render(src: &Path, out: &Path, size: u32) -> Result<(), ThumbError> {
    let mut decoder = ImageReader::open(src)?
        .with_guessed_format()?
        .into_decoder()?;
    let orientation = decoder.orientation()?;
    let mut img = DynamicImage::from_decoder(decoder)?;
    img.apply_orientation(orientation);
    let thumb = if img.width().max(img.height()) > size {
        img.resize(size, size, image::imageops::FilterType::Triangle)
    } else {
        img
    }
    .to_rgb8();
    let quality = if size > SIZE { 90 } else { 82 };
    let file = std::io::BufWriter::new(std::fs::File::create(out)?);
    image::codecs::jpeg::JpegEncoder::new_with_quality(file, quality).encode_image(&thumb)?;
    Ok(())
}

/// RAW and HEIC files are handed to macOS's own image tools, which read
/// every format the system can open.
#[cfg(target_os = "macos")]
fn render_with_system(src: &Path, out: &Path, size: u32) -> Result<(), ThumbError> {
    let mut cmd = std::process::Command::new("/usr/bin/sips");
    cmd.args(["-s", "format", "jpeg", "-s", "formatOptions"])
        .arg(if size > SIZE || size == FULL {
            "90"
        } else {
            "82"
        });
    if size != FULL {
        cmd.arg("-Z").arg(size.to_string());
    }
    let status = crate::tools::run_with_timeout(
        cmd.arg(src).arg("--out").arg(out),
        std::time::Duration::from_secs(30),
    );
    match status {
        Ok(o) if o.success && out.is_file() => Ok(()),
        _ => Err(ThumbError::Unsupported),
    }
}

#[cfg(not(target_os = "macos"))]
fn render_with_system(_src: &Path, _out: &Path, _size: u32) -> Result<(), ThumbError> {
    Err(ThumbError::Unsupported)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgb, RgbImage};

    #[test]
    fn makes_and_reuses_a_thumbnail() {
        let d = std::env::temp_dir().join(format!("gradewell-thumbs-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        let src = d.join("IMG_1.JPG");
        RgbImage::from_pixel(1600, 1000, Rgb([200, 120, 60]))
            .save(&src)
            .unwrap();

        let cache = d.join("cache");
        let t = thumbnail(&src, &cache, SIZE).unwrap();
        let img = image::open(&t).unwrap();
        assert_eq!((img.width(), img.height()), (SIZE, 400));
        // A second call returns the cached file.
        assert_eq!(thumbnail(&src, &cache, SIZE).unwrap(), t);
        // A preview is a separate, larger file; full size is the photo itself.
        let p = thumbnail(&src, &cache, PREVIEW).unwrap();
        assert_ne!(p, t);
        assert_eq!(image::open(&p).unwrap().width(), 1600, "never upscaled");
        assert_eq!(thumbnail(&src, &cache, FULL).unwrap(), src);
        // Nothing was written next to the photo.
        let beside: Vec<_> = std::fs::read_dir(&d).unwrap().collect();
        assert_eq!(beside.len(), 2);
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn unknown_formats_fail_cleanly() {
        let d = std::env::temp_dir().join(format!("gradewell-thumbs-bad-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        let src = d.join("broken.jpg");
        std::fs::write(&src, b"not a jpeg").unwrap();
        assert!(thumbnail(&src, &d.join("cache"), SIZE).is_err());
        let leftovers = std::fs::read_dir(d.join("cache"))
            .map(|r| r.count())
            .unwrap_or(0);
        assert_eq!(leftovers, 0);
        std::fs::remove_dir_all(&d).unwrap();
    }
}
