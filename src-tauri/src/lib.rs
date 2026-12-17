//! Gradewell's Rust core: everything that touches the file system, the
//! Claude CLI or LightCraft lives here, and the web UI calls it through
//! Tauri commands.

mod albums;
mod hash;
mod scan;
mod setup;
mod thumbs;
mod tools;

use serde::Serialize;
use tauri::{Manager, State};

use albums::{Album, AlbumStore};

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
fn add_album(store: State<'_, AlbumStore>, path: String) -> Result<Album, String> {
    store
        .add(std::path::Path::new(&path))
        .map_err(|e| e.to_string())
}

/// Forgets an album. Its folder and photos stay as they are.
#[tauri::command]
fn remove_album(store: State<'_, AlbumStore>, id: String) -> Result<(), String> {
    store.remove(&id).map_err(|e| e.to_string())
}

/// Lists an album's photos, read in place from its folder.
#[tauri::command]
async fn scan_album(store: State<'_, AlbumStore>, id: String) -> Result<Vec<scan::Photo>, String> {
    let album = store.get(&id).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || scan::scan(&album.path))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

/// Returns the path of a cached thumbnail for a photo file inside an album.
#[tauri::command]
async fn thumbnail(
    app: tauri::AppHandle,
    store: State<'_, AlbumStore>,
    path: String,
) -> Result<String, String> {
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
    tauri::async_runtime::spawn_blocking(move || thumbs::thumbnail(&src, &cache))
        .await
        .map_err(|e| e.to_string())?
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            app.manage(AlbumStore::open(data.join("albums.json")));
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            run_setup_check,
            list_albums,
            add_album,
            remove_album,
            scan_album,
            thumbnail
        ])
        .run(tauri::generate_context!())
        .expect("error while running Gradewell");
}
