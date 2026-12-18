//! Keeping and discarding graded versions. What Keep does is the user's
//! setting (see `settings::KeepMode`). Nothing is ever overwritten: a name
//! that is taken gets " 2", " 3" and so on, and originals are only moved,
//! never deleted.

use std::path::{Path, PathBuf};

use super::workspace::{self, Job, JobStatus, Kept};
use crate::scan::Photo;
use crate::settings::{KeepMode, KeepSettings};

/// The folder that `Replace` moves originals into.
pub const ORIGINALS: &str = "Originals";
/// The default export folder inside the album for `Folder`.
pub const GRADED: &str = "Graded";

#[derive(Debug, thiserror::Error)]
pub enum KeepError {
    #[error("this photo has not been graded")]
    NotGraded,
    #[error("its work files were already removed")]
    WorkRemoved,
    #[error("choose at least one version to keep")]
    NothingChosen,
    #[error("there is no {0} version of this photo")]
    NoSuchVersion(String),
    #[error("could not keep it: {0}")]
    Io(#[from] std::io::Error),
}

/// Keeps `versions` of `photo` as `settings` say, records them in the job
/// and returns the updated job.
pub fn keep(
    album: &Path,
    photo: &Photo,
    versions: &[String],
    settings: &KeepSettings,
) -> Result<Job, KeepError> {
    let dir = workspace::photo_dir(album, &photo.id);
    let mut job = workspace::read_job(&dir).ok_or(KeepError::NotGraded)?;
    if job.status != JobStatus::Done {
        return Err(KeepError::NotGraded);
    }
    if job.work_removed {
        return Err(KeepError::WorkRemoved);
    }
    if versions.is_empty() {
        return Err(KeepError::NothingChosen);
    }
    // Check every version first so a bad request changes nothing.
    let mut sources = Vec::new();
    for name in versions {
        let v = job
            .versions
            .iter()
            .find(|v| &v.name == name)
            .ok_or_else(|| KeepError::NoSuchVersion(name.clone()))?;
        let src = dir.join(&v.file);
        if !src.is_file() {
            return Err(KeepError::NoSuchVersion(name.clone()));
        }
        sources.push((name.clone(), src));
    }

    let mut kept = Vec::new();
    for (i, (name, src)) in sources.iter().enumerate() {
        let (dest, replaced) = match settings.mode {
            KeepMode::Replace if i == 0 => (replace_original(album, photo, settings)?, true),
            KeepMode::Beside | KeepMode::Replace => (
                unique(&album.join(format!("{}-{name}.jpg", photo.id))),
                false,
            ),
            KeepMode::Folder => {
                let folder = settings
                    .folder
                    .clone()
                    .unwrap_or_else(|| album.join(GRADED));
                std::fs::create_dir_all(&folder)?;
                (
                    unique(&folder.join(format!("{}-{name}.jpg", photo.id))),
                    false,
                )
            }
        };
        std::fs::copy(src, &dest)?;
        kept.push(Kept {
            version: name.clone(),
            path: dest,
            replaced,
            at: workspace::now(),
        });
    }
    job.kept.extend(kept);

    if settings.remove_work {
        remove_work(&dir, &job)?;
        job.work_removed = true;
    }
    workspace::write_job(&dir, &job)?;
    Ok(job)
}

/// Moves the photo's original JPEG (and the RAW, if asked) into
/// `Originals`, and returns the path the kept version should take.
fn replace_original(
    album: &Path,
    photo: &Photo,
    settings: &KeepSettings,
) -> Result<PathBuf, KeepError> {
    let originals = album.join(ORIGINALS);
    let target = match &photo.image {
        // Take the original JPEG's own name, so the RAW still pairs with it.
        Some(image) if is_jpeg(image) => image.clone(),
        _ => album.join(format!("{}.jpg", photo.id)),
    };
    let mut to_move: Vec<&PathBuf> = photo.image.iter().collect();
    if settings.move_raw {
        to_move.extend(photo.raw.iter());
    }
    for file in to_move {
        if file.is_file() {
            std::fs::create_dir_all(&originals)?;
            let name = file.file_name().expect("a photo file has a name");
            std::fs::rename(file, unique(&originals.join(name)))?;
        }
    }
    Ok(unique(&target))
}

/// Removes the work copies and version files, keeping the job and notes.
fn remove_work(dir: &Path, job: &Job) -> std::io::Result<()> {
    let _ = std::fs::remove_dir_all(dir.join(workspace::SOURCE));
    for v in &job.versions {
        let _ = std::fs::remove_file(dir.join(&v.file));
    }
    let _ = std::fs::remove_file(dir.join("log.jsonl"));
    Ok(())
}

/// Forgets a photo's grading: deletes its work folder, which holds only
/// files Gradewell made. Kept files and originals are not touched.
pub fn discard(album: &Path, photo_id: &str) -> std::io::Result<()> {
    let dir = workspace::photo_dir(album, photo_id);
    // photo_dir sanitises the id, so this stays inside .gradewell.
    if dir.starts_with(album.join(workspace::DIR)) && dir.is_dir() {
        std::fs::remove_dir_all(dir)?;
    }
    Ok(())
}

fn is_jpeg(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("jpg") || e.eq_ignore_ascii_case("jpeg"))
}

