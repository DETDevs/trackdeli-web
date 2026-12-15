import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck } from '@phosphor-icons/react';
import type { WarrantyUnit } from 'api-client';
import {
  WARRANTY_PRESETS,
  buildWarrantyTodayPreview,
  matchWarrantyPreset,
} from '../../../utils/warrantyDuration';

interface WarrantyDurationFieldsProps {
  idPrefix: string;
  resetKey?: string | number | null;
  duration: string;
  unit: WarrantyUnit | '';
  disabled?: boolean;
  durationError?: string;
  unitError?: string;
  onChangeDuration: (value: string) => void;
  onChangeUnit: (value: WarrantyUnit | '') => void;
}

export const WarrantyDurationFields: React.FC<WarrantyDurationFieldsProps> = ({
  idPrefix,
  resetKey,
  duration,
  unit,
  disabled = false,
  durationError,
  unitError,
  onChangeDuration,
  onChangeUnit,
}) => {
  const matchedPreset = matchWarrantyPreset(duration, unit);
  const [forceCustom, setForceCustom] = useState(
    () => matchedPreset === 'custom',
  );

  // Al cambiar de registro (categoría/producto), sincronizar con el atajo correspondiente
  useEffect(() => {
    setForceCustom(matchWarrantyPreset(duration, unit) === 'custom');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  // Si el valor externo deja de coincidir con un atajo, mostrar los campos personalizados
  useEffect(() => {
    if (matchedPreset === 'custom') {
      setForceCustom(true);
    }
  }, [matchedPreset]);

  const activePreset = forceCustom ? 'custom' : matchedPreset;
  const showCustomInputs =
    activePreset === 'custom' || Boolean(durationError || unitError);

  const previewText = useMemo(
    () => buildWarrantyTodayPreview(duration, unit),
    [duration, unit],
  );

  const handleSelectPreset = (
    presetDuration: number,
    presetUnit: WarrantyUnit,
  ) => {
    if (disabled) return;
    setForceCustom(false);
    onChangeDuration(String(presetDuration));
    onChangeUnit(presetUnit);
  };

  const handleSelectCustom = () => {
    if (disabled) return;
    setForceCustom(true);
    if (!unit) {
      onChangeUnit('MONTHS');
    }
  };

  return (
    <div className="space-y-2.5">
      <div>
        <span className="block text-xs font-semibold text-nx-ink mb-1.5">
          Plazo de garantía <span className="text-red-600 dark:text-red-300">*</span>
        </span>
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label="Atajos de plazo de garantía"
        >
          {WARRANTY_PRESETS.map((preset) => {
            const isSelected = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                onClick={() => handleSelectPreset(preset.duration, preset.unit)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors disabled:opacity-50 ${
                  isSelected
                    ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                    : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2 hover:text-nx-ink'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
          <button
            type="button"
            disabled={disabled}
            onClick={handleSelectCustom}
            className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors disabled:opacity-50 ${
              activePreset === 'custom'
                ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2 hover:text-nx-ink'
            }`}
          >
            Otro
          </button>
        </div>
      </div>

      {showCustomInputs && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor={`${idPrefix}-warranty-duration`}
              className="block text-xs font-semibold text-nx-ink mb-1"
            >
              Plazo <span className="text-red-600 dark:text-red-300">*</span>
            </label>
            <input
              id={`${idPrefix}-warranty-duration`}
              type="number"
              inputMode="numeric"
              step={1}
              disabled={disabled}
              value={duration}
              onChange={(e) => {
                setForceCustom(true);
                onChangeDuration(e.target.value);
              }}
              placeholder="Ej. 7"
              className={`w-full h-11 px-3 rounded-xl border text-xs font-mono text-nx-ink placeholder:text-nx-ink-3 focus:outline-none disabled:bg-nx-surface-2 ${
                durationError
                  ? 'border-red-500 bg-red-50/20 dark:bg-red-950/40'
                  : 'border-nx-border-strong bg-nx-surface focus:border-purple-600'
              }`}
            />
            {durationError && (
              <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                {durationError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-warranty-unit`}
              className="block text-xs font-semibold text-nx-ink mb-1"
            >
              Unidad <span className="text-red-600 dark:text-red-300">*</span>
            </label>
            <select
              id={`${idPrefix}-warranty-unit`}
              disabled={disabled}
              value={unit}
              onChange={(e) => {
                setForceCustom(true);
                onChangeUnit(e.target.value as WarrantyUnit | '');
              }}
              className={`w-full h-11 px-3 rounded-xl border text-xs text-nx-ink focus:outline-none disabled:bg-nx-surface-2 ${
                unitError
                  ? 'border-red-500 bg-red-50/20 dark:bg-red-950/40'
                  : 'border-nx-border-strong bg-nx-surface focus:border-purple-600'
              }`}
            >
              <option value="">Elegí unidad</option>
              <option value="DAYS">Días</option>
              <option value="MONTHS">Meses</option>
              <option value="YEARS">Años</option>
            </select>
            {unitError && (
              <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                {unitError}
              </p>
            )}
          </div>
        </div>
      )}

      {!showCustomInputs && (durationError || unitError) && (
        <p className="text-xs text-red-700 dark:text-red-300 font-medium">
          {durationError || unitError}
        </p>
      )}

      {previewText && !durationError && !unitError && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-800/60 text-xs text-purple-900 dark:text-purple-200">
          <CalendarCheck
            size={16}
            weight="duotone"
            className="text-purple-700 dark:text-purple-300 shrink-0"
          />
          <span>{previewText}</span>
        </div>
      )}
    </div>
  );
};
