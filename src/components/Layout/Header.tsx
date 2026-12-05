import React from 'react';
import './Header.css';

interface HeaderProps {
  onMenuClick?: () => void;
  title?: string;
}

export const Header: React.FC<HeaderProps> = ({ onMenuClick, title = 'Dashboard' }) => {
  return (
    <header className="header" role="banner">
      <div className="header-left">
        {onMenuClick && (
          <button className="menu-button" onClick={onMenuClick} aria-label="Open menu">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
        )}
        <h1 className="page-title">{title}</h1>
      </div>
      <div className="header-right">
        <div className="status-indicators">
          <StatusIndicator label="Minecraft" status="unknown" />
          <StatusIndicator label="Discord" status="unknown" />
        </div>
      </div>
    </header>
  );
};

interface StatusIndicatorProps {
  label: string;
  status: 'connected' | 'disconnected' | 'unknown';
}

const StatusIndicator: React.FC<StatusIndicatorProps> = ({ label, status }) => {
  const statusColors = {
    connected: '#10B981',
    disconnected: '#EF4444',
    unknown: '#F59E0B',
  };

  const statusLabels = {
    connected: 'Connected',
    disconnected: 'Disconnected',
    unknown: 'Unknown',
  };

  return (
    <div className="status-item" title={`${label}: ${statusLabels[status]}`}>
      <span className="status-dot" style={{ backgroundColor: statusColors[status] }} />
      <span className="status-label">{label}</span>
    </div>
  );
};