/// `path`, or `name 2.ext`, `name 3.ext`… if it is taken.
pub(crate) fn unique(path: &Path) -> PathBuf {
    if !path.exists() {
        return path.to_path_buf();
    }
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("photo");
    let ext = path.extension().and_then(|e| e.to_str());
    (2..)
        .map(|n| {
            let name = match ext {
                Some(e) => format!("{stem} {n}.{e}"),
                None => format!("{stem} {n}"),
            };
            path.with_file_name(name)
        })
        .find(|p| !p.exists())
        .expect("some name is free")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::grade::workspace::{write_job, Version};
    use crate::profiles::starter_profiles;

    fn album(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("gradewell-keep-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// A graded photo IMG_1 (CR3 + JPG) with natural and adaptive versions.
    fn graded(album: &Path) -> Photo {
        std::fs::write(album.join("IMG_1.CR3"), b"raw").unwrap();
        std::fs::write(album.join("IMG_1.JPG"), b"original").unwrap();
        let dir = workspace::photo_dir(album, "IMG_1");
        std::fs::create_dir_all(dir.join(workspace::SOURCE)).unwrap();
        std::fs::write(dir.join("natural.jpg"), b"natural").unwrap();
        std::fs::write(dir.join("adaptive.jpg"), b"adaptive").unwrap();
        let v = |n: &str| Version {
            name: n.into(),
            file: format!("{n}.jpg"),
            summary: String::new(),
            changes: vec![],
            review: String::new(),
        };
        let job = Job {
            photo_id: "IMG_1".into(),
            status: JobStatus::Done,
            profile: starter_profiles().profiles[1].clone(),
            versions: vec![v("natural"), v("adaptive")],
            photo_type: String::new(),
            diagnosis: String::new(),
            notes: "n".into(),
            graded_from: None,
            error: None,
            queued_at: 0,
            started_at: None,
            finished_at: None,
            cost_usd: None,
            audit: None,
            kept: vec![],
            work_removed: false,
        };
        write_job(&dir, &job).unwrap();
        crate::scan::scan(album)
            .unwrap()
            .into_iter()
            .find(|p| p.id == "IMG_1")
            .unwrap()
    }

    fn read(p: &Path) -> String {
        std::fs::read_to_string(p).unwrap()
    }

    #[test]
    fn beside_copies_next_to_the_original_and_never_overwrites() {
        let a = album("beside");
        let photo = graded(&a);
        std::fs::write(a.join("IMG_1-natural.jpg"), b"someone else's").unwrap();
        let job = keep(&a, &photo, &["natural".into()], &KeepSettings::default()).unwrap();
        assert_eq!(job.kept[0].path, a.join("IMG_1-natural 2.jpg"));
        assert_eq!(read(&a.join("IMG_1-natural 2.jpg")), "natural");
        assert_eq!(read(&a.join("IMG_1-natural.jpg")), "someone else's");
        assert_eq!(read(&a.join("IMG_1.JPG")), "original");
        // The record survives a rescan.
        let again = workspace::read_job(&workspace::photo_dir(&a, "IMG_1")).unwrap();
        assert_eq!(again.kept.len(), 1);
        // The kept copy is not listed as a photo of its own.
        let photos = crate::scan::scan(&a).unwrap();
        assert_eq!(photos.len(), 2, "IMG_1 and the stranger's file: {photos:?}");
        assert!(photos.iter().all(|p| p.id != "IMG_1-natural 2"));
        std::fs::remove_dir_all(&a).unwrap();
    }

    #[test]
    fn replace_moves_the_original_jpeg_and_takes_its_name() {
        let a = album("replace");
        let photo = graded(&a);
        let settings = KeepSettings {
            mode: KeepMode::Replace,
            ..Default::default()
        };
        let job = keep(
            &a,
            &photo,
            &["adaptive".into(), "natural".into()],
            &settings,
        )
        .unwrap();
        assert_eq!(read(&a.join("IMG_1.JPG")), "adaptive");
        assert_eq!(read(&a.join(ORIGINALS).join("IMG_1.JPG")), "original");
        assert!(a.join("IMG_1.CR3").is_file(), "the RAW stays unless asked");
        assert!(job.kept[0].replaced);
        // A second version goes beside.
        assert_eq!(read(&a.join("IMG_1-natural.jpg")), "natural");
        std::fs::remove_dir_all(&a).unwrap();
    }

    #[test]
    fn replace_can_move_the_raw_too() {
        let a = album("replace-raw");
        let photo = graded(&a);
        let settings = KeepSettings {
            mode: KeepMode::Replace,
            move_raw: true,
            ..Default::default()
        };
        keep(&a, &photo, &["natural".into()], &settings).unwrap();
        assert!(a.join(ORIGINALS).join("IMG_1.CR3").is_file());
        assert!(!a.join("IMG_1.CR3").exists());
        std::fs::remove_dir_all(&a).unwrap();
    }

    #[test]
    fn folder_exports_and_can_remove_the_work() {
        let a = album("folder");
        let photo = graded(&a);
        let settings = KeepSettings {
            mode: KeepMode::Folder,
            remove_work: true,
            ..Default::default()
        };
        let job = keep(&a, &photo, &["natural".into()], &settings).unwrap();
        assert_eq!(read(&a.join(GRADED).join("IMG_1-natural.jpg")), "natural");
        assert!(job.work_removed);
        let dir = workspace::photo_dir(&a, "IMG_1");
        assert!(!dir.join("natural.jpg").exists());
        assert!(!dir.join(workspace::SOURCE).exists());
        assert!(dir.join("job.json").is_file());
        assert!(matches!(
            keep(&a, &photo, &["natural".into()], &settings),
            Err(KeepError::WorkRemoved)
        ));
        std::fs::remove_dir_all(&a).unwrap();
    }

    #[test]
    fn bad_requests_change_nothing() {
        let a = album("bad");
        let photo = graded(&a);
        let s = KeepSettings::default();
        assert!(matches!(
            keep(&a, &photo, &[], &s),
            Err(KeepError::NothingChosen)
        ));
        assert!(matches!(
            keep(&a, &photo, &["natural".into(), "bw".into()], &s),
            Err(KeepError::NoSuchVersion(_))
        ));
        assert!(!a.join("IMG_1-natural.jpg").exists());
        std::fs::remove_dir_all(&a).unwrap();
    }

    #[test]
    fn discard_removes_only_the_work_folder() {
        let a = album("discard");
        let photo = graded(&a);
        keep(&a, &photo, &["natural".into()], &KeepSettings::default()).unwrap();
        discard(&a, "IMG_1").unwrap();
        assert!(!workspace::photo_dir(&a, "IMG_1").exists());
        assert!(a.join("IMG_1-natural.jpg").is_file());
        assert!(a.join("IMG_1.JPG").is_file());
        std::fs::remove_dir_all(&a).unwrap();
    }
}
