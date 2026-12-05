import React from 'react';
import './Tabs.css';

interface TabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

interface TabsProps {
  tabs: TabItem[];
  activeTab: string;
  onChange: (tabId: string) => void;
  variant?: 'default' | 'pills' | 'underline';
  fullWidth?: boolean;
}

export const Tabs: React.FC<TabsProps> = ({
  tabs,
  activeTab,
  onChange,
  variant = 'default',
  fullWidth = false,
}) => {
  const activeIndex = tabs.findIndex(t => t.id === activeTab);

  return (
    <div className={`tabs tabs--${variant} ${fullWidth ? 'tabs--full' : ''}`} role="tablist" aria-orientation="horizontal">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          id={`tab-${tab.id}`}
          aria-selected={activeTab === tab.id}
          aria-controls={`panel-${tab.id}`}
          tabIndex={activeTab === tab.id ? 0 : -1}
          className={`tab ${activeTab === tab.id ? 'tab--active' : ''} ${tab.disabled ? 'tab--disabled' : ''}`}
          onClick={() => !tab.disabled && onChange(tab.id)}
          disabled={tab.disabled}
        >
          {tab.icon && <span className="tab-icon" aria-hidden="true">{tab.icon}</span>}
          <span className="tab-label">{tab.label}</span>
        </button>
      ))}
      {variant === 'underline' && (
        <div className="tabs-indicator" style={{ '--active-index': activeIndex } as React.CSSProperties} />
      )}
    </div>
  );
};

interface TabPanelProps {
  id: string;
  active: boolean;
  children: React.ReactNode;
}

export const TabPanel: React.FC<TabPanelProps> = ({ id, active, children }) => {
  if (!active) return null;

  return (
    <div
      id={`panel-${id}`}
      role="tabpanel"
      aria-labelledby={`tab-${id}`}
      className="tab-panel"
    >
      {children}
    </div>
  );
};