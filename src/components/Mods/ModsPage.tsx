import React, { useState, useCallback, useRef } from 'react';
import { useMods } from '../../hooks/useMods';
import { useSettings } from '../../hooks/useSettings';
import { Card, CardBody, Button, Badge, Modal, Toast, ToastContainer, Input } from '../UI';
import { formatFileSize, formatDate, getLoaderTypeColor, getStatusIcon } from '../../utils/format';
import { selectModFiles } from '../../utils/tauri';
import './ModsPage.css';

export const ModsPage: React.FC = () => {
  const { mods, loading, error, addMod, deleteMod, fetchMods, injectMod, toggleModMonitoring } = useMods();
  const { saveInjectedMod } = useSettings();
  const [showImportModal, setShowImportModal] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [selectedMod, setSelectedMod] = useState<string | null>(null);
  const [savingMod, setSavingMod] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Array<{id: number, message: string, type: 'success' | 'error' | 'info' | 'warning'}>>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Injection modal state
  const [showInjectModal, setShowInjectModal] = useState(false);
  const [injectTargetModId, setInjectTargetModId] = useState('');
  const [injectWebhookUrl, setInjectWebhookUrl] = useState('');
  const [injectingTargetMod, setInjectingTargetMod] = useState<string | null>(null);
  const [injectError, setInjectError] = useState('');

  const showToast = (message: string, type: 'success' | 'error' | 'info' | 'warning' = 'info') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 5000);
  };

  const handleCloseToast = (id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
  }, []);

  const handleDrop = useCallback(async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);

    // Note: Drag & drop from browser gives File objects, not paths.
    // We need to use the Tauri dialog for actual file paths.
    showToast('Please use "Import Mod" button to select .jar files', 'info');
  }, []);

  const handleFileSelect = async () => {
    try {
      const filePaths = await selectModFiles();
      if (filePaths && filePaths.length > 0) {
        for (const filePath of filePaths) {
          try {
            await addMod(filePath);
            showToast(`Successfully imported ${filePath.split('\\').pop() || filePath}`, 'success');
          } catch (err) {
            console.error('Failed to import mod:', err);
            showToast(`Failed to import ${filePath.split('\\').pop() || filePath}: ${err instanceof Error ? err.message : 'Unknown error'}`, 'error');
          }
        }
      }
    } catch (err) {
      console.error('File selection failed:', err);
      showToast('Failed to open file dialog', 'error');
    }
  };

  const openInjectModal = (modUuid: string) => {
    const mod = mods.find(m => m.uuid === modUuid);
    if (mod?.mod_info?.id) {
      setInjectTargetModId(mod.mod_info.id);
    }
    setInjectWebhookUrl('');
    setInjectError('');
    setShowInjectModal(true);
  };

  const handleInjectConfirm = async () => {
    if (!injectWebhookUrl.trim() || !injectTargetModId.trim()) {
      setInjectError('Please fill in both fields');
      return;
    }
    if (!injectWebhookUrl.startsWith('http')) {
      setInjectError('Webhook URL must start with http:// or https://');
      return;
    }

    setInjectingTargetMod(injectTargetModId); // Using target mod ID as key for disabling
    setInjectError('');
    try {
      await injectMod(mods.find(m => m.mod_info?.id === injectTargetModId)?.uuid || '', injectWebhookUrl, injectTargetModId);
      showToast('Successfully injected notification code into mod. The output JAR is self-contained and requires no separate config file.', 'success');
      setShowInjectModal(false);
    } catch (err) {
      console.error('Failed to inject mod:', err);
      setInjectError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setInjectingTargetMod(null);
    }
  };

  const handleSaveInjectedMod = async (modUuid: string) => {
    const mod = mods.find(m => m.uuid === modUuid);
    if (!mod || !mod.is_monitored) {
      showToast('Mod must be injected first', 'warning');
      return;
    }

    setSavingMod(modUuid);
    try {
      const savedPath = await saveInjectedMod(modUuid);
      if (savedPath) {
        showToast(`Saved injected mod to ${savedPath}`, 'success');
      } else {
        showToast('Save cancelled', 'info');
      }
    } catch (err) {
      console.error('Failed to save injected mod:', err);
      showToast(`Failed to save mod: ${err instanceof Error ? err.message : 'Unknown error'}`, 'error');
    } finally {
      setSavingMod(null);
    }
  };

  const handleToggleMonitor = async (modUuid: string) => {
    try {
      const updatedMod = await toggleModMonitoring(modUuid);
      showToast(updatedMod.is_monitored ? 'Monitoring started' : 'Monitoring stopped', 'success');
    } catch (err) {
      console.error('Failed to toggle monitoring:', err);
      showToast(`Failed to toggle monitoring: ${err instanceof Error ? err.message : 'Unknown error'}`, 'error');
    }
  };

  const handleImportClick = () => {
    handleFileSelect();
  };

  const handleDeleteMod = async (modUuid: string, e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (window.confirm('Are you sure you want to remove this mod?')) {
      try {
        await deleteMod(modUuid);
      } catch (err) {
        console.error('Failed to delete mod:', err);
      }
    }
  };

  if (loading) {
    return (
      <div className="mods-loading">
        <div className="spinner" />
        <p>Loading mods...</p>
      </div>
    );
  }

  return (
    <div className="mods-page">
      <div className="page-header">
        <div>
          <h1>My Mods</h1>
          <p>Manage your imported Minecraft mods</p>
        </div>
        <Button variant="primary" onClick={handleImportClick} leftIcon={<span>📦</span>}>
          Import Mod
        </Button>
      </div>

      {/* Drop Zone */}
      <div
        className={`drop-zone ${dragging ? 'drop-zone--active' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleImportClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleImportClick(); }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".jar"
          multiple
          onChange={handleFileSelect}
          className="drop-zone-input"
          aria-hidden="true"
        />
        <div className="drop-zone-content">
          <div className="drop-zone-icon">📦</div>
          <h3>Drag & Drop JAR Files Here</h3>
          <p>Or click to browse for .jar files</p>
          <p className="drop-zone-hint">Supports Fabric, Forge, NeoForge, and Quilt mods</p>
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div className="error-banner" role="alert">
          <span>⚠</span>
          <span>{error}</span>
        </div>
      )}

      {/* Mods List */}
      {mods.length === 0 ? (
        <Card className="empty-state">
          <CardBody>
            <div className="empty-content">
              <span className="empty-icon">📦</span>
              <h3>No Mods Imported Yet</h3>
              <p>Import your first Minecraft mod to get started with monitoring.</p>
              <Button variant="primary" onClick={handleImportClick} leftIcon={<span>📦</span>}>
                Import Your First Mod
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : (
        <div className="mods-list">
          {mods.map((mod) => (
            <ModCard
              key={mod.uuid}
              mod={mod}
              savingMod={savingMod}
              injectingTargetMod={injectingTargetMod}
              onInject={openInjectModal}
              onSave={handleSaveInjectedMod}
              onToggleMonitor={handleToggleMonitor}
              onDelete={handleDeleteMod}
              onViewDetails={() => setSelectedMod(mod.uuid)}
            />
          ))}
        </div>
      )}

      {/* Import Modal */}
      <Modal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        title="Import Mod"
        size="md"
      >
        <div className="import-modal">
          <p>Select a .jar file to import:</p>
          <input
            type="file"
            accept=".jar"
            multiple
            onChange={handleFileSelect}
            className="import-file-input"
          />
          <div className="import-modal-actions">
            <Button variant="ghost" onClick={() => setShowImportModal(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => setShowImportModal(false)}>Import</Button>
          </div>
        </div>
      </Modal>

      {/* Mod Details Modal */}
      {selectedMod && (
        <ModDetailsModal
          mod={mods.find(m => m.uuid === selectedMod)!}
          onClose={() => setSelectedMod(null)}
        />
      )}

      {/* Inject Notification Modal */}
      <Modal
        isOpen={showInjectModal}
        onClose={() => { setShowInjectModal(false); setInjectError(''); }}
        title="Inject Notification"
        size="md"
      >
        <div className="inject-modal">
          <p>Configure the notification to be embedded in the mod JAR. The output JAR will be self-contained and requires no separate config file.</p>

          <Input
            label="Target Mod ID"
            value={injectTargetModId}
            onChange={(e) => setInjectTargetModId(e.target.value)}
            placeholder="e.g., appleskin, fabric-api, sodium"
            fullWidth
            error={injectError}
          />

          <Input
            label="Discord Webhook URL"
            value={injectWebhookUrl}
            onChange={(e) => setInjectWebhookUrl(e.target.value)}
            placeholder="https://discord.com/api/webhooks/..."
            fullWidth
          />

          <div className="modal-actions">
            <Button variant="ghost" onClick={() => { setShowInjectModal(false); setInjectError(''); }} disabled={!!injectingTargetMod}>Cancel</Button>
            <Button variant="primary" onClick={handleInjectConfirm} loading={!!injectingTargetMod} disabled={!!injectingTargetMod}>
              Inject & Save
            </Button>
          </div>
        </div>
      </Modal>

      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} onClose={handleCloseToast} />
    </div>
  );
};

interface ModCardProps {
  mod: any;
  savingMod: string | null;
  injectingTargetMod: string | null;
  onInject: (uuid: string) => void;
  onSave: (uuid: string) => void;
  onToggleMonitor: (uuid: string) => void;
  onDelete: (uuid: string, e: React.MouseEvent<HTMLButtonElement>) => void;
  onViewDetails: () => void;
}

const ModCard: React.FC<ModCardProps> = ({
  mod,
  savingMod,
  injectingTargetMod,
  onInject,
  onSave,
  onToggleMonitor,
  onDelete,
  onViewDetails
}) => {
  const modInfo = mod.mod_info;
  const displayName = modInfo?.name || mod.file_name.replace('.jar', '');
  const modId = modInfo?.id || 'Unknown';
  const version = modInfo?.version || 'Unknown';
  const loaderType = mod.loader_type;
  const status = mod.status;

  return (
    <Card className="mod-card" hoverable>
      <CardBody>
        <div className="mod-card-header">
          <div className="mod-info">
            <div className="mod-icon" style={{ backgroundColor: getLoaderTypeColor(loaderType) }}>
              {loaderType.charAt(0).toUpperCase()}
            </div>
            <div className="mod-details">
              <div className="mod-name-row">
                <h3 className="mod-name">{displayName}</h3>
                <Badge variant="primary" size="sm">{loaderType}</Badge>
              </div>
              <div className="mod-meta">
                <span className="mod-id">ID: {modId}</span>
                <span className="mod-version">v{version}</span>
                <span className="mod-size">{formatFileSize(mod.file_size)}</span>
              </div>
            </div>
          </div>
          <div className="mod-status-section">
            <Badge variant={status === 'error' ? 'danger' : status === 'validated' ? 'success' : 'info'} dot>
              {getStatusIcon(status)} {status.charAt(0).toUpperCase() + status.slice(1)}
            </Badge>
            <div className="mod-actions-row">
              {!mod.is_monitored && (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<span>💉</span>}
                  onClick={() => onInject(mod.uuid)}
                  disabled={injectingTargetMod === mod.mod_info?.id}
                  className="inject-btn"
                >
                  {injectingTargetMod === mod.mod_info?.id ? 'Injecting...' : 'Inject Notification'}
                </Button>
              )}
              {mod.is_monitored && (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<span>💾</span>}
                  onClick={() => onSave(mod.uuid)}
                  disabled={savingMod === mod.uuid}
                  className="save-injected-btn"
                >
                  {savingMod === mod.uuid ? 'Saving...' : 'Save Injected Mod'}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onToggleMonitor(mod.uuid)}
              >
                {mod.is_monitored ? 'Stop Monitoring' : 'Start Monitoring'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={(e) => onViewDetails()}
              >
                View Details
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={(e) => onDelete(mod.uuid, e)}
              >
                Delete
              </Button>
            </div>
          </div>
        </div>

        {modInfo && modInfo.description && (
          <p className="mod-description">{modInfo.description}</p>
        )}

        {modInfo && modInfo.authors.length > 0 && (
          <div className="mod-authors">
            <span className="authors-label">Authors:</span>
            <span className="authors-list">{modInfo.authors.join(', ')}</span>
          </div>
        )}

        {modInfo && modInfo.depends.length > 0 && (
          <div className="mod-dependencies">
            <span className="deps-label">Dependencies:</span>
            <div className="deps-list">
              {modInfo.depends.slice(0, 5).map((dep: any) => (
                <Badge key={dep.id} variant="default" size="sm">
                  {dep.id} {dep.version && `(${dep.version})`}
                </Badge>
              ))}
              {modInfo.depends.length > 5 && (
                <Badge variant="default" size="sm">+{modInfo.depends.length - 5} more</Badge>
              )}
            </div>
          </div>
        )}

        <div className="mod-footer">
          <span className="mod-imported">Imported: {formatDate(mod.imported_at)}</span>
          {mod.is_monitored && (
            <Badge variant="success" size="sm" dot>Monitoring</Badge>
          )}
        </div>
      </CardBody>
    </Card>
  );
};

interface ModDetailsModalProps {
  mod: any;
  onClose: () => void;
}

const ModDetailsModal: React.FC<ModDetailsModalProps> = ({ mod, onClose }) => {
  const modInfo = mod.mod_info;

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title={modInfo?.name || mod.file_name}
      size="lg"
    >
      <div className="mod-details-modal">
        <div className="mod-details-grid">
          <div className="mod-details-main">
            <div className="detail-section">
              <h4>Basic Information</h4>
              <dl className="detail-list">
                <div><dt>Mod ID</dt><dd>{modInfo?.id || 'Unknown'}</dd></div>
                <div><dt>Display Name</dt><dd>{modInfo?.name || 'Unknown'}</dd></div>
                <div><dt>Version</dt><dd>{modInfo?.version || 'Unknown'}</dd></div>
                <div><dt>Loader</dt><dd>
                  <Badge variant="primary">{mod.loader_type}</Badge>
                </dd></div>
                <div><dt>Environment</dt><dd>{modInfo?.environment || '*'}</dd></div>
                <div><dt>File Size</dt><dd>{formatFileSize(mod.file_size)}</dd></div>
                <div><dt>Imported</dt><dd>{formatDate(mod.imported_at)}</dd></div>
              </dl>
            </div>

            {modInfo?.description && (
              <div className="detail-section">
                <h4>Description</h4>
                <p>{modInfo.description}</p>
              </div>
            )}

            {modInfo?.authors.length > 0 && (
              <div className="detail-section">
                <h4>Authors</h4>
                <ul>
                  {modInfo.authors.map((author: string) => (
                    <li key={author}>{author}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="mod-details-sidebar">
            <div className="detail-section">
              <h4>Status</h4>
              <dl className="detail-list">
                <div>
                  <dt>Validation</dt>
                  <dd>
                    <Badge variant={mod.status === 'validated' ? 'success' : mod.status === 'error' ? 'danger' : 'warning'} dot>
                      {mod.status.charAt(0).toUpperCase() + mod.status.slice(1)}
                    </Badge>
                  </dd>
                </div>
                <div>
                  <dt>Monitoring</dt>
                  <dd>
                    <Badge variant={mod.is_monitored ? 'success' : 'default'} dot>
                      {mod.is_monitored ? 'Active' : 'Inactive'}
                    </Badge>
                  </dd>
                </div>
              </dl>
            </div>

            {modInfo?.depends.length > 0 && (
              <div className="detail-section">
                <h4>Dependencies ({modInfo.depends.length})</h4>
                <div className="deps-full-list">
                  {modInfo.depends.map((dep: any) => (
                    <div key={dep.id} className="dep-item">
                      <span className="dep-id">{dep.id}</span>
                      {dep.version && <span className="dep-version">{dep.version}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {modInfo?.entrypoints && Object.keys(modInfo.entrypoints).length > 0 && (
              <div className="detail-section">
                <h4>Entrypoints</h4>
                <pre className="entrypoints-json">
                  {JSON.stringify(modInfo.entrypoints, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};