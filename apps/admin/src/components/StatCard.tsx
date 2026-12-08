import React from 'react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
}

export const StatCard = ({ title, value, subtitle, icon }: StatCardProps) => {
  return (
    <div className="bg-nx-surface border border-nx-border rounded-xl p-5 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-medium text-nx-ink-3 uppercase tracking-wider">{title}</span>
        <div className="w-8 h-8 rounded-md bg-nx-surface-2 flex items-center justify-center text-nx-ink-2">
          {icon}
        </div>
      </div>
      <div className="text-2xl font-semibold text-nx-ink">{value}</div>
      {subtitle && <div className="text-xs text-nx-ink-3 mt-1">{subtitle}</div>}
    </div>
  );
};
