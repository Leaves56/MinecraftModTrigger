import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useMods } from '../../hooks/useMods';
import { useWebhook } from '../../hooks/useWebhook';
import { useActivityLog } from '../../hooks/useActivityLog';
import { useSettings } from '../../hooks/useSettings';
import { Card, CardBody, Button, Badge } from '../UI';
import { formatRelativeTime, formatFileSize } from '../../utils/format';
import './Dashboard.css';

interface DashboardProps {
  onNavigate?: (path: string) => void;
  onAction?: (action: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ onNavigate, onAction }) => {
  const navigate = useNavigate();
  const { mods, loading: modsLoading } = useMods();
  const { webhook, loading: webhookLoading, runTest } = useWebhook();
  const { logs, loading: logsLoading } = useActivityLog(5);
  const { openModsFolder } = useSettings();

  const fabricMods = mods.filter(m => m.loader_type === 'fabric').length;
  const forgeMods = mods.filter(m => m.loader_type === 'forge').length;
  const neoforgeMods = mods.filter(m => m.loader_type === 'neoforge').length;
  const monitoredMods = mods.filter(m => m.is_monitored).length;
  const detectedMods = mods.filter(m => m.status === 'detected').length;

  const recentActivity = logs.slice(0, 5);

  const handleNavigate = (path: string) => {
    if (onNavigate) {
      onNavigate(path);
    } else {
      navigate(path);
    }
  };

  const handleAction = (action: string) => {
    if (onAction) {
      onAction(action);
    }
    switch (action) {
      case 'import_mod':
        handleNavigate('/mods');
        break;
      case 'configure_discord':
        handleNavigate('/integrations');
        break;
      case 'test_webhook':
        if (webhook) {
          runTest(webhook.id);
        }
        break;
      case 'build_companion':
        handleNavigate('/integrations');
        break;
      case 'open_mods_folder':
        openModsFolder().catch(console.error);
        break;
    }
  };

  if (modsLoading || webhookLoading || logsLoading) {
    return (
      <div className="dashboard-loading">
        <div className="spinner" />
        <p>Loading dashboard...</p>
      </div>
    );
  }

  return (
    <div className="dashboard">
      {/* Welcome Section */}
      <section className="dashboard-section welcome-section">
        <div className="welcome-content">
          <h1>Welcome to Minecraft Mod Trigger</h1>
          <p>Monitor your Minecraft mods and get Discord notifications when they load successfully.</p>
        </div>
        <div className="welcome-actions">
          <Button variant="primary" size="lg" onClick={() => handleAction('import_mod')}>
            <span>📦</span> Import Your First Mod
          </Button>
          <Button variant="outline" size="lg" onClick={() => handleAction('configure_discord')}>
            <span>🔗</span> Configure Discord
          </Button>
        </div>
      </section>

      {/* Stats Grid */}
      <section className="dashboard-section stats-section">
        <h2>Overview</h2>
        <div className="stats-grid">
          <StatCard
            label="Total Mods"
            value={mods.length}
            icon="📦"
            trend={mods.length > 0 ? '+0' : null}
          />
          <StatCard
            label="Fabric Mods"
            value={fabricMods}
            icon="🔴"
            variant="primary"
          />
          <StatCard
            label="Forge Mods"
            value={forgeMods}
            icon="🟠"
            variant="warning"
          />
          <StatCard
            label="NeoForge Mods"
            value={neoforgeMods}
            icon="🟣"
            variant="info"
          />
          <StatCard
            label="Monitored"
            value={monitoredMods}
            icon="👁"
            variant="success"
          />
          <StatCard
            label="Detected"
            value={detectedMods}
            icon="🔔"
            variant="danger"
          />
        </div>
      </section>

      {/* Integration Status */}
      <section className="dashboard-section status-section">
        <h2>Integration Status</h2>
        <div className="status-grid">
          <StatusCard
            title="Minecraft Connection"
            status={mods.length > 0 ? 'connected' : 'disconnected'}
            description={mods.length > 0
              ? `${mods.length} mod${mods.length !== 1 ? 's' : ''} imported`
              : 'No mods imported yet'}
            actionLabel="Import Mod"
            onAction={() => handleAction('import_mod')}
          />
          <StatusCard
            title="Discord Webhook"
            status={webhook ? 'connected' : 'disconnected'}
            description={webhook
              ? `Configured: ${webhook.name}`
              : 'No webhook configured'}
            actionLabel={webhook ? 'Test Connection' : 'Configure Webhook'}
            onAction={() => handleAction(webhook ? 'test_webhook' : 'configure_discord')}
          />
          <StatusCard
            title="Companion Mod"
            status="unknown"
            description="Not built yet"
            actionLabel="Build Companion"
            onAction={() => handleAction('build_companion')}
          />
        </div>
      </section>

      {/* Recent Activity */}
      <section className="dashboard-section activity-section">
        <div className="section-header">
          <h2>Recent Activity</h2>
        </div>
        <Card>
          <div className="activity-list">
            {recentActivity.length === 0 ? (
              <div className="activity-empty">
                <p>No activity yet. Import a mod or configure Discord to get started.</p>
              </div>
            ) : (
              recentActivity.map((log) => (
                <ActivityItem key={log.id} log={log} />
              ))
            )}
          </div>
        </Card>
      </section>

      {/* Quick Actions */}
      <section className="dashboard-section actions-section">
        <h2>Quick Actions</h2>
        <div className="actions-grid">
          <ActionCard
            icon="📦"
            title="Import Mod"
            description="Add a new Minecraft mod to monitor"
            actionLabel="Import"
            onClick={() => handleAction('import_mod')}
          />
          <ActionCard
            icon="🔗"
            title="Configure Discord"
            description="Set up webhook for notifications"
            actionLabel="Configure"
            onClick={() => handleAction('configure_discord')}
          />
          <ActionCard
            icon="🔨"
            title="Build Companion"
            description="Create the Minecraft-side mod detector"
            actionLabel="Build"
            onClick={() => handleAction('build_companion')}
          />
          <ActionCard
            icon="📁"
            title="Open Mods Folder"
            description="Access your Minecraft mods directory"
            actionLabel="Open"
            onClick={() => handleAction('open_mods_folder')}
          />
        </div>
      </section>
    </div>
  );
};

