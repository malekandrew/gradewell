//! Reads a folder of photos in place. Nothing is copied or imported: a
//! scan only lists the top level of the folder and pairs files that share a
//! name, such as `IMG_4021.CR3` and `IMG_4021.JPG`, into one photo.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::Serialize;

/// Camera RAW formats Gradewell recognises.
const RAW_EXT: &[&str] = &[
    "cr2", "cr3", "crw", "nef", "nrw", "arw", "srf", "sr2", "raf", "dng", "orf", "rw2", "pef",
    "srw", "x3f", "3fr", "iiq", "rwl",
];
/// Processed image formats Gradewell recognises.
const IMAGE_EXT: &[&str] = &["jpg", "jpeg", "heic", "heif", "png", "tif", "tiff"];

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Photo {
    /// The file name without extension (the RAW file's when there is one),
    /// unique within the album.
    pub id: String,
    pub raw: Option<PathBuf>,
    pub image: Option<PathBuf>,
    /// A short label for the files, such as "CR3 + JPG".
    pub kind: String,
    /// The last grading job for this photo, read from its work folder.
    pub job: Option<crate::grade::workspace::Job>,
}

#[derive(Debug, thiserror::Error)]
pub enum ScanError {
    #[error("the folder no longer exists")]
    Missing,
    #[error("the folder could not be read: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(PartialEq, Eq)]
enum Kind {
    Raw,
    Image,
}

fn classify(path: &Path) -> Option<Kind> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    if RAW_EXT.contains(&ext.as_str()) {
        Some(Kind::Raw)
    } else if IMAGE_EXT.contains(&ext.as_str()) {
        Some(Kind::Image)
    } else {
        None
    }
}

fn ext_label(path: &Path) -> String {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_uppercase())
    {
        Some(e) if e == "JPEG" => "JPG".into(),
        Some(e) => e,
        None => String::new(),
    }
}

/// Lists the photos at the top level of `folder`, sorted by name.
/// Hidden files (including the `.gradewell` work folder) are skipped.
pub fn scan(folder: &Path) -> Result<Vec<Photo>, ScanError> {
    if !folder.is_dir() {
        return Err(ScanError::Missing);
    }
    // Versions kept beside the originals belong to their photo, not the grid.
    let kept_beside = kept_files(folder);
    // Keyed by lower-case stem so IMG_1.CR3 and img_1.jpg pair up.
    let mut groups: BTreeMap<String, Photo> = BTreeMap::new();
    for entry in std::fs::read_dir(folder)? {
        let entry = entry?;
        let path = entry.path();
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        if name.starts_with('.') || !entry.file_type()?.is_file() || kept_beside.contains(&path) {
            continue;
        }
        let Some(kind) = classify(&path) else {
            continue;
        };
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        let photo = groups.entry(stem.to_lowercase()).or_insert_with(|| Photo {
            id: stem.to_string(),
            raw: None,
            image: None,
            kind: String::new(),
            job: None,
        });
        let slot = match kind {
            Kind::Raw => &mut photo.raw,
            Kind::Image => &mut photo.image,
        };
        // With two files of one kind (IMG.JPG and IMG.HEIC), keep the first by name.
        if slot.as_ref().map_or(true, |existing| path < *existing) {
            *slot = Some(path);
        }
    }

    let mut photos: Vec<Photo> = groups
        .into_values()
        .map(|mut p| {
            // Name the photo after its RAW file when it has one (the camera's
            // own name), so the id never depends on directory order.
            let named = p.raw.as_ref().or(p.image.as_ref());
            if let Some(stem) = named.and_then(|f| f.file_stem()).and_then(|s| s.to_str()) {
                p.id = stem.to_string();
            }
            p.kind = match (&p.raw, &p.image) {
                (Some(r), Some(i)) => format!("{} + {}", ext_label(r), ext_label(i)),
                (Some(f), None) | (None, Some(f)) => ext_label(f),
                (None, None) => unreachable!("a group always has a file"),
            };
            p.job = crate::grade::workspace::read_job(&crate::grade::workspace::photo_dir(
                folder, &p.id,
            ));
            p
        })
        .collect();
    photos.sort_by(|a, b| natural_cmp(&a.id, &b.id));
    Ok(photos)
}

