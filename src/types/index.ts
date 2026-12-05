export interface ModInfo {
  id: string;
  name: string;
  version: string;
  description?: string;
  authors: string[];
  license?: string;
  environment: string;
  entrypoints: any;
  depends: ModDependency[];
  recommends: ModDependency[];
  suggests: ModDependency[];
  conflicts: ModDependency[];
  breaks: ModDependency[];
  icon?: string;
  contact?: any;
  custom?: any;
}

export interface ModDependency {
  id: string;
  version?: string;
}

export interface ImportedMod {
  uuid: string;
  file_path: string;
  file_name: string;
  file_size: number;
  mod_info: ModInfo | null;
  loader_type: LoaderType;
  status: ModStatus;
  imported_at: string;
  last_checked?: string;
  is_monitored: boolean;
  discord_webhook_id?: string;
}

export type LoaderType = 'fabric' | 'forge' | 'neoforge' | 'quilt' | 'unknown';
export type ModStatus = 'imported' | 'validated' | 'error' | 'monitoring' | 'detected';

export interface DiscordWebhook {
  id: string;
  url: string;
  name: string;
  created_at: string;
  last_tested?: string;
  last_test_success?: boolean;
}

export interface Settings {
  minecraft_path?: string;
  mods_folder_path?: string;
  theme: Theme;
  auto_start_monitoring: boolean;
  notify_on_mod_load: boolean;
  notify_on_mod_error: boolean;
}

export type Theme = 'dark' | 'light' | 'system';

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  event_type: ActivityEventType;
  message: string;
  mod_uuid?: string;
  webhook_id?: string;
  success: boolean;
  details?: any;
}

export type ActivityEventType =
  | 'mod_imported'
  | 'mod_removed'
  | 'webhook_configured'
  | 'webhook_tested'
  | 'notification_sent'
  | 'mod_detected'
  | 'mod_load_failed'
  | 'companion_mod_built'
  | 'settings_changed'
  | 'error';

export interface CompanionModStatus {
  is_built: boolean;
  build_path?: string;
  version: string;
  target_mod_id?: string;
  last_built?: string;
}

export interface WebhookTestResult {
  success: boolean;
  message: string;
}

export interface ModImportResult {
  success: boolean;
  mod?: ImportedMod;
  error?: string;
}