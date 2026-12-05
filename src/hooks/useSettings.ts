import { useState, useEffect, useCallback } from 'react';
import { getSettings, saveSettings, detectMinecraftPaths, selectMinecraftDirectory, selectModsDirectory, openModsFolder, saveInjectedMod as saveInjectedModTauri } from '../utils/tauri';
import type { Settings } from '../types';

export function useSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSettings = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getSettings();
      setSettings(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const updateSettings = async (newSettings: Partial<Settings>): Promise<void> => {
    if (!settings) return;
    try {
      setSaving(true);
      const updated = { ...settings, ...newSettings };
      await saveSettings(updated);
      setSettings(updated);
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const autoDetectPaths = async (): Promise<{ minecraftPath: string | null; modsFolderPath: string | null }> => {
    try {
      return await detectMinecraftPaths();
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to detect paths');
    }
  };

  const browseMinecraftDir = async (): Promise<string | null> => {
    try {
      return await selectMinecraftDirectory();
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to select directory');
    }
  };

  const browseModsDir = async (): Promise<string | null> => {
    try {
      return await selectModsDirectory();
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to select directory');
    }
  };

  const openModsFolder = async (): Promise<void> => {
    try {
      return await openModsFolder();
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to open mods folder');
    }
  };

  const saveInjectedMod = async (modUuid: string): Promise<string | null> => {
    try {
      return await saveInjectedModTauri(modUuid);
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to save injected mod');
    }
  };

  return {
    settings,
    loading,
    saving,
    error,
    fetchSettings,
    updateSettings,
    autoDetectPaths,
    browseMinecraftDir,
    browseModsDir,
    openModsFolder,
    saveInjectedMod,
  };
}