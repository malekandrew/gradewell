//! Grading profiles: which versions to make for each photo and which kinds
//! of change Claude may use. They live in `profiles.json` in the app's data
//! folder, together with the profile that is currently chosen.

use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Versions {
    /// Balanced and true to the scene.
    pub natural: bool,
    /// Punchy, contrasty and deep, pushed the way the photo wants.
    /// Called "strong" before 1.4; old profiles still load.
    #[serde(alias = "strong")]
    pub vivid: bool,
    /// An extra colour version Claude chooses for each photo.
    pub adaptive: bool,
    /// A black and white conversion tuned to the photo.
    #[serde(default)]
    pub bw: bool,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub versions: Versions,
    /// Allow crop and straighten; off keeps the full frame.
    pub crop: bool,
    /// Use AI sky and subject masks when the SAM 3 model is installed.
    pub ai_masks: bool,
    /// Add a subtle grain to every version, natural included.
    #[serde(default)]
    pub grain: bool,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProfileList {
    pub profiles: Vec<Profile>,
    pub active_id: String,
}

#[derive(Debug, thiserror::Error)]
pub enum ProfileError {
    #[error("give the profile a name")]
    EmptyName,
    #[error("another profile is already called “{0}”")]
    DuplicateName(String),
    #[error("choose at least one version to make")]
    NoVersions,
    #[error("no profile with that id")]
    NotFound,
    #[error("keep at least one profile")]
    LastProfile,
    #[error("could not save profiles: {0}")]
    Io(#[from] std::io::Error),
    #[error("could not save profiles: {0}")]
    Json(#[from] serde_json::Error),
}

/// The profiles a new install starts with.
pub fn starter_profiles() -> ProfileList {
    ProfileList {
        profiles: vec![
            Profile {
                id: "colour-only".into(),
                name: "Colour only".into(),
                versions: Versions {
                    natural: true,
                    vivid: false,
                    adaptive: false,
                    bw: false,
                },
                crop: false,
                ai_masks: false,
                grain: false,
            },
            Profile {
                id: "full-grade".into(),
                name: "Full grade".into(),
                versions: Versions {
                    natural: true,
                    vivid: true,
                    adaptive: true,
                    bw: false,
                },
                crop: true,
                ai_masks: true,
                grain: false,
            },
        ],
        active_id: "full-grade".into(),
    }
}

pub struct ProfileStore {
    file: PathBuf,
    state: Mutex<ProfileList>,
}

impl ProfileStore {
    /// Opens the store at `file`; a missing or unreadable file starts with
    /// the starter profiles.
    pub fn open(file: PathBuf) -> Self {
        let state = std::fs::read_to_string(&file)
            .ok()
            .and_then(|s| serde_json::from_str::<ProfileList>(&s).ok())
            .filter(|l| !l.profiles.is_empty())
            .map(|mut l| {
                if !l.profiles.iter().any(|p| p.id == l.active_id) {
                    l.active_id = l.profiles[0].id.clone();
                }
                l
            })
            .unwrap_or_else(starter_profiles);
        Self {
            file,
            state: Mutex::new(state),
        }
    }

    pub fn list(&self) -> ProfileList {
        self.state.lock().expect("profile lock").clone()
    }

    /// Creates the profile (empty id) or replaces the one with the same id.
    pub fn save(&self, mut profile: Profile) -> Result<Profile, ProfileError> {
        profile.name = profile.name.trim().to_string();
        if profile.name.is_empty() {
            return Err(ProfileError::EmptyName);
        }
        let v = &profile.versions;
        if !(v.natural || v.vivid || v.adaptive || v.bw) {
            return Err(ProfileError::NoVersions);
        }
        let mut state = self.state.lock().expect("profile lock");
        if state
            .profiles
            .iter()
            .any(|p| p.id != profile.id && p.name.eq_ignore_ascii_case(&profile.name))
        {
            return Err(ProfileError::DuplicateName(profile.name));
        }
        if profile.id.is_empty() {
            profile.id = new_id(&profile.name, &state.profiles);
            state.profiles.push(profile.clone());
        } else {
            let slot = state
                .profiles
                .iter_mut()
                .find(|p| p.id == profile.id)
                .ok_or(ProfileError::NotFound)?;
            *slot = profile.clone();
        }
        self.persist(&state)?;
        Ok(profile)
    }

    pub fn delete(&self, id: &str) -> Result<ProfileList, ProfileError> {
        let mut state = self.state.lock().expect("profile lock");
        if !state.profiles.iter().any(|p| p.id == id) {
            return Err(ProfileError::NotFound);
        }
        if state.profiles.len() == 1 {
            return Err(ProfileError::LastProfile);
        }
        state.profiles.retain(|p| p.id != id);
        if state.active_id == id {
            state.active_id = state.profiles[0].id.clone();
        }
        self.persist(&state)?;
        Ok(state.clone())
    }

    pub fn set_active(&self, id: &str) -> Result<(), ProfileError> {
        let mut state = self.state.lock().expect("profile lock");
        if !state.profiles.iter().any(|p| p.id == id) {
            return Err(ProfileError::NotFound);
        }
        state.active_id = id.to_string();
        self.persist(&state)
    }

    fn persist(&self, state: &ProfileList) -> Result<(), ProfileError> {
        if let Some(dir) = self.file.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let tmp = self.file.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_string_pretty(state)?)?;
        std::fs::rename(&tmp, &self.file)?;
        Ok(())
    }
}

/// A readable, unique id from the name, such as `night-street-2`.
fn new_id(name: &str, existing: &[Profile]) -> String {
    let mut base: String = name
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    base = base
        .split('-')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    if base.is_empty() {
        base = "profile".into();
    }
    let mut id = base.clone();
    let mut n = 2;
    while existing.iter().any(|p| p.id == id) {
        id = format!("{base}-{n}");
        n += 1;
    }
    id
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store(tag: &str) -> (ProfileStore, PathBuf) {
        let d =
            std::env::temp_dir().join(format!("gradewell-profiles-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        let file = d.join("profiles.json");
        (ProfileStore::open(file.clone()), file)
    }

    fn draft(name: &str) -> Profile {
        Profile {
            id: String::new(),
            name: name.into(),
            versions: Versions {
                natural: true,
                vivid: false,
                adaptive: true,
                bw: false,
            },
            crop: false,
            ai_masks: false,
            grain: false,
        }
    }

    #[test]
    fn starts_with_two_profiles() {
        let (s, _) = store("start");
        let l = s.list();
        assert_eq!(l.profiles.len(), 2);
        assert_eq!(l.active_id, "full-grade");
    }

    #[test]
    fn create_edit_activate_delete_and_persist() {
        let (s, file) = store("crud");
        let p = s.save(draft("  Night street ")).unwrap();
        assert_eq!(p.id, "night-street");
        assert_eq!(p.name, "Night street");

        let mut edited = p.clone();
        edited.crop = true;
        s.save(edited).unwrap();
        s.set_active(&p.id).unwrap();

        let reopened = ProfileStore::open(file.clone());
        let l = reopened.list();
        assert_eq!(l.active_id, "night-street");
        assert!(l.profiles.iter().find(|x| x.id == p.id).unwrap().crop);

        let after = reopened.delete(&p.id).unwrap();
        assert_eq!(after.profiles.len(), 2);
        // Deleting the active profile falls back to the first one.
        assert_eq!(after.active_id, "colour-only");
        std::fs::remove_dir_all(file.parent().unwrap()).unwrap();
    }

    #[test]
    fn validation() {
        let (s, _) = store("valid");
        assert!(matches!(s.save(draft("  ")), Err(ProfileError::EmptyName)));
        assert!(matches!(
            s.save(draft("full GRADE")),
            Err(ProfileError::DuplicateName(_))
        ));
        let mut none = draft("Nothing");
        none.versions = Versions {
            natural: false,
            vivid: false,
            adaptive: false,
            bw: false,
        };
        assert!(matches!(s.save(none), Err(ProfileError::NoVersions)));
        let mut mono = draft("Mono");
        mono.versions = Versions {
            natural: false,
            vivid: false,
            adaptive: false,
            bw: true,
        };
        assert!(s.save(mono).is_ok());
        assert!(matches!(s.set_active("nope"), Err(ProfileError::NotFound)));
    }

    #[test]
    fn keeps_at_least_one_profile() {
        let (s, _) = store("last");
        s.delete("colour-only").unwrap();
        assert!(matches!(
            s.delete("full-grade"),
            Err(ProfileError::LastProfile)
        ));
    }

    #[test]
    fn unique_ids() {
        let (s, _) = store("ids");
        let a = s.save(draft("B&W")).unwrap();
        assert_eq!(a.id, "b-w");
        let mut renamed = draft("B W");
        renamed.name = "B W".into();
        assert_eq!(s.save(renamed).unwrap().id, "b-w-2");
    }

    #[test]
    fn profiles_saved_before_black_and_white_still_load() {
        let old = r#"{"natural":true,"strong":false,"adaptive":true}"#;
        let v: Versions = serde_json::from_str(old).unwrap();
        assert!(!v.bw);
    }
}
