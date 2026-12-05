import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import './Dropdown.css';

interface DropdownItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  danger?: boolean;
  onClick?: () => void;
}

interface DropdownProps {
  trigger: React.ReactElement;
  items: DropdownItem[];
  align?: 'left' | 'right';
}

export const Dropdown: React.FC<DropdownProps> = ({ trigger, items, align = 'left' }) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (triggerRef.current && !triggerRef.current.contains(e.target as Node) &&
          dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  const clonedTrigger = React.cloneElement(trigger, {
    ref: triggerRef,
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      setOpen(!open);
      if (trigger.props.onClick) trigger.props.onClick(e);
    },
    'aria-haspopup': 'true',
    'aria-expanded': open,
    'aria-controls': open ? 'dropdown-menu' : undefined,
  });

  if (!open) return clonedTrigger;

  const dropdownContent = (
    <div
      ref={dropdownRef}
      id="dropdown-menu"
      className={`dropdown dropdown--${align}`}
      role="menu"
      onKeyDown={handleKeyDown}
    >
      {items.map((item, index) => (
        <button
          key={item.id}
          role="menuitem"
          tabIndex={index === 0 ? 0 : -1}
          className={`dropdown-item ${item.disabled ? 'dropdown-item--disabled' : ''} ${item.danger ? 'dropdown-item--danger' : ''}`}
          onClick={() => {
            if (!item.disabled) {
              item.onClick?.();
              setOpen(false);
            }
          }}
          disabled={item.disabled}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              const nextItem = dropdownRef.current?.querySelectorAll('.dropdown-item:not(.dropdown-item--disabled)')?.[index + 1] as HTMLElement;
              nextItem?.focus();
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              const prevItem = dropdownRef.current?.querySelectorAll('.dropdown-item:not(.dropdown-item--disabled)')?.[index - 1] as HTMLElement;
              prevItem?.focus();
            }
          }}
        >
          {item.icon && <span className="dropdown-item-icon" aria-hidden="true">{item.icon}</span>}
          <span className="dropdown-item-label">{item.label}</span>
        </button>
      ))}
    </div>
  );

  return (
    <>
      {clonedTrigger}
      {createPortal(dropdownContent, document.body)}
    </>
  );
};