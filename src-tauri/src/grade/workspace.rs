//! The per-photo work folder. Everything Gradewell makes for a photo lives
//! in `<album>/.gradewell/<photo id>/` until the user keeps a version:
//!
//! ```text
//! .gradewell/IMG_4021/
//!   job.json        status, profile used, versions made, timings
//!   source/         a clone of the file LightCraft grades (the RAW if any)
//!   natural.jpg     one file per version
//!   vivid.jpg
//!   adaptive.jpg
//!   notes.md        Claude's notes
//!   log.jsonl       the raw Claude run, for troubleshooting
//! ```
//!
//! The originals are never opened for writing: LightCraft works on clones
//! in `source/` (copy-on-write on APFS, so they take no extra space).

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::profiles::Profile;
use crate::scan::Photo;

pub const DIR: &str = ".gradewell";

#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum JobStatus {
    Queued,
    Running,
    Done,
    Failed,
    Cancelled,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    /// natural, vivid, adaptive or bw.
    pub name: String,
    /// File name inside the photo's work folder.
    pub file: String,
    /// One line on the look, such as "Black and white: strong shapes, mixed light".
    #[serde(default)]
    pub summary: String,
    /// The changes that mattered most, such as "Exposure +0.35".
    #[serde(default)]
    pub changes: Vec<String>,
    /// What Claude's own check of the render found, and what it fixed.
    #[serde(default)]
    pub review: String,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub photo_id: String,
    pub status: JobStatus,
    pub profile: Profile,
    #[serde(default)]
    pub versions: Vec<Version>,
    /// The type and main subject, as Claude read them.
    #[serde(default)]
    pub photo_type: String,
    /// What Claude saw before editing: purpose, light, problems.
    #[serde(default)]
    pub diagnosis: String,
    #[serde(default)]
    pub notes: String,
    /// The original file LightCraft graded: the RAW when there is one.
    #[serde(default)]
    pub graded_from: Option<String>,
    #[serde(default)]
    pub error: Option<String>,
    /// Seconds since the Unix epoch.
    pub queued_at: u64,
    #[serde(default)]
    pub started_at: Option<u64>,
    #[serde(default)]
    pub finished_at: Option<u64>,
    #[serde(default)]
    pub cost_usd: Option<f64>,
    /// Gradewell's measurement of each version against the original.
    #[serde(default)]
    pub audit: Option<super::audit::Audit>,
    /// Versions the user kept, and where they went.
    #[serde(default)]
    pub kept: Vec<Kept>,
    /// The work copies and versions were removed after keeping; only the
    /// notes remain.
    #[serde(default)]
    pub work_removed: bool,
}

/// One kept version.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Kept {
    pub version: String,
    /// Where the kept file now is.
    pub path: PathBuf,
    /// It took the original's place (Keep mode "replace").
    #[serde(default)]
    pub replaced: bool,
    /// Seconds since the Unix epoch.
    pub at: u64,
}

pub fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// The subfolder of a photo's work folder that holds the copies Claude edits.
pub const SOURCE: &str = "source";

/// The work folder for one photo.
pub fn photo_dir(album: &Path, photo_id: &str) -> PathBuf {
    album.join(DIR).join(sanitize(photo_id))
}

/// Keeps a photo id safe to use as a folder name.
fn sanitize(id: &str) -> String {
    let s: String = id
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '\0' => '_',
            c => c,
        })
        .collect();
    match s.as_str() {
        "" | "." | ".." => "_".into(),
        _ => s,
    }
}

/// Creates the work folder and clones the one file LightCraft grades into
/// `source/`: the RAW when the photo has one, the JPEG (or other image) only
/// when it is the photo's only file. LightCraft imports everything in
/// `source/`, so anything else left there from an earlier grade is removed.
/// Returns the clone and the folder.
pub fn prepare(album: &Path, photo: &Photo) -> std::io::Result<(PathBuf, PathBuf)> {
    let dir = photo_dir(album, &photo.id);
    let source = dir.join(SOURCE);
    std::fs::create_dir_all(&source)?;
    let original =
        photo.raw.as_ref().or(photo.image.as_ref()).ok_or_else(|| {
            std::io::Error::new(std::io::ErrorKind::NotFound, "photo has no files")
        })?;
    let name = original.file_name().ok_or_else(|| {
        std::io::Error::new(std::io::ErrorKind::InvalidInput, "photo has no file name")
    })?;
    for entry in std::fs::read_dir(&source)? {
        let entry = entry?;
        if entry.file_name() != name {
            let path = entry.path();
            if path.is_dir() {
                std::fs::remove_dir_all(&path)?;
            } else {
                std::fs::remove_file(&path)?;
            }
        }
    }
    let clone = source.join(name);
    if !clone.exists() {
        // On APFS, std::fs::copy makes a copy-on-write clone.
        std::fs::copy(original, &clone)?;
    }
    Ok((clone, dir))
}

