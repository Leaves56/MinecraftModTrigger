import { useState, useEffect, useCallback } from 'react';
import { getActivityLog, clearActivityLog } from '../utils/tauri';
import type { ActivityLogEntry } from '../types';

export function useActivityLog(limit: number = 50) {
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getActivityLog(limit);
      setLogs(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load activity log');
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const clear = async (): Promise<void> => {
    try {
      await clearActivityLog();
      setLogs([]);
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to clear activity log');
    }
  };

  return {
    logs,
    loading,
    error,
    fetchLogs,
    clear,
  };
}