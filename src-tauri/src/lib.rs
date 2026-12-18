//! Gradewell's Rust core: everything that touches the file system, the
//! Claude CLI or LightCraft lives here, and the web UI calls it through
//! Tauri commands.

mod albums;
mod grade;
mod hash;
#[cfg(desktop)]
mod menu;
mod profiles;
mod reject;
mod scan;
mod settings;
mod setup;
mod thumbs;
mod tools;

use serde::Serialize;
use tauri::{Manager, State};

use albums::{Album, AlbumStore};
use profiles::{Profile, ProfileList, ProfileStore};
use settings::{Settings, SettingsStore};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: String,
    skills_version: Option<String>,
}

/// Basic facts the UI shows in its footer and About box.
#[tauri::command]
fn app_info(app: tauri::AppHandle) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        skills_version: setup::bundled_skills_version(&app),
    }
}

/// Runs every setup check (Claude CLI, LightCraft, its MCP server, SAM 3).
#[tauri::command]
async fn run_setup_check(app: tauri::AppHandle) -> Result<setup::SetupReport, String> {
    tauri::async_runtime::spawn_blocking(move || setup::run(&app))
        .await
        .map_err(|e| e.to_string())
}

/// The saved albums, in the order they were added.
#[tauri::command]
fn list_albums(store: State<'_, AlbumStore>) -> Vec<Album> {
    store.list()
}

/// Adds a folder as an album. Nothing is imported or copied.
#[tauri::command]
fn add_album(
    app: tauri::AppHandle,
    store: State<'_, AlbumStore>,
    path: String,
) -> Result<Album, String> {
    let album = store
        .add(std::path::Path::new(&path))
        .map_err(|e| e.to_string())?;
    allow_album(&app, &album.path);
    Ok(album)
}

/// Lets the web view load an album's photos and graded versions at full
/// size: the album folder itself, the `Originals` and `Graded` folders
/// that Keep may make, and everything in its `.gradewell` work folder.
fn allow_album(app: &tauri::AppHandle, folder: &std::path::Path) {
    let scope = app.asset_protocol_scope();
    for dir in [
        folder.to_path_buf(),
        folder.join(grade::keep::ORIGINALS),
        folder.join(grade::keep::GRADED),
    ] {
        let _ = scope.allow_directory(dir, false);
    }
    let _ = scope.allow_directory(folder.join(grade::workspace::DIR), true);
}

/// Forgets an album. Its folder and photos stay as they are.
#[tauri::command]
fn remove_album(store: State<'_, AlbumStore>, id: String) -> Result<(), String> {
    store.remove(&id).map_err(|e| e.to_string())
}

