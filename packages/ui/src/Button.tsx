import React from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export const Button = ({ children, variant = 'primary', className = '', ...props }: ButtonProps) => {
  const baseClasses = 'inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none px-4 py-2';
  
  const variants: Record<ButtonVariant, string> = {
    primary: 'bg-nx-btn-primary-bg text-nx-btn-primary-ink hover:opacity-90',
    secondary: 'bg-nx-surface border border-nx-border-strong text-nx-ink hover:bg-nx-surface-2',
    ghost: 'text-nx-ink-2 hover:bg-nx-surface-2 hover:text-nx-ink',
    danger: 'bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-950/90',
  };

  return (
    <button 
      className={`${baseClasses} ${variants[variant]} ${className}`} 
      {...props}
    >
      {children}
    </button>
  );
};
