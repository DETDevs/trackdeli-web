import React from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(({ label, error, className = '', ...props }, ref) => {
  return (
    <div className="w-full">
      {label && (
        <label className="block text-sm font-medium text-nx-ink mb-1">
          {label}
        </label>
      )}
      <input
        ref={ref}
        className={`w-full bg-nx-surface border border-nx-border-strong text-nx-ink rounded-md px-3 py-2 text-sm placeholder:text-nx-ink-3 focus:border-nx-ink-2 focus:outline-none focus:ring-0 transition-colors ${error ? 'border-red-500 dark:border-red-400' : ''} ${className}`}
        {...props}
      />
      {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
});

Input.displayName = 'Input';
