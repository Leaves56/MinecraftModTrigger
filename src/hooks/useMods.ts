import { useState, useEffect, useCallback } from 'react';
import { getImportedMods, importMod, removeMod, getModDetails, injectMod, exportInjectedMod, toggleModMonitoring } from '../utils/tauri';
import type { ImportedMod } from '../types';

export function useMods() {
  const [mods, setMods] = useState<ImportedMod[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMods = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getImportedMods();
      setMods(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load mods');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMods();
  }, [fetchMods]);

  const addMod = async (filePath: string): Promise<ImportedMod> => {
    try {
      const newMod = await importMod(filePath);
      setMods(prev => [newMod, ...prev]);
      return newMod;
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to import mod');
    }
  };

  const deleteMod = async (modUuid: string): Promise<void> => {
    try {
      await removeMod(modUuid);
      setMods(prev => prev.filter(m => m.uuid !== modUuid));
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to remove mod');
    }
  };

  const getMod = async (modUuid: string): Promise<ImportedMod | null> => {
    try {
      return await getModDetails(modUuid);
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to get mod details');
    }
  };

  const inject = async (modUuid: string, webhookUrl: string, targetModId: string): Promise<ImportedMod> => {
    try {
      const injectedMod = await injectMod(modUuid, webhookUrl, targetModId);
      setMods(prev => prev.map(m => m.uuid === modUuid ? injectedMod : m));
      return injectedMod;
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to inject mod');
    }
  };

  const exportMod = async (modUuid: string, destinationPath: string): Promise<void> => {
    try {
      await exportInjectedMod(modUuid, destinationPath);
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to export mod');
    }
  };

  const toggleMonitoring = async (modUuid: string): Promise<ImportedMod> => {
    try {
      const updatedMod = await toggleModMonitoring(modUuid);
      setMods(prev => prev.map(m => m.uuid === modUuid ? updatedMod : m));
      return updatedMod;
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to toggle monitoring');
    }
  };

  return {
    mods,
    loading,
    error,
    fetchMods,
    addMod,
    deleteMod,
    getMod,
    injectMod: inject,
    exportInjectedMod: exportMod,
    toggleModMonitoring: toggleMonitoring,
  };
}