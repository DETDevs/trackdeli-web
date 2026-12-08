import React from 'react';

export const Card = ({ children, header, className = '' }: { children: React.ReactNode, header?: React.ReactNode, className?: string }) => {
  return (
    <div className={`bg-nx-surface text-nx-ink rounded-xl border border-nx-border shadow-sm ${className}`}>
      {header && (
        <div className="px-5 py-4 border-b border-nx-border text-xs font-medium uppercase tracking-wide text-nx-ink-3">
          {header}
        </div>
      )}
      <div className="p-5">
        {children}
      </div>
    </div>
  );
};
