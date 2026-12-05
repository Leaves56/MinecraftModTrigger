use serde::{Deserialize, Serialize};
use chrono::{DateTime, Utc};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModInfo {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: Option<String>,
    pub authors: Vec<String>,
    pub license: Option<String>,
    pub environment: String,
    pub entrypoints: serde_json::Value,
    pub depends: Vec<ModDependency>,
    pub recommends: Vec<ModDependency>,
    pub suggests: Vec<ModDependency>,
    pub conflicts: Vec<ModDependency>,
    pub breaks: Vec<ModDependency>,
    pub icon: Option<String>,
    pub contact: Option<serde_json::Value>,
    pub custom: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModDependency {
    pub id: String,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportedMod {
    pub uuid: String,
    pub file_path: String,
    pub file_name: String,
    pub file_size: u64,
    pub mod_info: Option<ModInfo>,
    pub loader_type: LoaderType,
    pub status: ModStatus,
    pub imported_at: DateTime<Utc>,
    pub last_checked: Option<DateTime<Utc>>,
    pub is_monitored: bool,
    pub discord_webhook_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum LoaderType {
    Fabric,
    Forge,
    NeoForge,
    Quilt,
    Unknown,
}

impl std::fmt::Display for LoaderType {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            LoaderType::Fabric => write!(f, "Fabric"),
            LoaderType::Forge => write!(f, "Forge"),
            LoaderType::NeoForge => write!(f, "NeoForge"),
            LoaderType::Quilt => write!(f, "Quilt"),
            LoaderType::Unknown => write!(f, "Unknown"),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum ModStatus {
    Imported,
    Validated,
    Error(String),
    Monitoring,
    Detected,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscordWebhook {
    pub id: String,
    pub url: String,
    pub name: String,
    pub created_at: DateTime<Utc>,
    pub last_tested: Option<DateTime<Utc>>,
    pub last_test_success: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    pub minecraft_path: Option<String>,
    pub mods_folder_path: Option<String>,
    pub theme: Theme,
    pub auto_start_monitoring: bool,
    pub notify_on_mod_load: bool,
    pub notify_on_mod_error: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Dark,
    Light,
    System,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            minecraft_path: None,
            mods_folder_path: None,
            theme: Theme::Dark,
            auto_start_monitoring: false,
            notify_on_mod_load: true,
            notify_on_mod_error: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActivityLogEntry {
    pub id: String,
    pub timestamp: DateTime<Utc>,
    pub event_type: ActivityEventType,
    pub message: String,
    pub mod_uuid: Option<String>,
    pub webhook_id: Option<String>,
    pub success: bool,
    pub details: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum ActivityEventType {
    ModImported,
    ModRemoved,
    WebhookConfigured,
    WebhookTested,
    NotificationSent,
    ModDetected,
    ModLoadFailed,
    CompanionModBuilt,
    SettingsChanged,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompanionModStatus {
    pub is_built: bool,
    pub build_path: Option<String>,
    pub version: String,
    pub target_mod_id: Option<String>,
    pub last_built: Option<DateTime<Utc>>,
}

impl ImportedMod {
    pub fn new(file_path: String, file_name: String, file_size: u64) -> Self {
        let loader_type = detect_loader_type(&file_name);
        Self {
            uuid: Uuid::new_v4().to_string(),
            file_path,
            file_name,
            file_size,
            mod_info: None,
            loader_type,
            status: ModStatus::Imported,
            imported_at: Utc::now(),
            last_checked: None,
            is_monitored: false,
            discord_webhook_id: None,
        }
    }
}

fn detect_loader_type(file_name: &str) -> LoaderType {
    let lower = file_name.to_lowercase();
    if lower.contains("fabric") {
        LoaderType::Fabric
    } else if lower.contains("forge") {
        LoaderType::Forge
    } else if lower.contains("neoforge") || lower.contains("neo-forge") {
        LoaderType::NeoForge
    } else if lower.contains("quilt") {
        LoaderType::Quilt
    } else {
        LoaderType::Unknown
    }
}