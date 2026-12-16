//! Gradewell's Rust core: everything that touches the file system, the
//! Claude CLI or LightCraft lives here, and the web UI calls it through
//! Tauri commands.

mod setup;
mod tools;

use serde::Serialize;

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![app_info, run_setup_check])
        .run(tauri::generate_context!())
        .expect("error while running Gradewell");
}
