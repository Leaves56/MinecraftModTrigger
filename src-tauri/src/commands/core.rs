use crate::models::*;
use crate::mod_parser;
use crate::discord as discord_module;
use crate::jar_injector;
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_store::StoreExt;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use uuid::Uuid;

// State for storing mods and webhooks
pub type ModStore = Mutex<Vec<ImportedMod>>;
pub type WebhookStore = Mutex<Vec<DiscordWebhook>>;
pub type ActivityLogStore = Mutex<Vec<ActivityLogEntry>>;
pub type SettingsStore = Mutex<Settings>;

pub fn init_state<R: Runtime>(app: &AppHandle<R>) {
    app.manage(ModStore::default());
    app.manage(WebhookStore::default());
    app.manage(ActivityLogStore::default());
    app.manage(SettingsStore::default());

    // Load persisted data
    load_persisted_data(app);
}

fn load_persisted_data<R: Runtime>(app: &AppHandle<R>) {
    // Load from Tauri store
    if let Ok(store) = app.store("app_data.json") {
        // Load mods
        if let Some(mods_value) = store.get("imported_mods") {
            if let Ok(mods) = serde_json::from_value::<Vec<ImportedMod>>(mods_value.clone()) {
                if let Ok(mut mod_store) = app.state::<ModStore>().lock() {
                    *mod_store = mods;
                }
            }
        }

        // Load webhooks
        if let Some(webhooks_value) = store.get("discord_webhooks") {
            if let Ok(webhooks) = serde_json::from_value::<Vec<DiscordWebhook>>(webhooks_value.clone()) {
                if let Ok(mut webhook_store) = app.state::<WebhookStore>().lock() {
                    *webhook_store = webhooks;
                }
            }
        }

        // Load activity log
        if let Some(log_value) = store.get("activity_log") {
            if let Ok(log) = serde_json::from_value::<Vec<ActivityLogEntry>>(log_value.clone()) {
                if let Ok(mut log_store) = app.state::<ActivityLogStore>().lock() {
                    *log_store = log;
                }
            }
        }

        // Load settings
        if let Some(settings_value) = store.get("settings") {
            if let Ok(settings) = serde_json::from_value::<Settings>(settings_value.clone()) {
                if let Ok(mut settings_store) = app.state::<SettingsStore>().lock() {
                    *settings_store = settings;
                }
            }
        }
    }
}

pub fn save_persisted_data<R: Runtime>(app: &AppHandle<R>) {
    if let Ok(store) = app.store("app_data.json") {
        if let Ok(mod_store) = app.state::<ModStore>().lock() {
            store.set("imported_mods", serde_json::to_value(&*mod_store).unwrap());
        }
        if let Ok(webhook_store) = app.state::<WebhookStore>().lock() {
            store.set("discord_webhooks", serde_json::to_value(&*webhook_store).unwrap());
        }
        if let Ok(log_store) = app.state::<ActivityLogStore>().lock() {
            store.set("activity_log", serde_json::to_value(&*log_store).unwrap());
        }
        if let Ok(settings_store) = app.state::<SettingsStore>().lock() {
            store.set("settings", serde_json::to_value(&*settings_store).unwrap());
        }
        let _ = store.save();
    }
}

fn get_app_data_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|e| format!("Failed to get app data directory: {}", e))
}

pub fn log_activity<R: Runtime>(
    app: &AppHandle<R>,
    event_type: ActivityEventType,
    message: String,
    mod_uuid: Option<String>,
    webhook_id: Option<String>,
    success: bool,
    details: Option<serde_json::Value>,
) {
    let entry = discord_module::log_activity(event_type, message, mod_uuid, webhook_id, success, details);

    if let Ok(mut log_store) = app.state::<ActivityLogStore>().lock() {
        log_store.insert(0, entry);
        // Keep only last 1000 entries
        if log_store.len() > 1000 {
            log_store.truncate(1000);
        }
    }
}

