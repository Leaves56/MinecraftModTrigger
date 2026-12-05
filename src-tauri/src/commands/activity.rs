use crate::commands::core::{ActivityLogStore, save_persisted_data};
use crate::models::ActivityLogEntry;
use tauri::{AppHandle, Manager, Runtime};

#[tauri::command]
pub async fn get_activity_log<R: Runtime>(
    app: AppHandle<R>,
    limit: Option<usize>,
) -> Result<Vec<ActivityLogEntry>, String> {
    if let Ok(log_store) = app.state::<ActivityLogStore>().lock() {
        let limit = limit.unwrap_or(100);
        Ok(log_store.iter().take(limit).cloned().collect())
    } else {
        Err("Failed to access activity log store".to_string())
    }
}

#[tauri::command]
pub async fn clear_activity_log<R: Runtime>(
    app: AppHandle<R>,
) -> Result<(), String> {
    if let Ok(mut log_store) = app.state::<ActivityLogStore>().lock() {
        log_store.clear();
    } else {
        return Err("Failed to access activity log store".to_string());
    }

    save_persisted_data(&app);
    Ok(())
}