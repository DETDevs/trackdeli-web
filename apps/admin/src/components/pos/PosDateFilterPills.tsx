import React, { useState } from 'react';
import { CalendarBlank } from '@phosphor-icons/react';
import { DateFilterPreset } from '../../hooks/useBackofficeDateFilter';

interface PosDateFilterPillsProps {
  preset: DateFilterPreset;
  setPreset: (preset: DateFilterPreset) => void;
  from: string;
  to: string;
  customFrom: string;
  customTo: string;
  setCustomRange: (from: string, to: string) => void;
}

export const PosDateFilterPills: React.FC<PosDateFilterPillsProps> = ({
  preset,
  setPreset,
  customFrom,
  customTo,
  setCustomRange,
}) => {
  const [showCustomInputs, setShowCustomInputs] = useState(preset === 'custom');
  const [localFrom, setLocalFrom] = useState(customFrom);
  const [localTo, setLocalTo] = useState(customTo);

  const presetsList: Array<{ id: DateFilterPreset; label: string }> = [
    { id: 'today', label: 'Hoy' },
    { id: 'yesterday', label: 'Ayer' },
    { id: 'week', label: '7 días' },
    { id: 'month', label: 'Este mes' },
    { id: 'custom', label: 'Personalizado' },
  ];

  const handlePresetClick = (pId: DateFilterPreset) => {
    setPreset(pId);
    if (pId === 'custom') {
      setShowCustomInputs(true);
    } else {
      setShowCustomInputs(false);
    }
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (localFrom && localTo) {
      setCustomRange(localFrom, localTo);
    }
  };

  return (
    <div className="space-y-2">
      {/* Pills bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        <div className="flex items-center gap-1 bg-nx-surface p-1 rounded-xl border border-nx-border shadow-2xs shrink-0">
          {presetsList.map((p) => {
            const isActive = preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handlePresetClick(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 ${
                  isActive
                    ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs'
                    : 'text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Inputs cuando está en personalizado */}
      {(showCustomInputs || preset === 'custom') && (
        <form
          onSubmit={handleApplyCustom}
          className="flex flex-wrap items-center gap-2 p-2.5 bg-nx-surface border border-nx-border rounded-xl shadow-2xs animate-in fade-in duration-200"
        >
          <div className="flex items-center gap-2 text-xs text-nx-ink-2 shrink-0">
            <CalendarBlank size={15} className="text-nx-ink-3" />
            <span className="font-medium">Rango:</span>
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <input
              type="date"
              value={localFrom}
              onChange={(e) => setLocalFrom(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface-2/50 focus:bg-nx-surface focus:outline-none focus:border-nx-ink"
            />
            <span className="text-xs text-nx-ink-3">a</span>
            <input
              type="date"
              value={localTo}
              onChange={(e) => setLocalTo(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface-2/50 focus:bg-nx-surface focus:outline-none focus:border-nx-ink"
            />
            <button
              type="submit"
              className="h-8 px-3 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-medium hover:opacity-90 transition-colors shrink-0 shadow-2xs"
            >
              Aplicar
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
