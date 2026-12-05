import { invoke } from '@tauri-apps/api/core';
import type {
  ImportedMod,
  DiscordWebhook,
  Settings,
  ActivityLogEntry,
  CompanionModStatus,
  WebhookTestResult,
  ModImportResult,
} from '../types';

// Mod management
export async function importMod(filePath: string): Promise<ImportedMod> {
  return await invoke('import_mod', { filePath });
}

export async function getImportedMods(): Promise<ImportedMod[]> {
  return await invoke('get_imported_mods');
}

export async function removeMod(modUuid: string): Promise<void> {
  return await invoke('remove_mod', { modUuid });
}

export async function getModDetails(modUuid: string): Promise<ImportedMod | null> {
  return await invoke('get_mod_details', { modUuid });
}

export async function injectMod(modUuid: string, webhookUrl: string, targetModId: string): Promise<ImportedMod> {
  return await invoke('inject_mod', { modUuid, webhookUrl, targetModId });
}

export async function exportInjectedMod(modUuid: string, destinationPath: string): Promise<void> {
  return await invoke('export_injected_mod', { modUuid, destinationPath });
}

export async function toggleModMonitoring(modUuid: string): Promise<ImportedMod> {
  return await invoke('toggle_mod_monitoring', { modUuid });
}

// Discord integration
export async function saveDiscordWebhook(url: string, name: string): Promise<DiscordWebhook> {
  return await invoke('save_discord_webhook', { url, name });
}

export async function getDiscordWebhook(): Promise<DiscordWebhook | null> {
  return await invoke('get_discord_webhook');
}

export async function testDiscordWebhook(webhookId: string): Promise<WebhookTestResult> {
  return await invoke('test_discord_webhook', { webhookId });
}

export async function sendDiscordNotification(webhookId: string, content: string): Promise<boolean> {
  return await invoke('send_discord_notification', { webhookId, content });
}

// Settings
export async function getSettings(): Promise<Settings> {
  return await invoke('get_settings');
}

export async function saveSettings(settings: Settings): Promise<void> {
  return await invoke('save_settings', { settings });
}

export async function detectMinecraftPaths(): Promise<{ minecraftPath: string | null; modsFolderPath: string | null }> {
  return await invoke('detect_minecraft_paths');
}

export async function selectMinecraftDirectory(): Promise<string | null> {
  return await invoke('select_minecraft_directory');
}

export async function selectModsDirectory(): Promise<string | null> {
  return await invoke('select_mods_directory');
}

// Companion mod
export async function buildCompanionMod(targetModId: string, webhookUrl: string): Promise<CompanionModStatus> {
  return await invoke('build_companion_mod', { targetModId, webhookUrl });
}

export async function getCompanionModStatus(targetModId?: string): Promise<CompanionModStatus> {
  return await invoke('get_companion_mod_status', { targetModId });
}

// Activity log
export async function getActivityLog(limit?: number): Promise<ActivityLogEntry[]> {
  return await invoke('get_activity_log', { limit });
}

export async function clearActivityLog(): Promise<void> {
  return await invoke('clear_activity_log');
}

// Utility
export async function greet(name: string): Promise<string> {
  return await invoke('greet', { name });
}

// File dialogs
export async function selectModFiles(): Promise<string[] | null> {
  return await invoke('select_mod_files');
}

export async function openModsFolder(): Promise<void> {
  return await invoke('open_mods_folder');
}

export async function saveInjectedMod(modUuid: string): Promise<string | null> {
  return await invoke('save_injected_mod', { modUuid });
}