/// Lists an album's photos, read in place from its folder. Grades cut off
/// by Gradewell closing are marked failed on the way.
#[tauri::command]
async fn scan_album(
    app: tauri::AppHandle,
    store: State<'_, AlbumStore>,
    id: String,
) -> Result<Vec<scan::Photo>, String> {
    let album = store.get(&id).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut photos = scan::scan(&album.path).map_err(|e| e.to_string())?;
        app.state::<grade::Queue>()
            .recover_interrupted(&album, &mut photos);
        Ok(photos)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Returns the path of a cached image of a photo file inside an album:
/// a grid thumbnail by default, a large preview (`size` 2560) for the
/// review view, or the full-size file (`size` 0).
#[tauri::command]
async fn thumbnail(
    app: tauri::AppHandle,
    store: State<'_, AlbumStore>,
    path: String,
    size: Option<u32>,
) -> Result<String, String> {
    let size = size.unwrap_or(thumbs::SIZE);
    if ![thumbs::SIZE, thumbs::PREVIEW, thumbs::FULL].contains(&size) {
        return Err("unsupported image size".into());
    }
    let src = std::path::PathBuf::from(&path);
    // Only make thumbnails for files inside a known album.
    let escapes = src
        .components()
        .any(|c| matches!(c, std::path::Component::ParentDir));
    if escapes || !store.list().iter().any(|a| src.starts_with(&a.path)) {
        return Err("that file is not in an album".into());
    }
    let cache = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("thumbs");
    tauri::async_runtime::spawn_blocking(move || thumbs::thumbnail(&src, &cache, size))
        .await
        .map_err(|e| e.to_string())?
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

/// The saved grading profiles and which one is chosen.
#[tauri::command]
fn list_profiles(store: State<'_, ProfileStore>) -> ProfileList {
    store.list()
}

/// Creates a profile (empty id) or updates one.
#[tauri::command]
fn save_profile(store: State<'_, ProfileStore>, profile: Profile) -> Result<Profile, String> {
    store.save(profile).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_profile(store: State<'_, ProfileStore>, id: String) -> Result<ProfileList, String> {
    store.delete(&id).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_active_profile(store: State<'_, ProfileStore>, id: String) -> Result<(), String> {
    store.set_active(&id).map_err(|e| e.to_string())
}

/// The app settings, such as what Keep does.
#[tauri::command]
fn get_settings(store: State<'_, SettingsStore>) -> Settings {
    store.get()
}

#[tauri::command]
fn save_settings(store: State<'_, SettingsStore>, settings: Settings) -> Result<Settings, String> {
    store.save(settings).map_err(|e| e.to_string())
}

/// Queues photos for grading with the chosen profile.
#[tauri::command]
async fn grade_photos(
    app: tauri::AppHandle,
    albums: State<'_, AlbumStore>,
    profiles: State<'_, ProfileStore>,
    queue: State<'_, grade::Queue>,
    album_id: String,
    photo_ids: Vec<String>,
) -> Result<(), String> {
    let album = albums.get(&album_id).map_err(|e| e.to_string())?;
    let list = profiles.list();
    let profile = list
        .profiles
        .iter()
        .find(|p| p.id == list.active_id)
        .cloned()
        .ok_or("no profile is chosen")?;
    let path = album.path.clone();
    let photos = tauri::async_runtime::spawn_blocking(move || scan::scan(&path))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    let chosen: Vec<_> = photos
        .into_iter()
        .filter(|p| photo_ids.contains(&p.id))
        .collect();
    if chosen.is_empty() {
        return Err("none of those photos are in the album any more".into());
    }
    queue.enqueue(&app, &album, chosen, &profile);
    Ok(())
}

/// Finds one photo of an album by id, scanning its folder.
fn find_photo(
    albums: &AlbumStore,
    album_id: &str,
    photo_id: &str,
) -> Result<(Album, scan::Photo), String> {
    let album = albums.get(album_id).map_err(|e| e.to_string())?;
    let photo = scan::scan(&album.path)
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|p| p.id == photo_id)
        .ok_or("that photo is no longer in the album")?;
    Ok((album, photo))
}

/// Keeps the chosen versions of a graded photo, as the Keep setting says.
#[tauri::command]
async fn keep_versions(
    albums: State<'_, AlbumStore>,
    settings: State<'_, SettingsStore>,
    album_id: String,
    photo_id: String,
    versions: Vec<String>,
) -> Result<grade::workspace::Job, String> {
    let (album, photo) = find_photo(&albums, &album_id, &photo_id)?;
    let keep = settings.get().keep;
    tauri::async_runtime::spawn_blocking(move || {
        grade::keep::keep(&album.path, &photo, &versions, &keep)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

/// Throws away a photo's grading work. Originals and kept files stay.
#[tauri::command]
async fn discard_grading(
    albums: State<'_, AlbumStore>,
    album_id: String,
    photo_id: String,
) -> Result<(), String> {
    let album = albums.get(&album_id).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || grade::keep::discard(&album.path, &photo_id))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Rejected {
    photo_id: String,
    error: Option<String>,
}

/// Culling: moves the photos' files to the Trash or the Rejected folder,
/// as the setting says. Returns how each photo went.
#[tauri::command]
async fn reject_photos(
    albums: State<'_, AlbumStore>,
    settings: State<'_, SettingsStore>,
    album_id: String,
    photo_ids: Vec<String>,
) -> Result<Vec<Rejected>, String> {
    let album = albums.get(&album_id).map_err(|e| e.to_string())?;
    let mode = settings.get().reject.mode;
    tauri::async_runtime::spawn_blocking(move || {
        let photos = scan::scan(&album.path).map_err(|e| e.to_string())?;
        Ok(photo_ids
            .into_iter()
            .map(|id| {
                let error = match photos.iter().find(|p| p.id == id) {
                    Some(photo) => reject::reject(&album.path, photo, mode)
                        .err()
                        .map(|e| e.to_string()),
                    None => Some("that photo is no longer in the album".into()),
                };
                Rejected {
                    photo_id: id,
                    error,
                }
            })
            .collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Stops the photo being graded and clears the queue.
#[tauri::command]
fn cancel_grading(app: tauri::AppHandle, queue: State<'_, grade::Queue>) {
    queue.cancel_all(&app);
}

/// Where the grading queue is now.
#[tauri::command]
fn grading_state(queue: State<'_, grade::Queue>) -> grade::Progress {
    queue.snapshot()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            let albums = AlbumStore::open(data.join("albums.json"));
            for album in albums.list() {
                allow_album(app.handle(), &album.path);
            }
            app.manage(albums);
            app.manage(ProfileStore::open(data.join("profiles.json")));
            app.manage(SettingsStore::open(data.join("settings.json")));
            app.manage(grade::Queue::default());
            #[cfg(desktop)]
            {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
                app.set_menu(menu::build(app.handle())?)?;
                app.on_menu_event(|app, event| menu::handle(app, event.id().as_ref()));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            run_setup_check,
            list_albums,
            add_album,
            remove_album,
            scan_album,
            thumbnail,
            list_profiles,
            save_profile,
            delete_profile,
            set_active_profile,
            get_settings,
            save_settings,
            grade_photos,
            keep_versions,
            discard_grading,
            reject_photos,
            cancel_grading,
            grading_state
        ])
        .run(tauri::generate_context!())
        .expect("error while running Gradewell");
}
