import React from 'react';
import type { ThemePreference } from './theme/useTheme';

export interface ThemeSelectorProps {
  value: ThemePreference;
  onChange: (next: ThemePreference) => void;
  className?: string;
}

const OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  title: string;
}> = [
  { value: 'light', label: 'Claro', title: 'Usar tema claro' },
  { value: 'dark', label: 'Oscuro', title: 'Usar tema oscuro' },
  { value: 'system', label: 'Sistema', title: 'Seguir la preferencia del navegador' },
];

const ThemeIcon: React.FC<{ value: ThemePreference }> = ({ value }) => {
  if (value === 'light') {
    return (
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
    );
  }
  if (value === 'dark') {
    return (
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    );
  }
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
};

export const ThemeSelector: React.FC<ThemeSelectorProps> = ({
  value,
  onChange,
  className = '',
}) => {
  return (
    <div
      role="radiogroup"
      aria-label="Apariencia"
      className={`inline-flex items-center p-1 rounded-xl bg-nx-surface-2 border border-nx-border gap-0.5 ${className}`}
    >
      {OPTIONS.map((opt) => {
        const isSelected = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            title={opt.title}
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer select-none ${
              isSelected
                ? 'bg-nx-surface text-nx-ink shadow-xs font-semibold border border-nx-border'
                : 'text-nx-ink-2 hover:text-nx-ink border border-transparent'
            }`}
          >
            <ThemeIcon value={opt.value} />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};
