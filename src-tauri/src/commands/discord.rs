use crate::commands::core::{log_activity, save_persisted_data, WebhookStore};
use crate::models::{DiscordWebhook, ActivityEventType};
use crate::discord as discord_module;
use tauri::{AppHandle, Manager, Runtime};
use uuid::Uuid;
use chrono::Utc;

#[tauri::command]
pub async fn save_discord_webhook<R: Runtime>(
    app: AppHandle<R>,
    url: String,
    name: String,
) -> Result<DiscordWebhook, String> {
    // Validate URL
    discord_module::validate_webhook_url(&url)
        .map_err(|e| format!("Invalid webhook URL: {}", e))?;

    let webhook = DiscordWebhook {
        id: Uuid::new_v4().to_string(),
        url,
        name,
        created_at: Utc::now(),
        last_tested: None,
        last_test_success: None,
    };

    if let Ok(mut webhook_store) = app.state::<WebhookStore>().lock() {
        webhook_store.push(webhook.clone());
    } else {
        return Err("Failed to access webhook store".to_string());
    }

    log_activity(
        &app,
        ActivityEventType::WebhookConfigured,
        format!("Configured Discord webhook: {}", webhook.name),
        None,
        Some(webhook.id.clone()),
        true,
        None,
    );

    save_persisted_data(&app);

    Ok(webhook)
}

#[tauri::command]
pub async fn get_discord_webhook<R: Runtime>(
    app: AppHandle<R>,
) -> Result<Option<DiscordWebhook>, String> {
    if let Ok(webhook_store) = app.state::<WebhookStore>().lock() {
        Ok(webhook_store.first().cloned())
    } else {
        Err("Failed to access webhook store".to_string())
    }
}

#[tauri::command]
pub async fn test_discord_webhook<R: Runtime>(
    app: AppHandle<R>,
    webhook_id: String,
) -> Result<(bool, String), String> {
    let webhook = {
        if let Ok(webhook_store) = app.state::<WebhookStore>().lock() {
            webhook_store.iter().find(|w| w.id == webhook_id).cloned()
        } else {
            None
        }
    };

    let webhook = webhook.ok_or_else(|| "Webhook not found".to_string())?;

    let (success, message) = discord_module::test_webhook(&webhook)
        .await
        .map_err(|e| format!("Failed to test webhook: {}", e))?;

    // Update webhook with test results
    if let Ok(mut webhook_store) = app.state::<WebhookStore>().lock() {
        if let Some(w) = webhook_store.iter_mut().find(|w| w.id == webhook_id) {
            w.last_tested = Some(Utc::now());
            w.last_test_success = Some(success);
        }
    }

    log_activity(
        &app,
        ActivityEventType::WebhookTested,
        format!("Webhook test: {}", message),
        None,
        Some(webhook_id),
        success,
        Some(serde_json::json!({"message": message})),
    );

    save_persisted_data(&app);

    Ok((success, message))
}

#[tauri::command]
pub async fn send_discord_notification<R: Runtime>(
    app: AppHandle<R>,
    webhook_id: String,
    content: String,
) -> Result<bool, String> {
    let webhook = {
        if let Ok(webhook_store) = app.state::<WebhookStore>().lock() {
            webhook_store.iter().find(|w| w.id == webhook_id).cloned()
        } else {
            None
        }
    };

    let webhook = webhook.ok_or_else(|| "Webhook not found".to_string())?;

    let success = discord_module::send_webhook_message(&webhook, &content, Some("Minecraft Mod Trigger"), None)
        .await
        .map_err(|e| format!("Failed to send notification: {}", e))?;

    log_activity(
        &app,
        ActivityEventType::NotificationSent,
        format!("Sent Discord notification: {}", content),
        None,
        Some(webhook_id),
        success,
        Some(serde_json::json!({"content": content})),
    );

    save_persisted_data(&app);

    Ok(success)
}