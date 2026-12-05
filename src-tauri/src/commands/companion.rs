use crate::commands::core::{log_activity, save_persisted_data};
use crate::models::{CompanionModStatus, ActivityEventType};
use crate::companion_mod;
use tauri::{AppHandle, Runtime};
use std::process::Command;

#[tauri::command]
pub async fn build_companion_mod<R: Runtime>(
    app: AppHandle<R>,
    target_mod_id: String,
    webhook_url: String,
) -> Result<CompanionModStatus, String> {
    // Generate companion mod structure
    let build_dir = companion_mod::generate_companion_mod_structure(&target_mod_id, &webhook_url)
        .map_err(|e| format!("Failed to generate companion mod: {}", e))?;

    // Build with Gradle
    let gradlew = if cfg!(target_os = "windows") {
        build_dir.join("gradlew.bat")
    } else {
        build_dir.join("gradlew")
    };

    if !gradlew.exists() {
        return Err("Gradle wrapper not found. Please ensure Gradle is installed.".to_string());
    }

    // Run gradle build
    let output = Command::new(&gradlew)
        .arg("build")
        .current_dir(&build_dir)
        .output()
        .map_err(|e| format!("Failed to execute gradle: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Gradle build failed: {}", stderr));
    }

    let target_mod_id_clone = target_mod_id.clone();
    let status = companion_mod::get_companion_mod_status(Some(target_mod_id));

    log_activity(
        &app,
        ActivityEventType::CompanionModBuilt,
        "Built companion mod successfully".to_string(),
        None,
        None,
        true,
        Some(serde_json::json!({
            "build_dir": build_dir.to_string_lossy(),
            "target_mod_id": target_mod_id_clone
        })),
    );

    save_persisted_data(&app);

    Ok(status)
}

#[tauri::command]
pub async fn get_companion_mod_status<R: Runtime>(
    _app: AppHandle<R>,
    target_mod_id: Option<String>,
) -> Result<CompanionModStatus, String> {
    let status = companion_mod::get_companion_mod_status(target_mod_id);
    Ok(status)
}