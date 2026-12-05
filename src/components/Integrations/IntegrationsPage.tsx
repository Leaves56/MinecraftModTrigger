import React, { useState, useCallback } from 'react';
import { useWebhook } from '../../hooks/useWebhook';
import { useMods } from '../../hooks/useMods';
import { Card, CardBody, Button, Badge, Modal, Input, Textarea } from '../UI';
import { formatRelativeTime } from '../../utils/format';
import './IntegrationsPage.css';

export const IntegrationsPage: React.FC = () => {
  const { webhook, loading, testing, testResult, createWebhook, updateWebhook, runTest, sendNotification } = useWebhook();
  const { mods } = useMods();

  const [showWebhookModal, setShowWebhookModal] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookName, setWebhookName] = useState('Minecraft Mod Trigger');
  const [urlError, setUrlError] = useState('');
  const [saving, setSaving] = useState(false);

  const fabricMods = mods.filter(m => m.loader_type === 'fabric' && m.mod_info);

  const validateUrl = (url: string) => {
    try {
      const parsed = new URL(url);
      if (!url.startsWith('https://discord.com/api/webhooks/') &&
          !url.startsWith('https://discordapp.com/api/webhooks/') &&
          !url.startsWith('https://canary.discord.com/api/webhooks/') &&
          !url.startsWith('https://ptb.discord.com/api/webhooks/')) {
        return 'Must be a valid Discord webhook URL';
      }
      return '';
    } catch {
      return 'Invalid URL format';
    }
  };

  const handleSaveWebhook = async () => {
    const error = validateUrl(webhookUrl);
    if (error) {
      setUrlError(error);
      return;
    }

    try {
      setSaving(true);
      if (webhook) {
        await updateWebhook(webhookUrl, webhookName);
      } else {
        await createWebhook(webhookUrl, webhookName);
      }
      setShowWebhookModal(false);
      setUrlError('');
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Failed to save webhook');
    } finally {
      setSaving(false);
    }
  };

  const handleTestWebhook = async () => {
    if (webhook) {
      await runTest(webhook.id);
    }
  };

  const handleSendTestNotification = async () => {
    if (webhook) {
      try {
        await sendNotification(webhook.id, 'test worked');
      } catch (err) {
        console.error('Failed to send test notification:', err);
      }
    }
  };

  const openWebhookModal = () => {
    if (webhook) {
      setWebhookUrl(webhook.url);
      setWebhookName(webhook.name);
    } else {
      setWebhookUrl('');
      setWebhookName('Minecraft Mod Trigger');
    }
    setUrlError('');
    setShowWebhookModal(true);
  };

  if (loading) {
    return (
      <div className="integrations-loading">
        <div className="spinner" />
        <p>Loading integrations...</p>
      </div>
    );
  }

  return (
    <div className="integrations-page">
      <div className="page-header">
        <div>
          <h1>Integrations</h1>
          <p>Configure Discord webhook for mod load notifications</p>
        </div>
        <Button variant="primary" onClick={openWebhookModal} leftIcon={<span>🔗</span>}>
          {webhook ? 'Edit Webhook' : 'Configure Webhook'}
        </Button>
      </div>

      {/* Discord Webhook Card */}
      <Card className="webhook-card">
        <CardBody>
          <div className="webhook-header">
            <div className="webhook-icon">💬</div>
            <div className="webhook-info">
              <h2>Discord Webhook</h2>
              <p>Send notifications to Discord when mods load</p>
            </div>
            <div className="webhook-status">
              <Badge variant={webhook ? (webhook.last_test_success ? 'success' : 'warning') : 'default'} dot>
                {webhook ? (webhook.last_test_success ? 'Connected' : 'Needs Testing') : 'Not Configured'}
              </Badge>
            </div>
          </div>

          {webhook && (
            <div className="webhook-details">
              <div className="detail-row">
                <span className="detail-label">Name</span>
                <span className="detail-value">{webhook.name}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">URL</span>
                <span className="detail-value webhook-url">
                  {maskWebhookUrl(webhook.url)}
                </span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Created</span>
                <span className="detail-value">{formatRelativeTime(webhook.created_at)}</span>
              </div>
              {webhook.last_tested && (
                <div className="detail-row">
                  <span className="detail-label">Last Tested</span>
                  <span className="detail-value">
                    {formatRelativeTime(webhook.last_tested)}
                    <Badge
                      variant={webhook.last_test_success ? 'success' : 'danger'}
                      size="sm"
                      className="test-result-badge"
                    >
                      {webhook.last_test_success ? 'Passed' : 'Failed'}
                    </Badge>
                  </span>
                </div>
              )}
              {testResult && (
                <div className="test-result">
                  <strong>{testResult.success ? '✓' : '✗'} {testResult.success ? 'Test Passed' : 'Test Failed'}</strong>
                  <p>{testResult.message}</p>
                </div>
              )}
            </div>
          )}

          <div className="webhook-actions">
            {webhook ? (
              <>
                <Button variant="outline" onClick={openWebhookModal} leftIcon={<span>✏️</span>}>
                  Edit
                </Button>
                <Button
                  variant="secondary"
                  onClick={handleTestWebhook}
                  loading={testing}
                  leftIcon={<span>🧪</span>}
                >
                  Test Connection
                </Button>
                <Button
                  variant="primary"
                  onClick={handleSendTestNotification}
                  leftIcon={<span>📨</span>}
                >
                  Send Test Message
                </Button>
              </>
            ) : (
              <Button variant="primary" onClick={openWebhookModal} leftIcon={<span>🔗</span>}>
                Configure Webhook
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      {/* Monitored Mods */}
      {fabricMods.length > 0 && (
        <section className="monitored-mods-section">
          <h2>Mod Monitoring</h2>
          <p className="section-description">
            Select which Fabric mods should trigger Discord notifications when loaded.
            The companion mod must be installed in Minecraft for monitoring to work.
          </p>

          <div className="mods-grid">
            {fabricMods.map((mod) => (
              <ModMonitorCard key={mod.uuid} mod={mod} webhook={webhook} />
            ))}
          </div>
        </section>
      )}

      {/* Setup Instructions */}
      <section className="setup-section">
        <h2>Setup Instructions</h2>
        <Card>
          <CardBody>
            <div className="setup-steps">
              <SetupStep number={1} title="Configure Discord Webhook" description="Create a webhook in your Discord server settings and paste the URL above." />
              <SetupStep number={2} title="Import Fabric Mods" description="Import the Fabric mods you want to monitor on the My Mods page." />
              <SetupStep number={3} title="Build Companion Mod" description="Go to Settings and build the companion mod with your target mod ID and webhook URL." />
              <SetupStep number={4} title="Install in Minecraft" description="Place the built companion mod JAR in your Minecraft mods folder alongside the target mod." />
              <SetupStep number={5} title="Launch Minecraft" description="Start Minecraft with Fabric Loader. When the target mod loads, you'll get a Discord notification." />
            </div>
          </CardBody>
        </Card>
      </section>

      {/* Webhook Modal */}
      <Modal
        isOpen={showWebhookModal}
        onClose={() => setShowWebhookModal(false)}
        title={webhook ? 'Edit Discord Webhook' : 'Configure Discord Webhook'}
        size="md"
      >
        <div className="webhook-modal">
          <Input
            label="Webhook Name"
            value={webhookName}
            onChange={(e) => setWebhookName(e.target.value)}
            placeholder="Minecraft Mod Trigger"
            fullWidth
          />
          <Textarea
            label="Webhook URL"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://discord.com/api/webhooks/..."
            fullWidth
            rows={3}
            error={urlError}
            helperText="Get this from Discord Server Settings → Integrations → Webhooks"
          />
          <div className="modal-actions">
            <Button variant="ghost" onClick={() => setShowWebhookModal(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleSaveWebhook} loading={saving}>
              {webhook ? 'Save Changes' : 'Save Webhook'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

const maskWebhookUrl = (url: string): string => {
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split('/');
    const token = parts[parts.length - 1];
    const masked = token.substring(0, 8) + '...' + token.substring(token.length - 4);
    return `${parsed.origin}/api/webhooks/${parts[parts.length - 2]}/${masked}`;
  } catch {
    return url;
  }
};

interface ModMonitorCardProps {
  mod: any;
  webhook: any;
}

const ModMonitorCard: React.FC<ModMonitorCardProps> = ({ mod, webhook }) => {
  const modInfo = mod.mod_info;
  const displayName = modInfo?.name || mod.file_name.replace('.jar', '');
  const modId = modInfo?.id || 'Unknown';

  return (
    <Card className="monitor-card">
      <CardBody>
        <div className="monitor-header">
          <div className="monitor-info">
            <div className="monitor-icon" style={{ backgroundColor: '#E84C3D' }}>📦</div>
            <div>
              <h4>{displayName}</h4>
              <p className="monitor-mod-id">Mod ID: <code>{modId}</code></p>
            </div>
          </div>
          <Badge variant={mod.is_monitored ? 'success' : 'default'} dot>
            {mod.is_monitored ? 'Monitoring' : 'Not Monitoring'}
          </Badge>
        </div>
        <div className="monitor-actions">
          <Button
            variant={mod.is_monitored ? 'secondary' : 'primary'}
            size="sm"
            onClick={() => console.log('Toggle monitoring for', mod.uuid)}
            disabled={!webhook}
          >
            {mod.is_monitored ? 'Stop Monitoring' : 'Start Monitoring'}
          </Button>
          {!webhook && (
            <span className="monitor-hint">Configure webhook first</span>
          )}
        </div>
      </CardBody>
    </Card>
  );
};

interface SetupStepProps {
  number: number;
  title: string;
  description: string;
}

const SetupStep: React.FC<SetupStepProps> = ({ number, title, description }) => (
  <div className="setup-step">
    <div className="step-number">{number}</div>
    <div className="step-content">
      <h4>{title}</h4>
      <p>{description}</p>
    </div>
  </div>
);