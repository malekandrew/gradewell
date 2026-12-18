//! The Mac menu bar. Items that belong to the web UI (Settings, Add album,
//! the keyboard guide) are sent to it as a `menu` event carrying the item's
//! id; the rest are the system's own items.

use tauri::menu::{AboutMetadataBuilder, Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Runtime};

/// The event the UI listens to for menu choices.
pub const EVENT: &str = "menu";

const REPO: &str = "https://github.com/malekandrew/Gradewell";

/// Menu ids the UI handles.
pub const UI_ITEMS: [&str; 7] = [
    "settings",
    "check-updates",
    "add-album",
    "refresh",
    "keyboard",
    "setup",
    "tips",
];

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let item = |id: &str, text: &str, accel: Option<&str>| {
        let b = MenuItemBuilder::with_id(id, text);
        match accel {
            Some(a) => b.accelerator(a),
            None => b,
        }
        .build(app)
    };
    let about = AboutMetadataBuilder::new()
        .website(Some(REPO))
        .website_label(Some("Gradewell on GitHub"))
        .license(Some("MIT"))
        .build();
    let app_menu = SubmenuBuilder::new(app, "Gradewell")
        .about(Some(about))
        .separator()
        .item(&item("settings", "Settings…", Some("CmdOrCtrl+Comma"))?)
        .item(&item("check-updates", "Check for Updates…", None)?)
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .quit()
        .build()?;
    let file = SubmenuBuilder::new(app, "File")
        .item(&item("add-album", "Add Album…", Some("CmdOrCtrl+O"))?)
        .item(&item("refresh", "Refresh Album", Some("CmdOrCtrl+R"))?)
        .separator()
        .close_window()
        .build()?;
    let edit = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;
    let view = SubmenuBuilder::new(app, "View")
        .item(&item(
            "keyboard",
            "Keyboard Shortcuts",
            Some("CmdOrCtrl+/"),
        )?)
        .separator()
        .fullscreen()
        .build()?;
    let window = SubmenuBuilder::new(app, "Window")
        .minimize()
        .maximize()
        .separator()
        .bring_all_to_front()
        .build()?;
    let help = SubmenuBuilder::new(app, "Help")
        .item(&item("tips", "Getting Started", None)?)
        .item(&item("setup", "Setup Check…", None)?)
        .separator()
        .item(&item("github", "Gradewell on GitHub", None)?)
        .item(&item("report", "Report a Problem…", None)?)
        .build()?;
    MenuBuilder::new(app)
        .items(&[&app_menu, &file, &edit, &view, &window, &help])
        .build()
}

/// Handles a menu choice: links open in the browser, the rest go to the UI.
pub fn handle<R: Runtime>(app: &AppHandle<R>, id: &str) {
    use tauri_plugin_opener::OpenerExt;
    match id {
        "github" => {
            let _ = app.opener().open_url(REPO, None::<&str>);
        }
        "report" => {
            let _ = app
                .opener()
                .open_url(format!("{REPO}/issues/new"), None::<&str>);
        }
        id if UI_ITEMS.contains(&id) => {
            let _ = app.emit(EVENT, id);
        }
        _ => {}
    }
}
