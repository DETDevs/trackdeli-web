import React from 'react';

type BadgeVariant = 'neutral' | 'accent';

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

export const Badge = ({ children, variant = 'neutral', className = '' }: BadgeProps) => {
  const variants: Record<BadgeVariant, string> = {
    neutral: 'bg-nx-surface-2 text-nx-ink-2 border-nx-border',
    accent: 'bg-nx-accent-soft text-nx-accent-ink border-nx-accent-border',
  };

  return (
    <span
      className={`badge inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${variants[variant]} ${className}`}
    >
      {children}
    </span>
  );
};
