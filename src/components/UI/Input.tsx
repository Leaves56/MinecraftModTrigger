import React from 'react';
import './Input.css';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, helperText, leftIcon, rightIcon, fullWidth = false, className = '', id, ...props }, ref) => {
    const inputId = id || `input-${Math.random().toString(36).substr(2, 9)}`;
    const errorId = error ? `${inputId}-error` : undefined;
    const helperId = helperText ? `${inputId}-helper` : undefined;

    return (
      <div className={`input-wrapper ${fullWidth ? 'input-wrapper--full' : ''} ${className}`}>
        {label && (
          <label htmlFor={inputId} className="input-label">
            {label}
            {props.required && <span className="input-required" aria-hidden="true">*</span>}
          </label>
        )}
        <div className="input-container">
          {leftIcon && <span className="input-icon input-icon--left" aria-hidden="true">{leftIcon}</span>}
          <input
            ref={ref}
            id={inputId}
            className={`input ${error ? 'input--error' : ''} ${leftIcon ? 'input--has-left-icon' : ''} ${rightIcon ? 'input--has-right-icon' : ''}`}
            aria-invalid={error ? 'true' : 'false'}
            aria-describedby={[errorId, helperId].filter(Boolean).join(' ') || undefined}
            {...props}
          />
          {rightIcon && <span className="input-icon input-icon--right" aria-hidden="true">{rightIcon}</span>}
        </div>
        {error && <p id={errorId} className="input-error" role="alert">{error}</p>}
        {helperText && !error && <p id={helperId} className="input-helper">{helperText}</p>}
      </div>
    );
  }
);

Input.displayName = 'Input';