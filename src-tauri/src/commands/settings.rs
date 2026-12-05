use crate::commands::core::{log_activity, save_persisted_data, SettingsStore};
use crate::models::{Settings, ActivityEventType};
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_dialog::DialogExt;
use std::fs;
use std::path::{Path, PathBuf};
use tokio::sync::oneshot;

#[tauri::command]
pub async fn get_settings<R: Runtime>(
    app: AppHandle<R>,
) -> Result<Settings, String> {
    if let Ok(settings_store) = app.state::<SettingsStore>().lock() {
        Ok(settings_store.clone())
    } else {
        Err("Failed to access settings store".to_string())
    }
}

#[tauri::command]
pub async fn save_settings<R: Runtime>(
    app: AppHandle<R>,
    settings: Settings,
) -> Result<(), String> {
    if let Ok(mut settings_store) = app.state::<SettingsStore>().lock() {
        *settings_store = settings.clone();
    } else {
        return Err("Failed to access settings store".to_string());
    }

    log_activity(
        &app,
        ActivityEventType::SettingsChanged,
        "Updated application settings".to_string(),
        None,
        None,
        true,
        Some(serde_json::to_value(&settings).unwrap_or_default()),
    );

    save_persisted_data(&app);

    Ok(())
}

#[tauri::command]
pub async fn detect_minecraft_paths<R: Runtime>(
    _app: AppHandle<R>,
) -> Result<(Option<String>, Option<String>), String> {
    let _home_dir = dirs::home_dir().ok_or("Could not determine home directory")?;

    let mut minecraft_path = None;
    let mut mods_folder_path = None;

    // Windows
    #[cfg(target_os = "windows")]
    {
        let appdata = std::env::var("APPDATA").ok();
        if let Some(appdata) = appdata {
            let mc_path = PathBuf::from(&appdata).join(".minecraft");
            if mc_path.exists() {
                minecraft_path = Some(mc_path.to_string_lossy().to_string());
                mods_folder_path = Some(mc_path.join("mods").to_string_lossy().to_string());
            }
        }
    }

    // macOS
    #[cfg(target_os = "macos")]
    {
        let mc_path = home_dir.join("Library/Application Support/minecraft");
        if mc_path.exists() {
            minecraft_path = Some(mc_path.to_string_lossy().to_string());
            mods_folder_path = Some(mc_path.join("mods").to_string_lossy().to_string());
        }
    }

    // Linux
    #[cfg(target_os = "linux")]
    {
        let mc_path = home_dir.join(".minecraft");
        if mc_path.exists() {
            minecraft_path = Some(mc_path.to_string_lossy().to_string());
            mods_folder_path = Some(mc_path.join("mods").to_string_lossy().to_string());
        }
    }

    Ok((minecraft_path, mods_folder_path))
}

#[tauri::command]
pub async fn select_minecraft_directory<R: Runtime>(
    app: AppHandle<R>,
) -> Result<Option<String>, String> {
    let (tx, rx) = oneshot::channel();

    app.dialog()
        .file()
        .set_title("Select Minecraft Installation Directory")
        .pick_folder(move |result| {
            let _ = tx.send(result);
        });

    let result = rx.await.map_err(|_| "Dialog cancelled")?;
    Ok(result.map(|p| p.to_string()))
}

#[tauri::command]
pub async fn select_mods_directory<R: Runtime>(
    app: AppHandle<R>,
) -> Result<Option<String>, String> {
    let (tx, rx) = oneshot::channel();

    app.dialog()
        .file()
        .set_title("Select Mods Folder")
        .pick_folder(move |result| {
            let _ = tx.send(result);
        });

    let result = rx.await.map_err(|_| "Dialog cancelled")?;
    Ok(result.map(|p| p.to_string()))
}

#[tauri::command]
pub async fn select_mod_files<R: Runtime>(
    app: AppHandle<R>,
) -> Result<Option<Vec<String>>, String> {
    let (tx, rx) = oneshot::channel();

    app.dialog()
        .file()
        .set_title("Select Mod JAR Files")
        .add_filter("JAR Files", &["jar"])
        .pick_files(move |result| {
            let _ = tx.send(result);
        });

    let result = rx.await.map_err(|_| "Dialog cancelled")?;
    Ok(result.map(|paths| paths.iter().map(|p| p.to_string()).collect()))
}

#[tauri::command]
pub async fn open_mods_folder<R: Runtime>(
    _app: AppHandle<R>,
) -> Result<(), String> {
    // Get the Minecraft mods folder path
    let home_dir = dirs::home_dir().ok_or("Could not determine home directory")?;

    let mods_path = {
        #[cfg(target_os = "windows")]
        {
            let appdata = std::env::var("APPDATA").ok();
            if let Some(appdata) = appdata {
                PathBuf::from(&appdata).join(".minecraft").join("mods")
            } else {
                home_dir.join(".minecraft").join("mods")
            }
        }
        #[cfg(target_os = "macos")]
        {
            home_dir.join("Library/Application Support/minecraft/mods")
        }
        #[cfg(target_os = "linux")]
        {
            home_dir.join(".minecraft/mods")
        }
    };

    // Create the directory if it doesn't exist
    if !mods_path.exists() {
        std::fs::create_dir_all(&mods_path).map_err(|e| e.to_string())?;
    }

    // Open the folder in the file explorer
    let result = if cfg!(target_os = "windows") {
        std::process::Command::new("explorer")
            .arg(&mods_path)
            .spawn()
    } else if cfg!(target_os = "macos") {
        std::process::Command::new("open")
            .arg(&mods_path)
            .spawn()
    } else {
        std::process::Command::new("xdg-open")
            .arg(&mods_path)
            .spawn()
    };

    result.map_err(|e| format!("Failed to open folder: {}", e))?;

    Ok(())
}

#[tauri::command]
pub async fn save_injected_mod<R: Runtime>(
    app: AppHandle<R>,
    mod_uuid: String,
) -> Result<Option<String>, String> {
    use crate::commands::core::ModStore;

    // Get the mod from store
    let mod_to_export = {
        if let Ok(mod_store) = app.state::<ModStore>().lock() {
            mod_store.iter().find(|m| m.uuid == mod_uuid).cloned()
        } else {
            return Err("Failed to access mod store".to_string())
        }
    }.ok_or("Mod not found")?;

    if !mod_to_export.is_monitored {
        return Err("Mod has not been injected yet".to_string());
    }

    let src_path = Path::new(&mod_to_export.file_path);
    if !src_path.exists() {
        return Err("Injected mod file not found".to_string());
    }

    // Use dialog to let user choose save location
    let (tx, rx) = oneshot::channel();

    let suggested_name = format!("injected_{}", mod_to_export.file_name);

    app.dialog()
        .file()
        .set_title("Save Injected Mod")
        .set_file_name(&suggested_name)
        .add_filter("JAR Files", &["jar"])
        .save_file(move |result| {
            let _ = tx.send(result);
        });

    let result = rx.await.map_err(|_| "Dialog cancelled")?;

    if let Some(dest_path) = result {
        let dest_path_str = dest_path.to_string();
        let dest_path = PathBuf::from(&dest_path_str);

        // Ensure destination directory exists
        if let Some(parent) = dest_path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }

        fs::copy(src_path, &dest_path)
            .map_err(|e| format!("Failed to save mod: {}", e))?;

        Ok(Some(dest_path.to_string_lossy().to_string()))
    } else {
        Ok(None)
    }
}