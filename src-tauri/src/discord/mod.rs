use crate::models::{ActivityLogEntry, ActivityEventType, DiscordWebhook};
use anyhow::{Context, Result};
use reqwest::Client;
use serde_json::json;
use uuid::Uuid;
use chrono::Utc;

pub async fn send_webhook_message(
    webhook: &DiscordWebhook,
    content: &str,
    username: Option<&str>,
    avatar_url: Option<&str>,
) -> Result<bool> {
    let client = Client::new();

    let mut payload = json!({
        "content": content,
    });

    if let Some(username) = username {
        payload["username"] = json!(username);
    }

    if let Some(avatar_url) = avatar_url {
        payload["avatar_url"] = json!(avatar_url);
    }

    let response = client
        .post(&webhook.url)
        .json(&payload)
        .send()
        .await
        .context("Failed to send webhook request")?;

    Ok(response.status().is_success())
}

pub async fn test_webhook(webhook: &DiscordWebhook) -> Result<(bool, String)> {
    let client = Client::new();

    let payload = json!({
        "content": "🧪 Test message from Minecraft Mod Trigger",
        "username": "Minecraft Mod Trigger",
        "avatar_url": "https://cdn.discordapp.com/emojis/1234567890.png",
        "embeds": [{
            "title": "Webhook Test Successful",
            "description": "Your Discord webhook is configured correctly!",
            "color": 5814783,
            "timestamp": Utc::now().to_rfc3339(),
            "footer": {
                "text": "Minecraft Mod Trigger"
            }
        }]
    });

    let response = client
        .post(&webhook.url)
        .json(&payload)
        .send()
        .await
        .context("Failed to send test webhook request")?;

    let success = response.status().is_success();
    let message = if success {
        "Webhook test successful!".to_string()
    } else {
        format!("Webhook test failed with status: {}", response.status())
    };

    Ok((success, message))
}

pub fn validate_webhook_url(url: &str) -> Result<()> {
    if !url.starts_with("https://discord.com/api/webhooks/")
        && !url.starts_with("https://discordapp.com/api/webhooks/")
        && !url.starts_with("https://canary.discord.com/api/webhooks/")
        && !url.starts_with("https://ptb.discord.com/api/webhooks/") {
        return Err(anyhow::anyhow!("Invalid Discord webhook URL format"));
    }

    // Basic URL parsing validation
    url::Url::parse(url)
        .context("Invalid URL format")?;

    Ok(())
}

pub fn create_test_webhook() -> DiscordWebhook {
    DiscordWebhook {
        id: Uuid::new_v4().to_string(),
        url: String::new(),
        name: "Test Webhook".to_string(),
        created_at: Utc::now(),
        last_tested: None,
        last_test_success: None,
    }
}

pub fn log_activity(
    event_type: ActivityEventType,
    message: String,
    mod_uuid: Option<String>,
    webhook_id: Option<String>,
    success: bool,
    details: Option<serde_json::Value>,
) -> ActivityLogEntry {
    ActivityLogEntry {
        id: Uuid::new_v4().to_string(),
        timestamp: Utc::now(),
        event_type,
        message,
        mod_uuid,
        webhook_id,
        success,
        details,
    }
}