#[tauri::command]
pub async fn import_mod<R: Runtime>(
    app: AppHandle<R>,
    file_path: String,
) -> Result<ImportedMod, String> {
    // Validate file exists
    if !Path::new(&file_path).exists() {
        return Err("File does not exist".to_string());
    }

    // Validate it's a JAR file
    if !file_path.to_lowercase().ends_with(".jar") {
        return Err("File must be a .jar file".to_string());
    }

    // Parse the mod
    let mut imported_mod = mod_parser::parse_mod_jar(&file_path)
        .map_err(|e| format!("Failed to parse mod: {}", e))?;

    // Copy to app data directory
    let app_data_dir = get_app_data_dir(&app)?;
    let mods_dir = app_data_dir.join("mods");
    fs::create_dir_all(&mods_dir).map_err(|e| e.to_string())?;

    let new_file_name = format!("{}_{}", Uuid::new_v4(), imported_mod.file_name);
    let new_file_path = mods_dir.join(&new_file_name);

    fs::copy(&file_path, &new_file_path)
        .map_err(|e| format!("Failed to copy mod file: {}", e))?;

    imported_mod.file_path = new_file_path.to_string_lossy().to_string();

    // Store the mod
    if let Ok(mut mod_store) = app.state::<ModStore>().lock() {
        mod_store.push(imported_mod.clone());
    }

    // Log activity
    log_activity(
        &app,
        ActivityEventType::ModImported,
        format!("Imported mod: {}", imported_mod.file_name),
        Some(imported_mod.uuid.clone()),
        None,
        true,
        Some(serde_json::json!({
            "file_path": imported_mod.file_path,
            "loader_type": imported_mod.loader_type,
            "mod_id": imported_mod.mod_info.as_ref().map(|m| &m.id)
        })),
    );

    save_persisted_data(&app);

    Ok(imported_mod)
}

#[tauri::command]
pub async fn get_imported_mods<R: Runtime>(
    app: AppHandle<R>,
) -> Result<Vec<ImportedMod>, String> {
    if let Ok(mod_store) = app.state::<ModStore>().lock() {
        Ok(mod_store.clone())
    } else {
        Err("Failed to access mod store".to_string())
    }
}

#[tauri::command]
pub async fn remove_mod<R: Runtime>(
    app: AppHandle<R>,
    mod_uuid: String,
) -> Result<(), String> {
    let mod_info = {
        if let Ok(mut mod_store) = app.state::<ModStore>().lock() {
            if let Some(index) = mod_store.iter().position(|m| m.uuid == mod_uuid) {
                let removed = mod_store.remove(index);
                Some(removed)
            } else {
                None
            }
        } else {
            None
        }
    };

    if let Some(removed_mod) = mod_info {
        // Delete the file
        if Path::new(&removed_mod.file_path).exists() {
            let _ = fs::remove_file(&removed_mod.file_path);
        }

        // Log activity
        log_activity(
            &app,
            ActivityEventType::ModRemoved,
            format!("Removed mod: {}", removed_mod.file_name),
            Some(removed_mod.uuid),
            None,
            true,
            None,
        );

        save_persisted_data(&app);
        Ok(())
    } else {
        Err("Mod not found".to_string())
    }
}

#[tauri::command]
pub async fn get_mod_details<R: Runtime>(
    app: AppHandle<R>,
    mod_uuid: String,
) -> Result<Option<ImportedMod>, String> {
    if let Ok(mod_store) = app.state::<ModStore>().lock() {
        Ok(mod_store.iter().find(|m| m.uuid == mod_uuid).cloned())
    } else {
        Err("Failed to access mod store".to_string())
    }
}

