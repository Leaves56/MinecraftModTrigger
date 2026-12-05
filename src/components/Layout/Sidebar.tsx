import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import './Sidebar.css';

interface SidebarProps {
  onToggle?: () => void;
}

const navigationItems = [
  { path: '/', label: 'Dashboard', icon: '📊' },
  { path: '/mods', label: 'My Mods', icon: '📦' },
  { path: '/screen-share', label: 'Screen Share', icon: '📺' },
  { path: '/viewer', label: 'Watch Friend', icon: '👁️' },
  { path: '/integrations', label: 'Integrations', icon: '🔗' },
  { path: '/settings', label: 'Settings', icon: '⚙️' },
];

export const Sidebar: React.FC<SidebarProps> = ({ onToggle }) => {
  const location = useLocation();

  return (
    <aside className="sidebar" role="navigation" aria-label="Main navigation">
      <div className="sidebar-header">
        <div className="logo">
          <span className="logo-icon">⛏️</span>
          <span className="logo-text">Mod Trigger</span>
        </div>
        {onToggle && (
          <button className="sidebar-toggle" onClick={onToggle} aria-label="Toggle sidebar">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        )}
      </div>

      <nav className="sidebar-nav">
        <ul role="list">
          {navigationItems.map((item) => (
            <li key={item.path}>
              <NavLink
                to={item.path}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                aria-current={location.pathname === item.path ? 'page' : undefined}
              >
                <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                <span className="nav-label">{item.label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="sidebar-footer">
        <div className="version-info">
          <span>v1.0.0</span>
        </div>
      </div>
    </aside>
  );
};