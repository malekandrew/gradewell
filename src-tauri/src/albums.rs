//! The list of albums. An album is only a pointer to a folder on disk; the
//! list lives in `albums.json` in the app's data folder, and removing an
//! album never touches the folder or its photos.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Album {
    pub id: String,
    pub name: String,
    pub path: PathBuf,
    /// Seconds since the Unix epoch.
    pub added_at: u64,
}

#[derive(Serialize, Deserialize, Default)]
struct File {
    albums: Vec<Album>,
}

#[derive(Debug, thiserror::Error)]
pub enum AlbumError {
    #[error("that is not a folder")]
    NotAFolder,
    #[error("no album with that id")]
    NotFound,
    #[error("could not save the album list: {0}")]
    Io(#[from] std::io::Error),
    #[error("could not save the album list: {0}")]
    Json(#[from] serde_json::Error),
}

pub struct AlbumStore {
    file: PathBuf,
    albums: Mutex<Vec<Album>>,
}

impl AlbumStore {
    /// Opens the store at `file`. A missing or unreadable file starts empty.
    pub fn open(file: PathBuf) -> Self {
        let albums = std::fs::read_to_string(&file)
            .ok()
            .and_then(|s| serde_json::from_str::<File>(&s).ok())
            .map(|f| f.albums)
            .unwrap_or_default();
        Self {
            file,
            albums: Mutex::new(albums),
        }
    }

    pub fn list(&self) -> Vec<Album> {
        self.albums.lock().expect("album lock").clone()
    }

    pub fn get(&self, id: &str) -> Result<Album, AlbumError> {
        self.list()
            .into_iter()
            .find(|a| a.id == id)
            .ok_or(AlbumError::NotFound)
    }

    /// Adds `folder` as an album. Adding a folder that is already an album
    /// returns the existing one.
    pub fn add(&self, folder: &Path) -> Result<Album, AlbumError> {
        if !folder.is_dir() {
            return Err(AlbumError::NotAFolder);
        }
        let path = folder.canonicalize()?;
        let mut albums = self.albums.lock().expect("album lock");
        if let Some(existing) = albums.iter().find(|a| a.path == path) {
            return Ok(existing.clone());
        }
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| path.display().to_string());
        let album = Album {
            id: album_id(&path),
            name,
            path,
            added_at: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0),
        };
        albums.push(album.clone());
        self.save(&albums)?;
        Ok(album)
    }

    /// Forgets an album. The folder and its photos are left as they are.
    pub fn remove(&self, id: &str) -> Result<(), AlbumError> {
        let mut albums = self.albums.lock().expect("album lock");
        let before = albums.len();
        albums.retain(|a| a.id != id);
        if albums.len() == before {
            return Err(AlbumError::NotFound);
        }
        self.save(&albums)
    }

    fn save(&self, albums: &[Album]) -> Result<(), AlbumError> {
        if let Some(dir) = self.file.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let json = serde_json::to_string_pretty(&File {
            albums: albums.to_vec(),
        })?;
        // Write then rename, so a crash never leaves a half-written list.
        let tmp = self.file.with_extension("json.tmp");
        std::fs::write(&tmp, json)?;
        std::fs::rename(&tmp, &self.file)?;
        Ok(())
    }
}

/// A stable id for a folder path.
fn album_id(path: &Path) -> String {
    format!(
        "{:016x}",
        crate::hash::fnv1a(path.to_string_lossy().as_bytes())
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tempdir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("gradewell-albums-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn add_list_remove_and_persist() {
        let d = tempdir("store");
        let photos = d.join("Brooklyn Bridge");
        std::fs::create_dir_all(&photos).unwrap();
        let file = d.join("data/albums.json");

        let store = AlbumStore::open(file.clone());
        let a = store.add(&photos).unwrap();
        assert_eq!(a.name, "Brooklyn Bridge");
        // Adding the same folder again returns the same album.
        assert_eq!(store.add(&photos).unwrap().id, a.id);
        assert_eq!(store.list().len(), 1);

        let reopened = AlbumStore::open(file.clone());
        assert_eq!(reopened.list(), vec![a.clone()]);

        reopened.remove(&a.id).unwrap();
        assert!(AlbumStore::open(file).list().is_empty());
        // The photos folder is untouched.
        assert!(photos.is_dir());
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn rejects_files_and_unknown_ids() {
        let d = tempdir("errors");
        std::fs::write(d.join("x.jpg"), b"x").unwrap();
        let store = AlbumStore::open(d.join("albums.json"));
        assert!(matches!(
            store.add(&d.join("x.jpg")),
            Err(AlbumError::NotAFolder)
        ));
        assert!(matches!(store.remove("nope"), Err(AlbumError::NotFound)));
        std::fs::remove_dir_all(&d).unwrap();
    }
}
