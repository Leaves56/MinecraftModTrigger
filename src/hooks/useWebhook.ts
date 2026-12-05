import { useState, useEffect, useCallback } from 'react';
import { getDiscordWebhook, saveDiscordWebhook, testDiscordWebhook, sendDiscordNotification } from '../utils/tauri';
import type { DiscordWebhook, WebhookTestResult } from '../types';

export function useWebhook() {
  const [webhook, setWebhook] = useState<DiscordWebhook | null>(null);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<WebhookTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchWebhook = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getDiscordWebhook();
      setWebhook(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load webhook');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWebhook();
  }, [fetchWebhook]);

  const createWebhook = async (url: string, name: string): Promise<DiscordWebhook> => {
    try {
      const newWebhook = await saveDiscordWebhook(url, name);
      setWebhook(newWebhook);
      return newWebhook;
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to save webhook');
    }
  };

  const updateWebhook = async (url: string, name: string): Promise<DiscordWebhook> => {
    try {
      const updatedWebhook = await saveDiscordWebhook(url, name);
      setWebhook(updatedWebhook);
      return updatedWebhook;
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to update webhook');
    }
  };

  const runTest = async (webhookId: string): Promise<WebhookTestResult> => {
    try {
      setTesting(true);
      const result = await testDiscordWebhook(webhookId);
      setTestResult(result);
      // Refresh webhook to get updated test status
      await fetchWebhook();
      return result;
    } catch (err) {
      const result: WebhookTestResult = {
        success: false,
        message: err instanceof Error ? err.message : 'Test failed',
      };
      setTestResult(result);
      return result;
    } finally {
      setTesting(false);
    }
  };

  const sendNotification = async (webhookId: string, content: string): Promise<boolean> => {
    try {
      return await sendDiscordNotification(webhookId, content);
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to send notification');
    }
  };

  return {
    webhook,
    loading,
    testing,
    testResult,
    error,
    fetchWebhook,
    createWebhook,
    updateWebhook,
    runTest,
    sendNotification,
  };
}