interface StatCardProps {
  label: string;
  value: number | string;
  icon: string;
  variant?: 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
  trend?: string | null;
}

const StatCard: React.FC<StatCardProps> = ({ label, value, icon, variant = 'default', trend }) => {
  return (
    <Card className={`stat-card stat-card--${variant}`}>
      <CardBody>
        <div className="stat-header">
          <span className="stat-icon" aria-hidden="true">{icon}</span>
          {trend && <span className="stat-trend">{trend}</span>}
        </div>
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
      </CardBody>
    </Card>
  );
};

interface StatusCardProps {
  title: string;
  status: 'connected' | 'disconnected' | 'unknown';
  description: string;
  actionLabel: string;
  onAction?: () => void;
}

const StatusCard: React.FC<StatusCardProps> = ({ title, status, description, actionLabel, onAction }) => {
  const statusConfig = {
    connected: { label: 'Connected', variant: 'success' as const, icon: '🟢' },
    disconnected: { label: 'Disconnected', variant: 'danger' as const, icon: '🔴' },
    unknown: { label: 'Unknown', variant: 'warning' as const, icon: '🟡' },
  };

  const config = statusConfig[status];

  return (
    <Card className="status-card">
      <CardBody>
        <div className="status-header">
          <h3>{title}</h3>
          <Badge variant={config.variant} dot>{config.label}</Badge>
        </div>
        <p className="status-description">{description}</p>
        <Button variant="outline" size="sm" className="status-action" onClick={onAction}>
          {actionLabel}
        </Button>
      </CardBody>
    </Card>
  );
};

interface ActivityItemProps {
  log: {
    id: string;
    timestamp: string;
    event_type: string;
    message: string;
    success: boolean;
  };
}

const ActivityItem: React.FC<ActivityItemProps> = ({ log }) => {
  const eventIcons: Record<string, string> = {
    mod_imported: '📦',
    mod_removed: '🗑️',
    webhook_configured: '🔗',
    webhook_tested: '🧪',
    notification_sent: '📨',
    mod_detected: '🔔',
    mod_load_failed: '❌',
    companion_mod_built: '🔨',
    settings_changed: '⚙️',
    error: '⚠️',
  };

  return (
    <div className="activity-item">
      <span className="activity-icon" aria-hidden="true">
        {eventIcons[log.event_type] || '📝'}
      </span>
      <div className="activity-content">
        <p className="activity-message">{log.message}</p>
        <span className="activity-time">{formatRelativeTime(log.timestamp)}</span>
      </div>
      <Badge variant={log.success ? 'success' : 'danger'} size="sm">
        {log.success ? 'Success' : 'Failed'}
      </Badge>
    </div>
  );
};

interface ActionCardProps {
  icon: string;
  title: string;
  description: string;
  actionLabel: string;
  onClick?: () => void;
}

const ActionCard: React.FC<ActionCardProps> = ({ icon, title, description, actionLabel, onClick }) => {
  return (
    <Card className="action-card" hoverable>
      <CardBody>
        <div className="action-icon" aria-hidden="true">{icon}</div>
        <h4 className="action-title">{title}</h4>
        <p className="action-description">{description}</p>
        <Button variant="primary" size="sm" className="action-button" onClick={onClick}>
          {actionLabel}
        </Button>
      </CardBody>
    </Card>
  );
};