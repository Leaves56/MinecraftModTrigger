import { useState, useCallback } from 'react';
import { buildCompanionMod, getCompanionModStatus } from '../utils/tauri';
import type { CompanionModStatus } from '../types';

export function useCompanionMod() {
  const [status, setStatus] = useState<CompanionModStatus | null>(null);
  const [building, setBuilding] = useState(false);
  const [buildProgress, setBuildProgress] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async (targetModId?: string) => {
    try {
      const data = await getCompanionModStatus(targetModId);
      setStatus(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to get companion mod status');
    }
  }, []);

  const build = async (targetModId: string, webhookUrl: string): Promise<CompanionModStatus> => {
    try {
      setBuilding(true);
      setBuildProgress('Generating companion mod structure...');
      setError(null);

      // The build process is handled by the backend
      const result = await buildCompanionMod(targetModId, webhookUrl);

      setBuildProgress('Build completed!');
      setStatus(result);
      return result;
    } catch (err) {
      setBuildProgress('');
      throw new Error(err instanceof Error ? err.message : 'Failed to build companion mod');
    } finally {
      setBuilding(false);
    }
  };

  return {
    status,
    building,
    buildProgress,
    error,
    fetchStatus,
    build,
  };
}