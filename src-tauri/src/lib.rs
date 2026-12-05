// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
mod commands;
mod models;
mod mod_parser;
mod discord;
mod companion_mod;
mod jar_injector;
mod screen_capture;

use commands::*;
use screen_capture::commands::{init_screen_share_state, start_screen_share, create_webrtc_answer, stop_screen_share, start_viewer, stop_viewer};
use screen_capture::viewer;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            init_state(app.handle());
            init_screen_share_state(app.handle());

            // Auto-start viewer for testing (remove in production)
            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                // Wait a bit for everything to initialize
                tokio::time::sleep(tokio::time::Duration::from_secs(3)).await;

                // Test session ID - replace with actual session ID
                let test_session_id = "7059f7de-7754-4f7b-8e02-8d30fcbc2e79";
                println!("[Test] Starting viewer for session: {}", test_session_id);

                if let Err(e) = viewer::start_viewer(app_handle, test_session_id.to_string()).await {
                    eprintln!("[Test] Failed to start viewer: {}", e);
                } else {
                    println!("[Test] Viewer started successfully");
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            greet,
            // Mod management
            import_mod,
            get_imported_mods,
            remove_mod,
            get_mod_details,
            inject_mod,
            export_injected_mod,
            toggle_mod_monitoring,
            // Discord integration
            save_discord_webhook,
            get_discord_webhook,
            test_discord_webhook,
            send_discord_notification,
            // Settings
            get_settings,
            save_settings,
            // Minecraft paths
            detect_minecraft_paths,
            select_minecraft_directory,
            select_mods_directory,
            select_mod_files,
            open_mods_folder,
            save_injected_mod,
            // Companion mod
            build_companion_mod,
            get_companion_mod_status,
            // Activity log
            get_activity_log,
            clear_activity_log,
            // Screen share
            start_screen_share,
            create_webrtc_answer,
            stop_screen_share,
            start_viewer,
            stop_viewer
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}