/// Files that Keep saved next to the originals, read from the work folder.
fn kept_files(folder: &Path) -> std::collections::HashSet<PathBuf> {
    let work = folder.join(crate::grade::workspace::DIR);
    let Ok(entries) = std::fs::read_dir(work) else {
        return Default::default();
    };
    entries
        .filter_map(Result::ok)
        .filter_map(|e| crate::grade::workspace::read_job(&e.path()))
        .flat_map(|job| job.kept)
        .filter(|k| !k.replaced)
        .map(|k| k.path)
        .collect()
}

/// Compares names so that IMG_9 sorts before IMG_10.
pub fn natural_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    use std::cmp::Ordering;
    let (mut a, mut b) = (a.as_bytes(), b.as_bytes());
    loop {
        match (a.first(), b.first()) {
            (None, None) => return Ordering::Equal,
            (None, _) => return Ordering::Less,
            (_, None) => return Ordering::Greater,
            (Some(x), Some(y)) if x.is_ascii_digit() && y.is_ascii_digit() => {
                let na = a.iter().take_while(|c| c.is_ascii_digit()).count();
                let nb = b.iter().take_while(|c| c.is_ascii_digit()).count();
                let (da, db) = (&a[..na], &b[..nb]);
                let ta = trim_zeros(da);
                let tb = trim_zeros(db);
                let ord = ta.len().cmp(&tb.len()).then_with(|| ta.cmp(tb));
                if ord != Ordering::Equal {
                    return ord;
                }
                a = &a[na..];
                b = &b[nb..];
            }
            (Some(x), Some(y)) => {
                let ord = x.to_ascii_lowercase().cmp(&y.to_ascii_lowercase());
                if ord != Ordering::Equal {
                    return ord;
                }
                a = &a[1..];
                b = &b[1..];
            }
        }
    }
}

fn trim_zeros(d: &[u8]) -> &[u8] {
    let start = d.iter().position(|c| *c != b'0').unwrap_or(d.len());
    &d[start..]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn touch(dir: &Path, name: &str) {
        std::fs::write(dir.join(name), b"x").unwrap();
    }

    fn tempdir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("gradewell-scan-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn pairs_raw_and_jpeg_and_skips_the_rest() {
        let d = tempdir("pairs");
        for f in [
            "IMG_10.CR3",
            "IMG_10.JPG",
            "IMG_9.cr3",
            "img_9.jpeg",
            "IMG_11.JPG",
            "notes.txt",
            ".DS_Store",
            "._IMG_10.CR3",
        ] {
            touch(&d, f);
        }
        std::fs::create_dir_all(d.join(".gradewell/IMG_10")).unwrap();
        std::fs::create_dir_all(d.join("Edited")).unwrap();

        let photos = scan(&d).unwrap();
        let ids: Vec<_> = photos.iter().map(|p| p.id.as_str()).collect();
        assert_eq!(ids, ["IMG_9", "IMG_10", "IMG_11"]);
        assert_eq!(photos[0].kind, "CR3 + JPG");
        assert_eq!(photos[1].kind, "CR3 + JPG");
        assert_eq!(photos[2].kind, "JPG");
        assert!(photos[2].raw.is_none());
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn raw_only_photo() {
        let d = tempdir("raw");
        touch(&d, "DSC0001.NEF");
        let photos = scan(&d).unwrap();
        assert_eq!(photos[0].kind, "NEF");
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn missing_folder_is_reported() {
        let err = scan(Path::new("/definitely/not/here")).unwrap_err();
        assert!(matches!(err, ScanError::Missing));
    }

    #[test]
    fn natural_order() {
        use std::cmp::Ordering::*;
        assert_eq!(natural_cmp("IMG_9", "IMG_10"), Less);
        assert_eq!(natural_cmp("IMG_010", "IMG_9"), Greater);
        assert_eq!(natural_cmp("a", "B"), Less);
        assert_eq!(natural_cmp("x2", "x2"), Equal);
    }
}
