import React, { useState, useCallback } from 'react';
import { useSettings } from '../../hooks/useSettings';
import { useActivityLog } from '../../hooks/useActivityLog';
import { useCompanionMod } from '../../hooks/useCompanionMod';
import { Card, CardBody, Button, Input, Select, Badge, Modal } from '../UI';
import { formatRelativeTime } from '../../utils/format';
import './SettingsPage.css';

interface Settings {
  minecraft_path?: string;
  mods_folder_path?: string;
  theme: 'dark' | 'light' | 'system';
  auto_start_monitoring: boolean;
  notify_on_mod_load: boolean;
  notify_on_mod_error: boolean;
}

export const SettingsPage: React.FC = () => {
  const { settings, loading, saving, updateSettings, autoDetectPaths, browseMinecraftDir, browseModsDir } = useSettings();
  const { logs, loading: logsLoading, clear: clearLogs } = useActivityLog(100);
  const { status: companionStatus, building, buildProgress, build: buildCompanion, fetchStatus: fetchCompanionStatus } = useCompanionMod();

  const [activeTab, setActiveTab] = useState<'general' | 'paths' | 'appearance' | 'advanced'>('general');
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [buildTargetModId, setBuildTargetModId] = useState('');
  const [buildWebhookUrl, setBuildWebhookUrl] = useState('');
  const [showBuildModal, setShowBuildModal] = useState(false);
  const [buildError, setBuildError] = useState('');

  const tabs = [
    { id: 'general', label: 'General', icon: '⚙️' },
    { id: 'paths', label: 'Minecraft Paths', icon: '📁' },
    { id: 'appearance', label: 'Appearance', icon: '🎨' },
    { id: 'advanced', label: 'Advanced', icon: '🔧' },
  ];

  const handleSettingChange = useCallback(async (key: keyof Settings, value: any) => {
    if (!settings) return;
    try {
      await updateSettings({ [key]: value });
    } catch (err) {
      console.error('Failed to update setting:', err);
    }
  }, [settings, updateSettings]);

  const handleAutoDetect = async () => {
    try {
      const paths = await autoDetectPaths();
      if (paths.minecraftPath || paths.modsFolderPath) {
        await updateSettings({
          minecraft_path: paths.minecraftPath || undefined,
          mods_folder_path: paths.modsFolderPath || undefined,
        });
      }
    } catch (err) {
      console.error('Failed to auto-detect paths:', err);
    }
  };

  const handleBuildCompanion = async () => {
    if (!buildTargetModId || !buildWebhookUrl) {
      setBuildError('Please fill in both fields');
      return;
    }

    try {
      setBuildError('');
      await buildCompanion(buildTargetModId, buildWebhookUrl);
      setShowBuildModal(false);
      setBuildTargetModId('');
      setBuildWebhookUrl('');
      await fetchCompanionStatus();
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : 'Failed to build companion mod');
    }
  };

  if (loading) {
    return (
      <div className="settings-loading">
        <div className="spinner" />
        <p>Loading settings...</p>
      </div>
    );
  }

  return (
    <div className="settings-page">
      <div className="page-header">
        <h1>Settings</h1>
        <p>Configure application preferences</p>
      </div>

      <div className="settings-tabs">
        <div className="tabs-list" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`tab-button ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
            >
              <span className="tab-icon" aria-hidden="true">{tab.icon}</span>
              <span className="tab-label">{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="settings-content">
        {activeTab === 'general' && (
          <GeneralSettings settings={settings} onChange={handleSettingChange} />
        )}
        {activeTab === 'paths' && (
          <PathsSettings
            settings={settings}
            onChange={handleSettingChange}
            onAutoDetect={handleAutoDetect}
            onBrowseMinecraft={browseMinecraftDir}
            onBrowseMods={browseModsDir}
          />
        )}
        {activeTab === 'appearance' && (
          <AppearanceSettings settings={settings} onChange={handleSettingChange} />
        )}
        {activeTab === 'advanced' && (
          <AdvancedSettings
            companionStatus={companionStatus}
            building={building}
            buildProgress={buildProgress}
            onBuildCompanion={() => setShowBuildModal(true)}
            logs={logs}
            logsLoading={logsLoading}
            onClearLogs={() => setShowClearConfirm(true)}
          />
        )}
      </div>

      {/* Clear Logs Confirmation Modal */}
      <Modal
        isOpen={showClearConfirm}
        onClose={() => setShowClearConfirm(false)}
        title="Clear Activity Log"
        size="sm"
      >
        <p>Are you sure you want to clear all activity logs? This action cannot be undone.</p>
        <div className="modal-actions">
          <Button variant="ghost" onClick={() => setShowClearConfirm(false)}>Cancel</Button>
          <Button variant="danger" onClick={async () => { await clearLogs(); setShowClearConfirm(false); }}>
            Clear Logs
          </Button>
        </div>
      </Modal>

      {/* Build Companion Modal */}
      <Modal
        isOpen={showBuildModal}
        onClose={() => { setShowBuildModal(false); setBuildError(''); }}
        title="Build Companion Mod"
        size="md"
      >
        <div className="build-modal">
          <p>Build the Minecraft companion mod that detects when your target mod loads and sends Discord notifications.</p>

          <Input
            label="Target Mod ID"
            value={buildTargetModId}
            onChange={(e) => setBuildTargetModId(e.target.value)}
            placeholder="e.g., fabric-api, sodium, lithium"
            fullWidth
            error={buildError}
          />

          <Input
            label="Discord Webhook URL"
            value={buildWebhookUrl}
            onChange={(e) => setBuildWebhookUrl(e.target.value)}
            placeholder="https://discord.com/api/webhooks/..."
            fullWidth
          />

          {building && (
            <div className="build-progress">
              <div className="progress-bar">
                <div className="progress-fill" />
              </div>
              <p className="progress-text">{buildProgress}</p>
            </div>
          )}

          <div className="modal-actions">
            <Button variant="ghost" onClick={() => { setShowBuildModal(false); setBuildError(''); }} disabled={building}>Cancel</Button>
            <Button variant="primary" onClick={handleBuildCompanion} loading={building} disabled={building}>
              Build Companion Mod
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

const GeneralSettings: React.FC<{ settings: Settings | null; onChange: (key: keyof Settings, value: any) => void }> = ({ settings, onChange }) => (
  <div className="settings-section">
    <Card>
      <CardBody>
        <h3>Notifications</h3>
        <div className="setting-row">
          <div className="setting-info">
            <h4>Notify on Mod Load</h4>
            <p>Send Discord notification when a monitored mod loads successfully</p>
          </div>
          <input
            type="checkbox"
            className="toggle"
            checked={settings?.notify_on_mod_load}
            onChange={(e) => onChange('notify_on_mod_load', e.target.checked)}
          />
        </div>
        <div className="setting-row">
          <div className="setting-info">
            <h4>Notify on Mod Error</h4>
            <p>Send Discord notification if a monitored mod fails to load</p>
          </div>
          <input
            type="checkbox"
            className="toggle"
            checked={settings?.notify_on_mod_error}
            onChange={(e) => onChange('notify_on_mod_error', e.target.checked)}
          />
        </div>
        <div className="setting-row">
          <div className="setting-info">
            <h4>Auto-start Monitoring</h4>
            <p>Automatically start monitoring when the application launches</p>
          </div>
          <input
            type="checkbox"
            className="toggle"
            checked={settings?.auto_start_monitoring}
            onChange={(e) => onChange('auto_start_monitoring', e.target.checked)}
          />
        </div>
      </CardBody>
    </Card>

    <Card>
      <CardBody>
        <h3>Data Management</h3>
        <p style={{ color: '#a6adc8', marginBottom: '16px' }}>
          Application data is stored locally in your system's app data directory.
        </p>
      </CardBody>
    </Card>
  </div>
);

const PathsSettings: React.FC<{
  settings: Settings | null;
  onChange: (key: keyof Settings, value: any) => void;
  onAutoDetect: () => void;
  onBrowseMinecraft: () => Promise<string | null>;
  onBrowseMods: () => Promise<string | null>;
}> = ({ settings, onChange, onAutoDetect, onBrowseMinecraft, onBrowseMods }) => (
  <div className="settings-section">
    <Card>
      <CardBody>
        <div className="section-header-row">
          <h3>Minecraft Installation</h3>
          <Button variant="secondary" size="sm" onClick={onAutoDetect} leftIcon={<span>🔍</span>}>
            Auto-Detect
          </Button>
        </div>
        <Input
          label="Minecraft Directory"
          value={settings?.minecraft_path || ''}
          onChange={(e) => onChange('minecraft_path', e.target.value || undefined)}
          placeholder="C:\\Users\\...\\AppData\\Roaming\\.minecraft"
          fullWidth
          helperText="Path to your Minecraft installation folder"
        />
        <div className="path-actions" style={{ marginTop: '12px' }}>
          <Button variant="outline" size="sm" onClick={onBrowseMinecraft} leftIcon={<span>📁</span>}>
            Browse...
          </Button>
        </div>
      </CardBody>
    </Card>

    <Card>
      <CardBody>
        <h3>Mods Folder</h3>
        <Input
          label="Mods Directory"
          value={settings?.mods_folder_path || ''}
          onChange={(e) => onChange('mods_folder_path', e.target.value || undefined)}
          placeholder="C:\\Users\\...\\AppData\\Roaming\\.minecraft\\mods"
          fullWidth
          helperText="Path to your Minecraft mods folder (usually inside .minecraft)"
        />
        <div className="path-actions" style={{ marginTop: '12px' }}>
          <Button variant="outline" size="sm" onClick={onBrowseMods} leftIcon={<span>📁</span>}>
            Browse...
          </Button>
        </div>
      </CardBody>
    </Card>
  </div>
);

const AppearanceSettings: React.FC<{ settings: Settings | null; onChange: (key: keyof Settings, value: any) => void }> = ({ settings, onChange }) => (
  <div className="settings-section">
    <Card>
      <CardBody>
        <h3>Theme</h3>
        <Select
          value={settings?.theme || 'dark'}
          onChange={(e) => onChange('theme', e.target.value as 'dark' | 'light' | 'system')}
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'system', label: 'System' },
          ]}
          fullWidth
        />
        <p className="setting-helper" style={{ marginTop: '8px' }}>
          System theme follows your OS preference
        </p>
      </CardBody>
    </Card>

    <Card>
      <CardBody>
        <h3>Language</h3>
        <Select
          value="en"
          onChange={() => {}}
          options={[
            { value: 'en', label: 'English' },
          ]}
          fullWidth
          disabled
        />
        <p className="setting-helper" style={{ marginTop: '8px' }}>
          More languages coming soon
        </p>
      </CardBody>
    </Card>
  </div>
);

const AdvancedSettings: React.FC<{
  companionStatus: any;
  building: boolean;
  buildProgress: string;
  onBuildCompanion: () => void;
  logs: any[];
  logsLoading: boolean;
  onClearLogs: () => void;
}> = ({ companionStatus, building, buildProgress, onBuildCompanion, logs, logsLoading, onClearLogs }) => (
  <div className="settings-section">
    <Card>
      <CardBody>
        <div className="section-header-row">
          <h3>Companion Mod</h3>
          <Button variant="primary" onClick={onBuildCompanion} leftIcon={<span>🔨</span>} disabled={building}>
            {building ? 'Building...' : 'Build Companion Mod'}
          </Button>
        </div>

        <div className="companion-status">
          <div className="status-item">
            <span className="status-label">Status</span>
            <span className="status-value">
              <Badge variant={companionStatus?.is_built ? 'success' : 'default'} dot>
                {companionStatus?.is_built ? 'Built' : 'Not Built'}
              </Badge>
            </span>
          </div>
          {companionStatus?.is_built && (
            <>
              <div className="status-item">
                <span className="status-label">Version</span>
                <span className="status-value">{companionStatus.version}</span>
              </div>
              <div className="status-item">
                <span className="status-label">Target Mod</span>
                <span className="status-value"><code>{companionStatus.target_mod_id || 'Unknown'}</code></span>
              </div>
              {companionStatus.build_path && (
                <div className="status-item">
                  <span className="status-label">Location</span>
                  <span className="status-value path-value">{companionStatus.build_path}</span>
                </div>
              )}
            </>
          )}
        </div>

        {building && (
          <div className="build-progress">
            <div className="progress-bar">
              <div className="progress-fill" style={{ width: '50%', animation: 'pulse 1.5s ease-in-out infinite' }} />
            </div>
            <p className="progress-text">{buildProgress}</p>
          </div>
        )}
      </CardBody>
    </Card>

    <Card>
      <CardBody>
        <div className="section-header-row">
          <h3>Activity Log</h3>
          <Button variant="outline" size="sm" onClick={onClearLogs} disabled={logsLoading || logs.length === 0}>
            Clear Logs
          </Button>
        </div>

        <div className="log-stats">
          <div className="log-stat">
            <span className="log-stat-value">{logs.length}</span>
            <span className="log-stat-label">Total Entries</span>
          </div>
          <div className="log-stat">
            <span className="log-stat-value">{logs.filter(l => l.success).length}</span>
            <span className="log-stat-label">Successful</span>
          </div>
          <div className="log-stat">
            <span className="log-stat-value">{logs.filter(l => !l.success).length}</span>
            <span className="log-stat-label">Failed</span>
          </div>
        </div>

        {logsLoading ? (
          <p style={{ textAlign: 'center', color: '#a6adc8' }}>Loading logs...</p>
        ) : logs.length === 0 ? (
          <p style={{ textAlign: 'center', color: '#6c7086' }}>No activity logged yet</p>
        ) : (
          <div className="log-preview">
            {logs.slice(0, 10).map((log) => (
              <div key={log.id} className="log-entry">
                <span className="log-time">{formatRelativeTime(log.timestamp)}</span>
                <span className={`log-badge ${log.success ? 'success' : 'danger'}`}>
                  {log.event_type.replace(/_/g, ' ')}
                </span>
                <span className="log-message">{log.message}</span>
              </div>
            ))}
            {logs.length > 10 && (
              <p style={{ textAlign: 'center', color: '#6c7086', marginTop: '12px' }}>
                And {logs.length - 10} more entries...
              </p>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  </div>
);