pub fn write_job(dir: &Path, job: &Job) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let tmp = dir.join("job.json.tmp");
    let json = serde_json::to_string_pretty(job).map_err(std::io::Error::other)?;
    std::fs::write(&tmp, json)?;
    std::fs::rename(&tmp, dir.join("job.json"))
}

pub fn read_job(dir: &Path) -> Option<Job> {
    let s = std::fs::read_to_string(dir.join("job.json")).ok()?;
    serde_json::from_str(&s).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::profiles::starter_profiles;

    fn tempdir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("gradewell-ws-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn prepares_only_the_raw_and_leaves_originals_alone() {
        let album = tempdir("prep");
        std::fs::write(album.join("IMG_1.CR3"), b"raw").unwrap();
        std::fs::write(album.join("IMG_1.JPG"), b"jpg").unwrap();
        let photo = Photo {
            id: "IMG_1".into(),
            raw: Some(album.join("IMG_1.CR3")),
            image: Some(album.join("IMG_1.JPG")),
            kind: "CR3 + JPG".into(),
            job: None,
        };
        let (edit, dir) = prepare(&album, &photo).unwrap();
        assert_eq!(dir, album.join(".gradewell/IMG_1"));
        assert_eq!(edit, dir.join("source/IMG_1.CR3"));
        assert!(!dir.join("source/IMG_1.JPG").exists());
        assert_eq!(std::fs::read(album.join("IMG_1.CR3")).unwrap(), b"raw");
        assert!(album.join("IMG_1.JPG").is_file());
        // A JPEG clone left by an earlier grade is cleared away.
        std::fs::write(dir.join("source/IMG_1.JPG"), b"jpg").unwrap();
        prepare(&album, &photo).unwrap();
        let left: Vec<_> = std::fs::read_dir(dir.join("source"))
            .unwrap()
            .map(|e| e.unwrap().file_name())
            .collect();
        assert_eq!(left, vec![std::ffi::OsString::from("IMG_1.CR3")]);
        std::fs::remove_dir_all(&album).unwrap();
    }

    #[test]
    fn prepares_the_jpeg_when_it_is_the_only_file() {
        let album = tempdir("prep-jpg");
        std::fs::write(album.join("IMG_2.JPG"), b"jpg").unwrap();
        let photo = Photo {
            id: "IMG_2".into(),
            raw: None,
            image: Some(album.join("IMG_2.JPG")),
            kind: "JPG".into(),
            job: None,
        };
        let (edit, dir) = prepare(&album, &photo).unwrap();
        assert_eq!(edit, dir.join("source/IMG_2.JPG"));
        std::fs::remove_dir_all(&album).unwrap();
    }

    #[test]
    fn job_round_trip() {
        let dir = tempdir("job");
        let job = Job {
            photo_id: "IMG_1".into(),
            status: JobStatus::Done,
            profile: starter_profiles().profiles[0].clone(),
            versions: vec![Version {
                name: "natural".into(),
                file: "natural.jpg".into(),
                summary: "Balanced".into(),
                changes: vec!["Exposure +0.2".into()],
                review: "Whites were grey; raised them. 2 passes.".into(),
            }],
            photo_type: "Street, couple on steps".into(),
            diagnosis: "Flat overcast light.".into(),
            notes: "Fine light.".into(),
            graded_from: Some("IMG_1.CR3".into()),
            error: None,
            queued_at: 1,
            started_at: Some(2),
            finished_at: Some(3),
            cost_usd: None,
            audit: None,
            kept: vec![],
            work_removed: false,
        };
        write_job(&dir, &job).unwrap();
        assert_eq!(read_job(&dir), Some(job));
        assert_eq!(read_job(&dir.join("missing")), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn ids_cannot_escape_the_work_folder() {
        let album = Path::new("/a");
        assert_eq!(photo_dir(album, "../x"), Path::new("/a/.gradewell/.._x"));
        assert_eq!(photo_dir(album, ".."), Path::new("/a/.gradewell/_"));
    }
}