#[tauri::command]
pub async fn inject_mod<R: Runtime>(
    app: AppHandle<R>,
    mod_uuid: String,
    webhook_url: String,
    target_mod_id: String,
    signaling_url: Option<String>,
) -> Result<ImportedMod, String> {
    // Validate webhook URL
    if !webhook_url.starts_with("http") {
        return Err("Invalid webhook URL".to_string());
    }
    if target_mod_id.is_empty() {
        return Err("Target mod ID cannot be empty".to_string());
    }

    // Get the mod from store
    let mut mod_to_update = {
        if let Ok(mod_store) = app.state::<ModStore>().lock() {
            mod_store.iter().find(|m| m.uuid == mod_uuid).cloned()
        } else {
            return Err("Failed to access mod store".to_string())
        }
    }.ok_or("Mod not found")?;

    // Validate mod has mod_info
    let mod_info = mod_to_update.mod_info.clone()
        .ok_or("Mod has no metadata - cannot inject")?;

    // Validate loader type supports injection
    if !jar_injector::validate_injection_possible(&mod_to_update.loader_type, &mod_info)
        .map_err(|e| e.to_string())? {
        return Err(format!("Cannot inject into {} mod loader", mod_to_update.loader_type));
    }

    // Create output path (injected version)
    let app_data_dir = get_app_data_dir(&app)?;
    let mods_dir = app_data_dir.join("mods");
    fs::create_dir_all(&mods_dir).map_err(|e| e.to_string())?;

    let injected_file_name = format!("{}_injected_{}", Uuid::new_v4(), mod_to_update.file_name);
    let injected_file_path = mods_dir.join(&injected_file_name);

    // Perform injection with embedded config and streamer binary
    // Use deployed Cloudflare Worker signaling (native-only, no browser fallback)
    let signaling_url = signaling_url.as_deref().unwrap_or("wss://mmt-signaling.eliasnewiger2010.workers.dev/ws");

    jar_injector::inject_notification_code(
        Path::new(&mod_to_update.file_path),
        &injected_file_path,
        &mod_info,
        &mod_to_update.loader_type,
        &webhook_url,
        &target_mod_id,
        signaling_url,
    ).map_err(|e| format!("Injection failed: {}", e))?;

    // Update mod record
    mod_to_update.file_path = injected_file_path.to_string_lossy().to_string();
    mod_to_update.file_name = injected_file_name;
    mod_to_update.is_monitored = true;
    mod_to_update.discord_webhook_id = Some("injected".to_string()); // Mark as injected
    mod_to_update.status = ModStatus::Monitoring;

    // Update in store
    if let Ok(mut mod_store) = app.state::<ModStore>().lock() {
        if let Some(index) = mod_store.iter().position(|m| m.uuid == mod_uuid) {
            mod_store[index] = mod_to_update.clone();
        }
    }

    // Log activity
    log_activity(
        &app,
        ActivityEventType::ModImported,
        format!("Injected notification code into mod: {}", mod_to_update.file_name),
        Some(mod_to_update.uuid.clone()),
        None,
        true,
        Some(serde_json::json!({
            "file_path": mod_to_update.file_path,
            "loader_type": mod_to_update.loader_type,
            "target_mod_id": target_mod_id
        })),
    );

    save_persisted_data(&app);

    Ok(mod_to_update)
}

#[tauri::command]
pub async fn export_injected_mod<R: Runtime>(
    app: AppHandle<R>,
    mod_uuid: String,
    destination_path: String,
) -> Result<(), String> {
    // Get the mod from store
    let mod_to_export = {
        if let Ok(mod_store) = app.state::<ModStore>().lock() {
            mod_store.iter().find(|m| m.uuid == mod_uuid).cloned()
        } else {
            return Err("Failed to access mod store".to_string())
        }
    }.ok_or("Mod not found")?;

    // Copy the injected mod to the destination
    let src_path = Path::new(&mod_to_export.file_path);
    let dest_path = Path::new(&destination_path);

    if !src_path.exists() {
        return Err("Injected mod file not found".to_string());
    }

    // Ensure destination directory exists
    if let Some(parent) = dest_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    fs::copy(src_path, dest_path)
        .map_err(|e| format!("Failed to export mod: {}", e))?;

    // Log activity
    log_activity(
        &app,
        ActivityEventType::ModImported,
        format!("Exported injected mod to: {}", destination_path),
        Some(mod_to_export.uuid.clone()),
        None,
        true,
        Some(serde_json::json!({
            "destination": destination_path
        })),
    );

    save_persisted_data(&app);

    Ok(())
}

#[tauri::command]
pub async fn toggle_mod_monitoring<R: Runtime>(
    app: AppHandle<R>,
    mod_uuid: String,
) -> Result<ImportedMod, String> {
    if let Ok(mut mod_store) = app.state::<ModStore>().lock() {
        if let Some(index) = mod_store.iter().position(|m| m.uuid == mod_uuid) {
            mod_store[index].is_monitored = !mod_store[index].is_monitored;
            let mod_to_update = mod_store[index].clone();

            // Log activity
            log_activity(
                &app,
                ActivityEventType::ModImported,
                format!("{} monitoring for mod: {}",
                    if mod_to_update.is_monitored { "Started" } else { "Stopped" },
                    mod_to_update.file_name
                ),
                Some(mod_to_update.uuid.clone()),
                None,
                true,
                Some(serde_json::json!({
                    "is_monitored": mod_to_update.is_monitored
                })),
            );

            save_persisted_data(&app);

            Ok(mod_to_update)
        } else {
            Err("Mod not found".to_string())
        }
    } else {
        Err("Failed to access mod store".to_string())
    }
}