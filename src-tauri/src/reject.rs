//! Culling: rejected photos leave the album. Their RAW and JPEG go to the
//! Trash (or a `Rejected` folder in the album, as the setting says), never
//! deleted outright, and their grading work is removed.

use std::path::{Path, PathBuf};

use crate::grade::keep;
use crate::scan::Photo;
use crate::settings::RejectMode;

/// The folder rejected photos go to when the setting says so.
pub const REJECTED: &str = "Rejected";

#[derive(Debug, thiserror::Error)]
pub enum RejectError {
    #[error("could not move {0} to the Trash: {1}. Choose the Rejected folder option instead.")]
    Trash(String, String),
    #[error("could not move the photo: {0}")]
    Io(#[from] std::io::Error),
}

/// Moves a photo's files out of the album and removes its grading work.
pub fn reject(album: &Path, photo: &Photo, mode: RejectMode) -> Result<(), RejectError> {
    let files: Vec<&PathBuf> = [&photo.raw, &photo.image]
        .into_iter()
        .flatten()
        .filter(|p| p.starts_with(album) && p.is_file())
        .collect();
    match mode {
        RejectMode::Folder => {
            let dir = album.join(REJECTED);
            std::fs::create_dir_all(&dir)?;
            for f in files {
                let name = f.file_name().unwrap_or_default();
                std::fs::rename(f, keep::unique(&dir.join(name)))?;
            }
        }
        RejectMode::Trash => {
            for f in files {
                to_trash(f)?;
            }
        }
    }
    // The work folder only held copies and versions of this photo.
    keep::discard(album, &photo.id)?;
    Ok(())
}

/// Moves a file to the Trash. Uses macOS's own `trash` tool (macOS 15+),
/// which works on any volume and keeps Put Back; otherwise moves the file
/// into the user's Trash folder.
fn to_trash(file: &Path) -> Result<(), RejectError> {
    let name = file.display().to_string();
    let system = Path::new("/usr/bin/trash");
    if system.is_file() {
        let out = std::process::Command::new(system)
            .arg(file)
            .output()
            .map_err(|e| RejectError::Trash(name.clone(), e.to_string()))?;
        if out.status.success() && !file.exists() {
            return Ok(());
        }
    }
    let trash = dirs::home_dir()
        .map(|h| h.join(".Trash"))
        .filter(|t| t.is_dir())
        .ok_or_else(|| RejectError::Trash(name.clone(), "no Trash folder found".into()))?;
    let target = keep::unique(&trash.join(file.file_name().unwrap_or_default()));
    std::fs::rename(file, target).map_err(|e| RejectError::Trash(name, e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejected_files_move_to_the_rejected_folder_and_work_goes() {
        let album = std::env::temp_dir().join(format!("gradewell-reject-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&album);
        std::fs::create_dir_all(album.join(".gradewell/IMG_1")).unwrap();
        std::fs::create_dir_all(album.join(REJECTED)).unwrap();
        std::fs::write(album.join("IMG_1.CR3"), b"raw").unwrap();
        std::fs::write(album.join("IMG_1.JPG"), b"jpg").unwrap();
        // A file of the same name already rejected earlier.
        std::fs::write(album.join(REJECTED).join("IMG_1.JPG"), b"old").unwrap();
        let photo = Photo {
            id: "IMG_1".into(),
            raw: Some(album.join("IMG_1.CR3")),
            image: Some(album.join("IMG_1.JPG")),
            kind: "CR3 + JPG".into(),
            job: None,
        };
        reject(&album, &photo, RejectMode::Folder).unwrap();
        assert!(!album.join("IMG_1.CR3").exists());
        assert!(!album.join("IMG_1.JPG").exists());
        assert!(album.join(REJECTED).join("IMG_1.CR3").is_file());
        assert_eq!(
            std::fs::read(album.join(REJECTED).join("IMG_1 2.JPG")).unwrap(),
            b"jpg"
        );
        assert!(!album.join(".gradewell/IMG_1").exists());
        std::fs::remove_dir_all(&album).unwrap();
    }
}
