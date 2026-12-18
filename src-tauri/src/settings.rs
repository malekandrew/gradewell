//! App settings, saved in `settings.json` in the app's data folder: how
//! photos are graded, what Keep and culling do, and update checks. Every
//! option is the user's choice.

use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

/// Where a kept version goes.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum KeepMode {
    /// Save it next to the original as `IMG_1-natural.jpg`. Nothing is moved.
    #[default]
    Beside,
    /// Put it in the photo's place: the original JPEG moves into an
    /// `Originals` folder and the kept version takes its name. A RAW file
    /// stays where it is unless `move_raw` is on.
    Replace,
    /// Export it to a folder, `Graded` inside the album unless one is chosen.
    Folder,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct KeepSettings {
    pub mode: KeepMode,
    /// For `Folder`: where to export. Empty means `<album>/Graded`.
    pub folder: Option<PathBuf>,
    /// For `Replace`: also move the RAW file into `Originals`.
    pub move_raw: bool,
    /// After keeping, delete the work copies and versions in `.gradewell`,
    /// leaving only Claude's notes.
    pub remove_work: bool,
}

/// Where rejected photos go when culling an album.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum RejectMode {
    /// The macOS Trash, so they can be put back.
    #[default]
    Trash,
    /// A `Rejected` folder inside the album.
    Folder,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct RejectSettings {
    pub mode: RejectMode,
}

/// The Claude model that grades. `Default` leaves the choice to the
/// Claude CLI and the user's plan.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum Model {
    #[default]
    Default,
    Opus,
    Sonnet,
}

impl Model {
    /// The value for `claude --model`, if any.
    pub fn cli_name(self) -> Option<&'static str> {
        match self {
            Model::Default => None,
            Model::Opus => Some("opus"),
            Model::Sonnet => Some("sonnet"),
        }
    }
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GradingSettings {
    pub model: Model,
    /// When Gradewell's measurement finds a problem, send it back to Claude
    /// for one fix pass. Off still measures and shows the findings.
    pub fix_pass: bool,
}

impl Default for GradingSettings {
    fn default() -> Self {
        Self {
            model: Model::Default,
            fix_pass: true,
        }
    }
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateSettings {
    /// Look for a new version each time Gradewell opens.
    pub check_on_start: bool,
}

impl Default for UpdateSettings {
    fn default() -> Self {
        Self {
            check_on_start: true,
        }
    }
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub grading: GradingSettings,
    pub keep: KeepSettings,
    pub reject: RejectSettings,
    pub updates: UpdateSettings,
}

#[derive(Debug, thiserror::Error)]
pub enum SettingsError {
    #[error("choose the folder to export to")]
    NoFolder,
    #[error("could not save settings: {0}")]
    Io(#[from] std::io::Error),
    #[error("could not save settings: {0}")]
    Json(#[from] serde_json::Error),
}

pub struct SettingsStore {
    file: PathBuf,
    state: Mutex<Settings>,
}

impl SettingsStore {
    /// Opens the store at `file`; a missing or unreadable file starts with defaults.
    pub fn open(file: PathBuf) -> Self {
        let state = std::fs::read_to_string(&file)
            .ok()
            .and_then(|s| serde_json::from_str::<Settings>(&s).ok())
            .unwrap_or_default();
        Self {
            file,
            state: Mutex::new(state),
        }
    }

    pub fn get(&self) -> Settings {
        self.state.lock().expect("settings lock").clone()
    }

    pub fn save(&self, mut settings: Settings) -> Result<Settings, SettingsError> {
        let keep = &mut settings.keep;
        if keep
            .folder
            .as_ref()
            .is_some_and(|f| f.as_os_str().is_empty())
        {
            keep.folder = None;
        }
        if let Some(f) = &keep.folder {
            if !f.is_absolute() {
                return Err(SettingsError::NoFolder);
            }
        }
        if let Some(dir) = self.file.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let tmp = self.file.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_string_pretty(&settings)?)?;
        std::fs::rename(&tmp, &self.file)?;
        *self.state.lock().expect("settings lock") = settings.clone();
        Ok(settings)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_keep_beside_and_round_trip() {
        let dir = std::env::temp_dir().join(format!("gradewell-settings-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let file = dir.join("settings.json");
        let store = SettingsStore::open(file.clone());
        assert_eq!(store.get().keep.mode, KeepMode::Beside);

        let mut s = store.get();
        s.keep.mode = KeepMode::Replace;
        s.keep.move_raw = true;
        store.save(s.clone()).unwrap();
        assert_eq!(SettingsStore::open(file).get(), s);

        let mut bad = s;
        bad.keep.folder = Some(PathBuf::from("relative/path"));
        assert!(matches!(store.save(bad), Err(SettingsError::NoFolder)));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn missing_fields_take_defaults() {
        let s: Settings = serde_json::from_str(r#"{"keep":{"mode":"folder"}}"#).unwrap();
        assert_eq!(s.keep.mode, KeepMode::Folder);
        assert!(!s.keep.remove_work);
        assert_eq!(s.reject.mode, RejectMode::Trash);
        // Settings saved before 1.5 still check for updates and fix problems.
        assert!(s.updates.check_on_start);
        assert!(s.grading.fix_pass);
        assert_eq!(s.grading.model, Model::Default);
        let s: Settings =
            serde_json::from_str(r#"{"grading":{"model":"sonnet","fixPass":false}}"#).unwrap();
        assert_eq!(s.grading.model.cli_name(), Some("sonnet"));
        assert!(!s.grading.fix_pass);
    }
}
